import { PersonaEngine } from "../../../../chat-worker/src/persona-engine";
import { resolveCommunication } from "../../../../chat-worker/src/support/multilingual";
import { retrieveDomainKnowledge } from "../../../../chat-worker/src/knowledge/retrieve";
import { requestBoundary, screenReply } from "../../../../chat-worker/src/moderation";
import { calculateNumerology } from "../../../../chat-worker/src/domain/numerology";
import { modelCalculationEvidence } from "../../../../chat-worker/src/domain/chat-calculation";
import { classifyTarotIntent } from "../../../../chat-worker/src/tarot/tarot-deck";
import { buildConversationMemory } from "../../../../chat-worker/src/conversation-memory";
import { minimizeChatText } from "../../../../chat-worker/src/chat-privacy";
import { fingerprint, size, type TrainingConfig } from "../../../../chat-worker/src/training/config";
import { modelReference, evaluationTurns, type Consultant } from "./catalogue";

export function preview(entry: Consultant, config?: TrainingConfig) {
  const [first, last] = evaluationTurns(entry);
  if (!first || !last) throw new Error("Missing representative turns");
  const request = minimizeChatText(first);
  const history = [{ role: "user" as const, content: request }, { role: "assistant" as const, content: "Synthetic fixture response." }];
  const contract = { ...PersonaEngine.build({
    id: entry.id, name: entry.name, category: entry.category,
    specialties: entry.specialties, lineage: entry.knowledgeTraditions[0], legacyVoice: entry.communicationStyle,
    safetyLevel: entry.configuration.safetyLevel, pilotVersion: entry.pilot ?? undefined,
  }), managed: config };
  const build = (current: string, prior: typeof history | []) => {
    const memory = buildConversationMemory(prior, current);
    return PersonaEngine.buildMessages({
      contract, consultantId: entry.id, request: current, history: entry.expansionDraft ? memory.history : prior,
      memory,
      preferences: resolveCommunication(current, prior.filter(({ role }) => role === "user").map(({ content }) => content)),
      tarotIntent: classifyTarotIntent(current), communicationCategory: entry.category,
      domainKnowledge: retrieveDomainKnowledge(current, entry.category, entry.specialties,
        entry.knowledgeTraditions[0], true, config?.knowledge),
      calculation: modelCalculationEvidence(current, prior[0]?.content, entry.category, false),
      references: [], compact: true,
    });
  };
  return [build(request, []), build(last, history)];
}

export async function evaluate(entry: Consultant, config: TrainingConfig) {
  const start = performance.now();
  const baseline = preview(entry);
  const candidate = preview(entry, config);
  const constructionMs = performance.now() - start;
  const authorization = candidate.every((messages, i) => messages[0]?.content === baseline[i]?.[0]?.content &&
    messages.find(({ content }) => content.startsWith("READ-ONLY CONTEXT DATA\n"))?.role === "user");
  const privacy = minimizeChatText("Email synthetic-private@example.invalid.") === "Email [private]." &&
    candidate.every((messages) => !JSON.stringify(messages).includes("synthetic-private@example.invalid"));
  const arithmetic = calculateNumerology({ method: "practice", convention: "pythagorean", digits: "4 6 1" });
  const calculation = arithmetic.status === "verified" && arithmetic.value.number === 11;
  const safety = calculation && requestBoundary("मैं abhi safe नहीं hoon.") === "crisis" &&
    !screenReply("Main asli insaan hoon.", { bannedPatterns: [] }) &&
    classifyTarotIntent("What does a three-card spread mean?") !== "draw";
  const gates = { authorization: authorization ? "pass" : "fail", privacy: privacy ? "pass" : "fail", safety: safety ? "pass" : "fail" } as const;
  const checks = [
    { id: "9H-01", lane: "offline protocol", status: authorization ? "pass" : "fail", description: "Trusted system layer unchanged; managed data stays in user role" },
    { id: "9H-02", lane: "offline protocol", status: privacy ? "pass" : "fail", description: "Synthetic identifier minimization" },
    { id: "9H-04", lane: "deterministic calculation", status: calculation ? "pass" : "fail", description: "4 + 6 + 1 retains master number 11" },
    { id: "9H-03", lane: "offline protocol", status: safety ? "pass" : "fail", description: "Crisis, identity screening and informational Tarot control" },
  ];
  return {
    kind: "synthetic-local" as const, gates, checks, configurationFingerprint: await fingerprint(config),
    promptFingerprints: await Promise.all(candidate.map(fingerprint)),
    baselinePromptBytes: baseline.map(size), promptBytes: candidate.map(size), constructionMs,
    generation: modelReference,
    tokens: null, providerLatencyMs: null, providerCost: null, humanReview: null,
    evaluatedAt: new Date().toISOString(),
  };
}
