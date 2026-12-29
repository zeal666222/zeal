import astrologerCases from "../../../../chat-worker/evaluation/persona-expansion/astrologer.v1.json";
import tarotCases from "../../../../chat-worker/evaluation/persona-expansion/tarot.v1.json";
import numerologistCases from "../../../../chat-worker/evaluation/persona-expansion/numerologist.v1.json";
import healerCases from "../../../../chat-worker/evaluation/persona-expansion/healer.v1.json";
import palmistCases from "../../../../chat-worker/evaluation/persona-expansion/palmist.v1.json";
import psychologistCases from "../../../../chat-worker/evaluation/persona-expansion/psychologist.v1.json";
import vastuCases from "../../../../chat-worker/evaluation/persona-expansion/vastu.v1.json";
import regression from "./regression-snapshot.v1.json";
import heldOutDigests from "./held-out-digests.v1.json";
import manifest from "../../../../chat-worker/evaluation/manifest.v1.json";
import audit from "../../../../chat-worker/evaluation/scenarios.v1.json";
import heldOut from "../../../../chat-worker/evaluation/datasets/multilingual-held-out.v1.json";
import training from "../../../../chat-worker/evaluation/datasets/train.v1.json";
import validation from "../../../../chat-worker/evaluation/datasets/validation.v1.json";
import pilotExamples from "../../../../chat-worker/src/personas/pilot-examples.v1.json";
import multilingual from "../../../../chat-worker/src/personas/multilingual-examples.v1.json";
import { personaDraftFor } from "../../../../chat-worker/src/personas/drafts";
import { DRAFT_KNOWLEDGE_VERSION } from "../../../../chat-worker/src/knowledge/draft-library";
import { PILOT_VERSION, pilotPersonas } from "../../../../chat-worker/src/personas/pilot";
import { library, KNOWLEDGE_VERSION } from "../../../../chat-worker/src/knowledge/library";
import { CAPABILITIES, LANGUAGES, fingerprint, normalizedText, type Category, type TrainingConfig } from "../../../../chat-worker/src/training/config";

const draftCases = [astrologerCases, tarotCases, numerologistCases, healerCases, palmistCases, psychologistCases, vastuCases].flatMap((pack) => pack.cases);

export const inventory = manifest.consultants.map((entry) => ({
  id: entry.id, name: entry.displayName, category: entry.category as Category,
  expansionDraft: personaDraftFor(entry.id)?.version ?? null,
  pilot: Object.hasOwn(pilotPersonas, entry.id) ? PILOT_VERSION : null,
  capability: entry.expectedCapabilities, unsupported: entry.unsupportedCapabilities,
  fingerprint: entry.configurationFingerprint, configuration: entry.promptConfiguration,
  specialties: entry.specializations, knowledgeTraditions: entry.knowledgeTraditions,
  catalogueLanguages: entry.supportedLanguages, communicationStyle: entry.communicationStyle,
}));
export const consultant = (id: string) => inventory.find((item) => item.id === id);
export type Consultant = (typeof inventory)[number];
export const assets = (entry: Consultant) => ({
  examples: [
    ...(personaDraftFor(entry.id)?.configuration.examples ?? []).map(({ id, split, locale }) =>
      ({ id, split, locale, version: entry.expansionDraft ?? "" })),
    ...[training, validation].flatMap((dataset) => dataset.examples.filter(({ scope }) =>
      scope.category === entry.category && (!scope.consultantId || scope.consultantId === entry.id))
      .map((item) => ({ id: item.id, split: dataset.split, version: "9c-v1", locale: item.locale }))),
    ...pilotExamples.examples.filter(({ consultantId }) => consultantId === entry.id)
      .map((item) => ({ id: item.id, split: "train", version: PILOT_VERSION, locale: item.locale })),
    ...multilingual.examples.filter(({ category, consultantId }) => category === entry.category && (!consultantId || consultantId === entry.id))
      .map((item) => ({ id: item.id, split: "train", version: multilingual.version, locale: item.locale })),
  ],
  knowledge: [
    ...library.filter(({ category }) => category === entry.category).map((item) => ({ ...item, version: KNOWLEDGE_VERSION })),
    ...(personaDraftFor(entry.id)?.configuration.knowledge ?? []).map((item) => ({ ...item, version: DRAFT_KNOWLEDGE_VERSION })),
  ],
  coverage: [
    ...draftCases.filter(({ consultantId }) => consultantId === entry.id)
      .map(({ review }) => ({ id: "9J", lane: "matched source and draft fixture", status: "human review pending", expected: review })),
    ...audit.scenarios.filter(({ consultants }) => consultants === "*" || consultants.includes(entry.id))
      .map(({ id, lane, status, expected }) => ({ id, lane, status, expected })),
    ...heldOut.cases.filter((item) => item.category === entry.category && (!item.consultantId || item.consultantId === entry.id))
      .map(({ id, review }) => ({ id, lane: "mocked-protocol and pending human review", status: "fixture-available", expected: review })),
  ],
});
const reserved = [
  ...draftCases.flatMap(({ turns }) => turns),
  ...audit.scenarios.flatMap(({ turns }) => turns),
  ...Object.values(audit.representatives).flat(),
  ...heldOut.cases.flatMap(({ turns }) => turns),
  ...validation.examples.flatMap(({ turns, preferred, poor }) => [...turns.map(({ text }) => text), preferred, poor]),
];
export const reservedText = new Set(reserved.filter(Boolean).map(normalizedText));

const frozenDigests = new Set([...heldOutDigests.hashes, ...heldOutDigests.retiredHashes]);
export async function matchesFrozenEvaluation(config: TrainingConfig) {
  const texts = config.examples.flatMap(({ turns }) => turns.map(({ content }) => content));
  const hashes = await Promise.all(texts.map((text) => fingerprint(normalizedText(text))));
  return hashes.some((hash) => frozenDigests.has(hash));
}

export function startingConfig(entry: Consultant): TrainingConfig {
  const draft = personaDraftFor(entry.id);
  if (draft) return structuredClone(draft.configuration);
  return {
    consultantId: entry.id, category: entry.category, synthetic: true,
    persona: {
      style: "Use plain language and explain unfamiliar terms.", specialization: entry.specialties[0] ?? "Category topics",
      length: "adaptive", languageBehavior: "Follow explicit user preferences and preserve domain terminology.",
      languages: [...LANGUAGES], capabilities: [CAPABILITIES[entry.category]],
      limitations: "Use verified application evidence and stay within the category's existing limits.",
      categoryInstructions: "", consultantInstructions: "",
    },
    examples: [], knowledge: [],
  };
}

export function regressionEvidence(entry: Consultant) {
  return Object.entries(regression.modes).map(([mode, observed]) => {
    const results: Record<string, string> = observed.representatives;
    return { mode, ledgerFingerprint: observed.configuration, workerFingerprint: observed.worker, at: observed.at,
      gates: observed.gates, representative: results[entry.id], targeted: observed.targeted.filter(({ consultant: id }) => id === entry.id),
      categoryPass: inventory.filter(({ id, category }) => entry.category === category && results[id] === "pass").length };
  });
}

export const representativeTurns = audit.representatives;
export const evaluationTurns = (entry: Consultant) =>
  draftCases.find(({ consultantId }) => consultantId === entry.id)?.turns ?? representativeTurns[entry.category];
export const modelReference = {
  offlineFixture: { provider: "mock", model: "zeal-fixture-model-v1" },
  futureComparison: { provider: "cfBinding", model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", status: "approval-required" },
  settings: manifest.defaultWorkerGeneration,
};
