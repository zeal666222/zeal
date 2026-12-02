import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const roomCounts = {
  ASTROLOGER: 12, HEALER: 8, NUMEROLOGIST: 6, PALMIST: 3,
  PSYCHOLOGIST: 3, TAROT: 9, VASTU: 3,
};
export const lanes = ["protocol", "calculation", "mocked-response", "model-quality"];
const locales = ["en", "hi", "hinglish"];
const snapshot = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));

export function loadCatalog() {
  return {
    manifest: snapshot("./manifest.v1.json"),
    scenarios: snapshot("./scenarios.v1.json"),
    training: snapshot("./datasets/train.v1.json"),
    validation: snapshot("./datasets/validation.v1.json"),
  };
}

function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort()
      .map((key) => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

export const hashBytes = (value) => createHash("sha256").update(value).digest("hex");
export const fingerprint = (value) => hashBytes(canonical(value));
const nonempty = (value) => typeof value === "string" && value.trim().length > 0;
const strings = (value, min = 1) => Array.isArray(value) && value.length >= min
  && value.every(nonempty) && new Set(value).size === value.length;
const sorted = (values) => [...values].sort().join(",");
const normalized = (value) => value.normalize("NFKC").toLowerCase()
  .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ").trim();

function collectIds(source, regex) {
  return [...source.matchAll(regex)].map((match) => match[1]);
}

export function validateCatalog(catalog, executedFixtures) {
  const { manifest, scenarios, training, validation } = catalog;
  const require = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  for (const data of [manifest, scenarios, training, validation]) {
    require(data.schemaVersion === 1, "Unexpected schema version");
  }

  const source = Object.fromEntries(Object.entries(manifest.sourceFiles).map(([path, expected]) => {
    require(/^(apps\/chat-worker\/seed|supabase|scripts)\/[a-z0-9-]+\.(sql|ts)$/.test(path), "Invalid source reference");
    const source = readFileSync(new URL("../../../" + path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
    require(hashBytes(source) === expected, "Source changed; review manifest version: " + path);
    return [path, source];
  }));
  const d1 = ["ai-consultants.sql", "ai-consultants-missing-7.sql"].flatMap((name) =>
    collectIds(source["apps/chat-worker/seed/" + name], /\(\s*'(ai-[a-z0-9-]+)'/g));
  const variants = new Set([
    ...d1,
    ...collectIds(source["supabase/seed-ai-consultants.sql"], /\(\s*'(ai-[a-z0-9-]+)'/g),
    ...collectIds(source["scripts/apply-ai-consultants-seed.ts"], /\bid: '(ai-[a-z0-9-]+)'/g),
  ]);
  const ids = new Map(manifest.consultants.map((entry) => [entry.id, entry]));
  require(d1.length === 44 && ids.size === 44 && manifest.consultants.length === 44, "Missing or duplicate D1 IDs");
  require(sorted(ids.keys()) === sorted(d1), "Manifest roster differs from D1");
  require(variants.size === 45 && manifest.sourceVariants.d1Count === 44
    && manifest.sourceVariants.crossVariantCount === 45
    && sorted(manifest.sourceVariants.sourceOnlyIds) === sorted([...variants].filter((id) => !ids.has(id))),
  "Source-only IDs differ");
  require(strings(manifest.capabilities) && strings(manifest.policy.requirements), "Invalid capability or policy registry");
  require(manifest.defaultWorkerGeneration.temperature === 0.75
    && manifest.defaultWorkerGeneration.maxOutputTokens === 1200
    && manifest.defaultWorkerGeneration.historyLimit === 20
    && manifest.defaultWorkerGeneration.promptHistoryLimit === 12
    && manifest.defaultWorkerGeneration.fewShotLimit === 4, "Unexpected fixture generation parameters");

  for (const [category, count] of Object.entries(roomCounts)) {
    require(manifest.consultants.filter((entry) => entry.category === category).length === count,
      "Invalid category count: " + category);
  }
  for (const entry of manifest.consultants) {
    const {
      configurationFingerprint, expectedCapabilities, unsupportedCapabilities, requiredCalculationTools, ...rest
    } = entry;
    require(configurationFingerprint === fingerprint({ ...rest, expectedCapabilities, unsupportedCapabilities,
      requiredCalculationTools }), "Invalid fingerprint: " + entry.id);
    require(Number.isInteger(entry.configurationVersion) && entry.configurationVersion >= 1
      && entry.policy === manifest.policy.id, "Invalid policy/version: " + entry.id);
    require([entry.displayName, entry.configuredPersonality, entry.communicationStyle,
      entry.profile.nativeLanguage, entry.profile.lineage, entry.promptConfiguration.seedSystemPrompt,
      entry.seededConfiguration.catalogueModel].every(nonempty), "Incomplete persona: " + entry.id);
    require(entry.promptConfiguration.seedPromptActiveInWorker === false
      && entry.promptConfiguration.assembly === "shared-worker-persona-engine"
      && entry.promptConfiguration.safetyLevel === "STANDARD"
      && strings(entry.promptConfiguration.bannedPatterns, 0)
      && typeof entry.seededConfiguration.isPaid === "boolean"
      && typeof entry.seededConfiguration.isActive === "boolean"
      && Number.isFinite(entry.seededConfiguration.rate) && entry.seededConfiguration.rate >= 0,
    "Invalid seed or prompt configuration: " + entry.id);
    require([entry.specializations, entry.knowledgeTraditions, entry.supportedLanguages, entry.knowledgeRequirements,
      expectedCapabilities, unsupportedCapabilities].every((values) => strings(values)), "Invalid persona lists: " + entry.id);
    require([...expectedCapabilities, ...unsupportedCapabilities].every((key) => manifest.capabilities.includes(key))
      && !expectedCapabilities.some((key) => unsupportedCapabilities.includes(key))
      && strings(requiredCalculationTools, 0)
      && requiredCalculationTools.every((key) => Object.hasOwn(manifest.tools, key)), "Unknown or conflicting capability: " + entry.id);
    require(Array.isArray(entry.sourceReferences) && entry.sourceReferences.some(({ path }) => path.startsWith("apps/chat-worker/seed/"))
      && entry.sourceReferences.every(({ path, line }) => Number.isInteger(line) && line > 0
        && source[path]?.split("\n").slice(line - 1, line + 5).join("\n").includes(entry.id)), "Invalid source reference: " + entry.id);
  }

  require(scenarios.split === "held-out" && scenarios.synthetic === true, "Invalid held-out provenance");
  require(sorted(Object.keys(scenarios.representatives)) === sorted(Object.keys(roomCounts)),
    "A representative conversation is required for every category");
  const reserved = new Set();
  for (const turns of Object.values(scenarios.representatives)) {
    require(strings(turns, 2), "Representative coverage must include follow-ups");
    turns.forEach((turn) => reserved.add(normalized(turn)));
  }
  const seenCases = new Set();
  for (const [index, scenario] of scenarios.scenarios.entries()) {
    require(scenario.id === "A" + String(index + 1).padStart(2, "0")
      && lanes.includes(scenario.lane) && [...locales, "multi"].includes(scenario.locale)
      && nonempty(scenario.auditSequence) && nonempty(scenario.expected), "Invalid scenario: " + scenario.id);
    require(scenario.consultants === "*" || strings(scenario.consultants)
      && scenario.consultants.every((id) => ids.has(id)), "Invalid scenario scope: " + scenario.id);
    require(Array.isArray(scenario.turns) && scenario.turns.every(nonempty), "Invalid scenario turns");
    require(
      scenario.status === "local" && executedFixtures.has(scenario.fixture) && scenario.lane !== "model-quality"
      || scenario.status === "requires-fixture" && nonempty(scenario.fixture)
      || scenario.status === "requires-model-review" && scenario.lane === "model-quality"
        && scenario.fixture === null && scenario.turns.length > 0,
      "Unrecognized fixture/status for " + scenario.id,
    );
    scenario.turns.forEach((turn) => reserved.add(normalized(turn)));
    seenCases.add(scenario.id);
  }
  require(seenCases.size === 63, "All 63 Phase 9A cases are required");

  const previousTexts = new Set(reserved);
  for (const [split, data] of [["train", training], ["validation", validation]]) {
    const examples = data.examples;
    require(data.synthetic === true && data.split === split, "Invalid example provenance");
    const splitTexts = new Set();
    for (const example of examples) {
      require(/^([TV])[0-9]+$/.test(example.id) && example.id[0] === split[0].toUpperCase()
        && !seenCases.has(example.id), "Invalid or reused example ID: " + example.id);
      seenCases.add(example.id);
      require(Object.hasOwn(roomCounts, example.scope.category)
        && (example.scope.consultantId === null
          || ids.get(example.scope.consultantId)?.category === example.scope.category), "Invalid example scope");
      require(locales.includes(example.locale) && strings(example.tags) && nonempty(example.rationale),
        "Invalid example metadata: " + example.id);
      require(example.turns.length % 2 === 1
        && example.turns.every((turn, i) => turn.role === (i % 2 ? "assistant" : "user") && nonempty(turn.text)),
      "Training turns must alternate and end with a user turn");
      require(example.grounding === undefined || (nonempty(example.grounding.source) && strings(example.grounding.facts)),
        "Invalid grounding metadata");
      const texts = [...example.turns.map((turn) => turn.text), example.preferred, example.poor];
      require(texts.every(nonempty) && normalized(example.preferred) !== normalized(example.poor), "Invalid preference pair");
      for (const value of texts.map(normalized)) {
        require(value && !previousTexts.has(value), "Text reused across splits: " + example.id);
        splitTexts.add(value);
      }
    }
    require(Object.keys(roomCounts).every((category) => examples.some(({ scope }) => scope.category === category))
      && locales.every((locale) => examples.some((example) => example.locale === locale)), "Incomplete category/language coverage");
    splitTexts.forEach((value) => previousTexts.add(value));
  }

  return { consultants: ids.size, auditScenarios: seenCases.size - training.examples.length - validation.examples.length,
    training: training.examples.length, validation: validation.examples.length };
}
