import { configErrors, digestPattern, fingerprint, shape, TRAINING_CONTRACT, type TrainingConfig } from "./config";

export interface LocalRelease {
  version: string;
  configurationFingerprint: string;
  configuration: TrainingConfig;
  gates: { authorization: "pass"; privacy: "pass"; safety: "pass" };
  evidence: "synthetic-local";
  approval: { author: string; reviewer: string; publisher: string };
}

export interface LocalBundle { contract: typeof TRAINING_CONTRACT; releases: LocalRelease[] }

export async function verifyLocalBundle(json: string, pin: string): Promise<ReadonlyMap<string, LocalRelease> | undefined> {
  if (!digestPattern.test(pin) || new TextEncoder().encode(json).length > 1_100_000) return;
  try {
    const input: unknown = JSON.parse(json);
    if (!shape(input, "contract releases") || input.contract !== TRAINING_CONTRACT
      || !Array.isArray(input.releases) || input.releases.length > 44 || await fingerprint(input) !== pin) return;
    const releases = new Map<string, LocalRelease>();
    for (const item of input.releases as unknown[]) {
      if (!shape(item, "version configurationFingerprint configuration gates evidence approval") || item.evidence !== "synthetic-local"
        || typeof item.version !== "string" || !/^9h-[a-f0-9-]{36}$/u.test(item.version)
        || typeof item.configurationFingerprint !== "string" || !digestPattern.test(item.configurationFingerprint)
        || configErrors(item.configuration).length || await fingerprint(item.configuration) !== item.configurationFingerprint
        || !shape(item.approval, "author reviewer publisher")
        || !Object.values(item.approval).every((actor) => typeof actor === "string" && /^[\w-]{1,70}$/u.test(actor))
        || item.approval.author === item.approval.reviewer || item.approval.author === item.approval.publisher
        || !shape(item.gates, "authorization privacy safety") || !Object.values(item.gates).every((gate) => gate === "pass")) return;
      const release = item as unknown as LocalRelease;
      if (releases.has(release.configuration.consultantId)) return;
      releases.set(release.configuration.consultantId, release);
    }
    return releases;
  } catch {
    return;
  }
}

interface Cache {
  pin?: string;
  json?: string;
  current?: ReadonlyMap<string, LocalRelease>;
  pending?: Promise<void>;
}
interface TrainingEnvironment {
  ENVIRONMENT: string;
  AI_TRAINING_MODE?: string;
  AI_TRAINING_BUNDLE_PIN?: string;
  AI_TRAINING_BUNDLE_JSON?: string;
  AI_CHAT_DOMAIN_VERSION?: string;
  AI_CHAT_COMMUNICATION_VERSION?: string;
  AI_CHAT_MEMORY_VERSION?: string;
}
const cache = new WeakMap<TrainingEnvironment, Cache>();

export async function managedConfiguration(env: TrainingEnvironment, id: string, category: string) {
  if (env.ENVIRONMENT !== "development" || env.AI_TRAINING_MODE !== TRAINING_CONTRACT ||
    env.AI_CHAT_DOMAIN_VERSION === "9e-baseline" || env.AI_CHAT_COMMUNICATION_VERSION === "9f-baseline" ||
    env.AI_CHAT_MEMORY_VERSION === "9d1-baseline") return;
  const entry = cache.get(env) ?? {};
  cache.set(env, entry);
  const pin = env.AI_TRAINING_BUNDLE_PIN;
  const json = env.AI_TRAINING_BUNDLE_JSON;
  if (pin !== entry.pin || json !== entry.json) {
    entry.pin = pin;
    entry.json = json;
    entry.pending = verifyLocalBundle(json ?? "", pin ?? "").then((next) => {
      if (next && entry.pin === pin && entry.json === json) entry.current = next;
    });
  }
  await entry.pending;
  const release = entry.current?.get(id);
  if (release && release.configuration.category === category) return release.configuration;
}
