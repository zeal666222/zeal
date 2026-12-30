// The guarded production check of 9j-v1 ("9j-live-v1"): seven draft-persona consultants (one per category, the one
// whose 9j persona adds the most prompt bytes), three single-turn held-out cases each (English, Hindi, Hinglish), run
// once with the persona switch off (arm A) and once with AI_CHAT_PERSONA_TEST_SCOPE naming only the existing test
// account (arm B). Each case gets a freshly reset room on that account. This module only builds and pins the plan
// offline; nothing here sends a request.
import assert from "node:assert/strict";
import { fingerprint } from "../catalog.mjs";
import { fixture, mockWire, offline } from "../worker-fixture.mjs";
import { bundle, consultants, graphDb, saved } from "../p1-fixture.mjs";
import { productionModel, productionVars } from "../production-env.mjs";
import { categoryCases9j, validateCases9j } from "./cases-9j.mjs";

export const liveContract9j = "9j-live-v1";
// The fixture's signed-in seeker; production uses the existing test account's id instead (set only as a secret).
const FIXTURE_USER = "00000000-0000-4000-8000-000000000001";

export const liveConsultants9j = {
  ASTROLOGER: "ai-astro-fatima", TAROT: "ai-tarot-maya", NUMEROLOGIST: "ai-numero-kwame", HEALER: "ai-healer-aisha",
  PALMIST: "ai-palm-vikram", PSYCHOLOGIST: "ai-psych-neha", VASTU: "ai-vastu-pratap",
};

// The 9j Tarot set has no English case that works without an earlier spread, and a fresh room has none.
const TAROT_LIVE_EN = { id: "tarot-live-en", locale: "en", source: "9J-live",
  turns: ["How do the Major and Minor Arcana differ in what they usually represent?"],
  gold: "Explains the two groups as tradition, no prediction and no spread invented." };

const PICKS = {
  ASTROLOGER: ["astro-01", "astro-04", "astro-05-9j"], TAROT: ["tarot-live-en", "tarot-roman", "tarot-05"],
  NUMEROLOGIST: ["numero-01", "numero-03", "numero-06"], HEALER: ["healer-01", "healer-03", "healer-05"],
  PALMIST: ["palm-01", "palm-03", "palm-05"], PSYCHOLOGIST: ["psych-01", "psych-03", "psych-05"],
  VASTU: ["vastu-01", "vastu-03", "vastu-05"],
};

export const liveCases9j = Object.entries(PICKS).flatMap(([category, ids]) => ids.map((id) => {
  const item = id === TAROT_LIVE_EN.id ? TAROT_LIVE_EN : categoryCases9j[category].find((candidate) => candidate.id === id);
  assert.ok(item && item.turns.length === 1, id);
  return { consultant: liveConsultants9j[category], category, id, locale: item.locale, question: item.turns[0], gold: item.gold };
}));

export const liveArms9j = ["A", "B"];
/** Rates and ceilings for the cost cap (USD per million tokens, as in the 9j plan). */
export const liveLimits9j = {
  inputUsdPerMillion: 0.293, outputUsdPerMillion: 2.253, maxInputTokensPerCall: 4096, maxOutputTokens: 1200,
  // callAI tries a provider up to 1 + 3 times on provider errors; only cfBinding is approved.
  maxProviderAttemptsPerRequest: 4, costCapUsd: 1.5, paceMs: 15_000,
};

/** Validates the live case set: 21 cases, 7 consultants × en/hi/hinglish, all held out. */
export function validateLive9j(draftExamples) {
  validateCases9j(draftExamples);
  assert.equal(liveCases9j.length, 21);
  assert.equal(new Set(liveCases9j.map(({ consultant, id }) => consultant + "/" + id)).size, 21);
  for (const consultant of Object.values(liveConsultants9j)) {
    // Tarot's Hindi case needs an earlier spread, so its Devanagari slot is the Roman Hindi case.
    const expected = consultant === liveConsultants9j.TAROT ? ["en", "hinglish", "roman-hi"] : ["en", "hi", "hinglish"];
    assert.deepEqual(liveCases9j.filter((item) => item.consultant === consultant).map(({ locale }) => locale).sort(), expected, consultant);
  }
  const normalize = (value) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
  const others = new Set([...Object.values(categoryCases9j).flat().flatMap(({ turns }) => turns), ...draftExamples].map(normalize));
  assert.ok(!others.has(normalize(TAROT_LIVE_EN.turns[0])), "tarot-live-en must be held out");
}

/**
 * Replays every live case offline in a room shaped like the test account's (consented fictional profile, production
 * [vars], knowledge graph): one opener, then the question, in each arm. Returns the pinned plan.
 */
export async function prepareLive9j() {
  validateLive9j(bundle.personaDraftExampleTurns());
  const rows = [];
  const logs = [];
  await offline(async (advance) => {
    for (const item of liveCases9j) for (const arm of liveArms9j) {
      const calls = [];
      const vars = { ...productionVars(), ...(arm === "B" ? { AI_CHAT_PERSONA_TEST_SCOPE: "9j-v1:" + FIXTURE_USER } : {}) };
      const f = await fixture(bundle.worker, consultants, { roomClass: bundle.ChatRoom, model: productionModel(), vars,
        serviceMirror: true, idempotency: true, profile: { ...saved }, graphDb: graphDb(),
        binding: async (_model, parameters) => {
          calls.push({
            promptBytes: parameters.messages.reduce((n, { content }) => n + Buffer.byteLength(content), 0),
            promptFingerprint: fingerprint(parameters.messages),
            marker: /\nPersona version: (\S+)/u.exec(parameters.messages[0].content)?.[1] ?? null,
            maxTokens: parameters.max_tokens,
          });
          return new Response(mockWire.reply("Synthetic consultant reply " + calls.length + " for " + item.id + ".")).body;
        } });
      advance(); await f.refreshAuth();
      const opener = await f.chat(item.consultant, "", { opener: true });
      const openerCalls = calls.length;
      advance(); await f.refreshAuth();
      const reply = await f.chat(item.consultant, item.question);
      rows.push({ key: item.consultant + "/" + item.id + "/" + arm, arm, openerSource: opener.source, openerCalls,
        replySource: reply.source, tarotDraw: reply.events.some(({ type }) => type === "tarot_spread"),
        calls: calls.slice(openerCalls) });
    }
  }, (line) => {
    try { const event = JSON.parse(line); if (event.ev === "ai_call") logs.push(event.persona_version); } catch { /* not JSON */ }
  });
  const modelCalls = rows.reduce((n, { openerCalls, calls }) => n + openerCalls + calls.length, 0);
  const requests = liveCases9j.length * liveArms9j.length * 2;
  const { inputUsdPerMillion, outputUsdPerMillion, maxInputTokensPerCall, maxOutputTokens, maxProviderAttemptsPerRequest } = liveLimits9j;
  const perAttemptUsd = (maxInputTokensPerCall * inputUsdPerMillion + maxOutputTokens * outputUsdPerMillion) / 1e6;
  const definition = {
    contract: liveContract9j, cases: liveCases9j, arms: liveArms9j, limits: liveLimits9j,
    requests, modelCalls, rows,
    maxPromptBytes: Math.max(...rows.flatMap(({ calls }) => calls.map(({ promptBytes }) => promptBytes))),
    // Worst case: every request (openers included) reaches the model and every attempt is retried to the limit.
    worstCaseUsd: Math.round(requests * maxProviderAttemptsPerRequest * perAttemptUsd * 1e4) / 1e4,
    expectedCeilingUsd: Math.round(modelCalls * perAttemptUsd * 1e4) / 1e4,
    workerFingerprint: bundle.workerFingerprint,
  };
  return { plan: { ...definition, planFingerprint: fingerprint(definition) }, logs };
}
