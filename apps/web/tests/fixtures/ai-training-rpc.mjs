import { createHash, randomUUID } from "node:crypto";

// Synthetic PostgREST transport. Its Map belongs to the test, independently
// of route or repository instances. No SQL engine is involved.
export function trainingRpc() {
  const histories = new Map();
  const actorHash = (id) => createHash("sha256").update(JSON.stringify({ id, scope: "9h-local-v1" })).digest("hex");
  const empty = () => ({ revisions: [], epoch: 0, active: null, audit: [] });
  const success = (data) => ({ data, error: null });
  const failure = (code) => ({ data: null, error: { code, message: "private fixture diagnostic" } });
  const control = { failNext: false, dropAck: false, calls: [], rpc };
  async function rpc(name, args) {
    control.calls.push({ name, args: structuredClone(args) });
    if (control.failNext) { control.failNext = false; throw Error("private transport diagnostic"); }
    const { p_actor: actor, p_id: id, p_scope: scope, p_epoch: epoch,
      p_action: action, p_version: version, p_data: data } = args;
    if (!actor || /^(?:viewer|unauthorized)$/u.test(actor)) return failure("42501");
    if (name === "ai_training_snapshot") {
      const rows = [...histories].filter(([key, entry]) =>
        scope === "bundle" ? entry.active !== null : scope !== "detail" || key === id);
      return success(structuredClone(Object.fromEntries(rows.map(([key, entry]) => [key,
        scope === "bundle" ? { ...entry, revisions: entry.revisions.filter((row) => row.version === entry.active), audit: [] } : entry]))));
    }
    if (name !== "ai_training_apply") return failure("42883");
    const current = structuredClone(histories.get(id) ?? empty());
    if (current.epoch !== epoch) return failure("40001");
    const head = current.revisions.at(-1);
    const active = current.revisions.find((row) => row.version === current.active);
    const previous = current.active;
    const at = new Date().toISOString();
    const user = actorHash(actor);
    let revision = head;
    const stages = { validate: "draft", evaluate: "validated", approve: "evaluated", publish: "approved" };
    if (action in stages && (head?.stage !== stages[action] || head.version !== version)) return failure("40001");
    if (action === "save") {
      revision = { version, config: data.config, configurationFingerprint: data.fingerprint,
        author: user, stage: "draft", createdAt: at, parent: head?.version ?? null };
      current.revisions.push(revision);
    } else if (action === "validate") {
      head.validation = { validatedAt: at, errors: [] };
      head.stage = "validated";
    } else if (action === "evaluate") {
      head.result = data;
      head.evaluationId = randomUUID();
      head.stage = "evaluated";
    } else if (action === "approve" || action === "publish") {
      if (user === head.author) return failure("42501");
      if (data.evaluationId !== head.evaluationId || data.fingerprint !== head.configurationFingerprint) return failure("22023");
      if (action === "approve") {
        head.reviewer = user;
        head.stage = "approved";
      } else {
        head.release = { version, configurationFingerprint: head.configurationFingerprint, configuration: head.config,
          evidence: "synthetic-local", gates: head.result.gates, approval: { author: head.author, reviewer: head.reviewer, publisher: user } };
        current.active = version;
        head.stage = "published";
      }
    } else if (action === "rollback") {
      if (!active || active.version !== version) return failure("40001");
      if (active.author === user) return failure("42501");
      revision = active;
      current.active = data;
    } else {
      return failure("22023");
    }
    current.audit.push({ action, actor: user, version, fingerprint: revision.configurationFingerprint, at, previous,
      ...(action === "rollback" ? { target: data } : {}) });
    current.epoch++;
    histories.set(id, current);
    if (control.dropAck) { control.dropAck = false; throw Error("Synthetic disconnect after commit"); }
    return success(true);
  }
  return control;
}
