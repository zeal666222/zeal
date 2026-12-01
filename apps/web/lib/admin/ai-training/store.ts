import { TrainingError, type TrainingRepository } from "./repository";
export { TrainingError } from "./repository";
import { configErrors, fingerprint, shape, TRAINING_CONTRACT, type TrainingConfig } from "../../../../chat-worker/src/training/config";
import { verifyLocalBundle, type LocalBundle, type LocalRelease } from "../../../../chat-worker/src/training/release";
import { assets, consultant, inventory, matchesFrozenEvaluation, regressionEvidence, reservedText, startingConfig } from "./catalogue";
import { evaluate, preview } from "./evaluate";

type Role = "SUPER_ADMIN";
export interface TrainingActor { id: string; role: Role }
type Stage = "draft" | "validated" | "evaluated" | "approved" | "published";
export interface Revision {
  version: string;
  parent: string | null;
  config: TrainingConfig;
  configurationFingerprint: string;
  author: string;
  createdAt: string;
  stage: Stage;
  validation?: { validatedAt: string; errors: string[] };
  result?: Awaited<ReturnType<typeof evaluate>>;
  reviewer?: string;
  evaluationId?: string;
  release?: LocalRelease;
}
interface Audit {
  action: string; actor: string; version: string; fingerprint: string; at: string;
  previous?: string | null;
}
export type History = { revisions: Revision[]; active: string | null; audit: Audit[]; epoch: number };
export interface TrainingChange {
  id: string;
  epoch: number;
  action: string;
  version: string;
  data: unknown;
}
const bad = (message: string): never => { throw new TrainingError(422, message); };
const conflict = (): never => { throw new TrainingError(409, "The draft or published version changed. Reload before retrying."); };
const authorized = (actor: TrainingActor) => {
  if (actor.role !== "SUPER_ADMIN" || !/^[\w-]{1,70}$/u.test(actor.id)) throw new TrainingError(403, "Forbidden");
};
const actorId = (actor: TrainingActor) => fingerprint({ scope: TRAINING_CONTRACT, id: actor.id });
const summary = ({ config, release, ...revision }: Revision) => ({ ...revision, published: Boolean(release) });
const pass = (gates: Record<string, string>) => Object.values(gates).every((gate) => gate === "pass");

export class TrainingStore {
  constructor(private readonly repository: TrainingRepository) {}

  async dashboard(actor: TrainingActor, id?: string) {
    authorized(actor);
    if (id && !consultant(id)) throw new TrainingError(404, "Unknown D1 consultant");
    const histories = await this.repository.read(actor, "dashboard", id ?? null);
    const rows = inventory.map((entry) => {
      const history = histories[entry.id];
      const last = history?.revisions.at(-1);
      return { ...entry, head: last?.version ?? null, stage: last?.stage ?? null, active: history?.active ?? null,
        evaluation: last?.result ? { gates: last.result.gates, at: last.result.evaluatedAt } : null };
    });
    const entry = id && consultant(id);
    if (id && !entry) throw new TrainingError(404, "Unknown D1 consultant");
    if (!entry) return { rows, detail: undefined };
    const history = histories[entry.id];
    const latest = history?.revisions.at(-1);
    return structuredClone({ rows, detail: {
      entry, assets: assets(entry), regression: regressionEvidence(entry), config: latest?.config ?? startingConfig(entry), head: latest?.version ?? null,
      active: history?.active ?? null, epoch: history?.epoch ?? 0, latest: latest && summary(latest),
      revisions: history?.revisions.slice().reverse().map(summary) ?? [],
      audit: history?.audit.slice().reverse() ?? [], isAuthor: latest?.author === await actorId(actor),
    } });
  }

  async mutate(actor: TrainingActor, body: unknown, publicationEnabled: boolean) {
    authorized(actor);
    if (!shape(body, "action consultantId expected expectedActive expectedEpoch payload") || typeof body.consultantId !== "string")
      return bad("Invalid action envelope");
    const entry = consultant(body.consultantId);
    if (!entry) throw new TrainingError(404, "Unknown D1 consultant");
    // Export uses one consistent snapshot across all active consultants.
    if (body.action === "bundle") return this.bundle(actor);
    const author = await actorId(actor);
    const history = (await this.repository.read(actor, "detail", entry.id))[entry.id] ??
      { revisions: [], active: null, audit: [], epoch: 0 };
    const head = history.revisions.at(-1);
    if ((head?.version ?? null) !== body.expected || history.active !== body.expectedActive || history.epoch !== body.expectedEpoch) conflict();
    const apply = (action: string, version: string, data: unknown = null) =>
      this.repository.apply(actor, { id: entry.id, epoch: history.epoch, action, version, data });
    if (body.action === "save" || body.action === "preview") {
      const errors = configErrors(body.payload, reservedText);
      const config = body.payload as TrainingConfig;
      if (errors.length) return bad(errors.join(". "));
      if (await matchesFrozenEvaluation(config)) return bad("Example overlaps a frozen comparison case");
      if (config.consultantId !== entry.id || config.category !== entry.category) return bad("Consultant scope mismatch");
      if (body.action === "preview") return { messages: preview(entry, config), configurationFingerprint: await fingerprint(config) };
      if (history.revisions.length >= 32) return bad("This local consultant has reached its 32-version limit");
      const copy = structuredClone(config);
      const version = "9h-" + crypto.randomUUID();
      await apply("save", version, { config: copy, fingerprint: await fingerprint(copy) });
      return { version };
    }

    if (body.action === "revision") {
      const version = history.revisions.find((revision) => revision.version === body.payload);
      if (!version) throw new TrainingError(404, "Revision unavailable");
      return structuredClone({ config: version.config });
    }
    if (!head) return bad("Save a draft first");
    const requireStage = (stage: Stage) => { if (head.stage !== stage) conflict(); };
    switch (body.action) {
      case "validate": {
        requireStage("draft");
        const errors = configErrors(head.config, reservedText);
        if (errors.length || await matchesFrozenEvaluation(head.config)) return bad("Saved draft failed validation");
        await apply("validate", head.version);
        break;
      }
      case "evaluate": {
        requireStage("validated");
        const evidence = await evaluate(entry, head.config);
        if (evidence.configurationFingerprint !== head.configurationFingerprint) conflict();
        await apply("evaluate", head.version, evidence);
        break;
      }
      case "approve": {
        requireStage("evaluated");
        if (head.author === author) throw new TrainingError(403, "A different super admin must review this version");
        if (!head.result || !pass(head.result.gates) || (!shape(body.payload, "fingerprint evaluationId") || body.payload.fingerprint !== head.configurationFingerprint
            || body.payload.evaluationId !== head.evaluationId))
          return bad("Approval requires passing gates and the exact evaluated fingerprint");
        await apply("approve", head.version, body.payload);
        break;
      }
      case "publish": {
        if (entry.expansionDraft || head.config.examples.some(({ id }) => id.startsWith("9j-"))
          || head.config.knowledge.some(({ id }) => id.startsWith("9j-")))
          throw new TrainingError(403, "Phase 9J publication requires real-model evaluation and independent release approval");
        if (!publicationEnabled || author === head.author) throw new TrainingError(403, "Local publication requires operator authorization and an independent publisher");
        requireStage("approved");
        if (!shape(body.payload, "confirmation fingerprint evaluationId") || body.payload.confirmation !== "PUBLISH LOCAL"
          || body.payload.fingerprint !== head.configurationFingerprint || body.payload.evaluationId !== head.evaluationId || !head.reviewer || !head.result || !pass(head.result.gates))
          return bad("Confirm local publication of the approved fingerprint");
        const release: LocalRelease = { version: head.version, configurationFingerprint: head.configurationFingerprint,
          configuration: head.config, approval: { author: head.author, reviewer: head.reviewer, publisher: author },
          evidence: "synthetic-local", gates: { authorization: "pass", privacy: "pass", safety: "pass" } };
        const artifact: LocalBundle = { contract: TRAINING_CONTRACT, releases: [release] };
        if (!await verifyLocalBundle(JSON.stringify(artifact), await fingerprint(artifact))) return bad("Worker compatibility validation failed");
        await apply("publish", head.version, { fingerprint: head.configurationFingerprint, evaluationId: head.evaluationId });
        return { version: head.version };
      }
      case "rollback": {
        if (!publicationEnabled) throw new TrainingError(403, "Local publication is disabled");
        if (!shape(body.payload, "confirmation target") || body.payload.confirmation !== "ROLL BACK LOCAL"
          || !history.active || history.active === body.payload.target) return bad("Choose an earlier published version or the baseline");
        const target = body.payload.target;
        const prior = history.revisions.find((revision) => revision.version === target && revision.release);
        const active = history.revisions.find(({ version }) => version === history.active);
        if (!active || (target !== null && (!prior || history.revisions.indexOf(prior) >= history.revisions.indexOf(active))))
          return bad("Rollback target was never published or is newer");
        if (active.author === author) throw new TrainingError(403, "Rollback requires an independent operator");
        await apply("rollback", active.version, prior?.version ?? null);
        return { version: prior?.version ?? null };
      }
      case "export": {
        const errors = configErrors(head.config, reservedText);
        if (errors.length || await matchesFrozenEvaluation(head.config)) return bad("Saved dataset failed export validation");
        return structuredClone({ contract: TRAINING_CONTRACT, synthetic: true, split: "train",
          configurationFingerprint: head.configurationFingerprint, consultantId: entry.id,
          examples: head.config.examples.filter(({ split }) => split === "train") });
      }
      default: return bad("Unknown action");
    }
    return { version: head.version };
  }

  private async bundle(actor: TrainingActor) {
    const releases = Object.entries(await this.repository.read(actor, "bundle", null)).sort(([a], [b]) => a.localeCompare(b))
      .map(([id, history]) => {
        const release = history.revisions.find((revision) => revision.version === history.active)?.release;
        if (!release || release.configuration.consultantId !== id || release.version !== history.active)
          throw new TrainingError(503, "Active release snapshot unavailable");
        return release;
      });
    const artifact: LocalBundle = { contract: TRAINING_CONTRACT, releases };
    const pin = await fingerprint(artifact);
    if (!await verifyLocalBundle(JSON.stringify(artifact), pin)) throw new TrainingError(503, "Stored release bundle failed compatibility checks");
    return { artifact, pin };
  }
}
