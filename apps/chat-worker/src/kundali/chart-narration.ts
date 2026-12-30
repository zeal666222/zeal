import type { Env } from "../env";
import type { ConversationLanguage } from "../support/multilingual";
import { prepareApprovedChartEvidence } from "./chart-egress-preflight";
import type { InterpretationIntent } from "./interpretation-intent";
import type { ChartProjection, TopicFocus } from "./private-interpretation";

/**
 * LLM narration of verified chart facts. Disabled unless every gate holds:
 *  1. AI_CHART_NARRATION = "approved-v1" (unset in every shipped config),
 *  2. a real approved provider (never the local mock),
 *  3. an unrevoked, unexpired chart_egress_approval for the exact transport/model, and
 *  4. an unrevoked, unexpired chart_egress_consent receipt for this user, room, consultant,
 *     profile revision and division (checked again before the provider attempt).
 * Only the D1/D9 projection (no degrees, no birth data) can leave the Worker.
 */
export function chartNarrationEnabled(env: Env) {
  return (env.AI_CHART_NARRATION === "approved-v1" || env.AI_CHART_NARRATION === "consultation-v1") && env.AI_PROVIDER_MODE !== "mock" && Boolean(env.CF_AI_MODEL);
}

/** The persona call answers the chart turn with the verified facts in its context (one model call). */
export const chartConsultationMode = (env: Env) => chartNarrationEnabled(env) && env.AI_CHART_NARRATION === "consultation-v1";

async function currentReceipt(env: Env, userId: string, roomId: string, consultantId: string, division: number) {
  const now = Date.now();
  return env.DB.prepare(`
    SELECT c.id, c.policy_id FROM chart_egress_consent c JOIN chart_egress_approval a USING(policy_id)
    WHERE c.user_id = ? AND c.room_id = ? AND c.consultant_id = ? AND c.division = ?
      AND a.transport = 'cfBinding' AND a.model = ? AND c.revoked_at IS NULL AND a.revoked_at IS NULL
      AND c.granted_at <= ? AND c.expires_at > ? AND a.expires_at > ?
    ORDER BY c.granted_at DESC LIMIT 1
  `).bind(userId, roomId, consultantId, division, env.CF_AI_MODEL ?? "", now, now, now)
    .first<{ id: string; policy_id: string }>();
}

export async function prepareChartNarration(env: Env, scope: {
  userId: string; roomId: string; consultantId: string; intent: InterpretationIntent;
}) {
  if (!chartNarrationEnabled(env)) return null;
  try {
    const intent: InterpretationIntent = { ...scope.intent, tools: undefined, degrees: false };
    const receipt = await currentReceipt(env, scope.userId, scope.roomId, scope.consultantId, intent.division);
    if (!receipt) return null;
    const projection = await prepareApprovedChartEvidence(env, {
      userId: scope.userId, roomId: scope.roomId, consultantId: scope.consultantId, consentId: receipt.id,
      policyId: receipt.policy_id, model: env.CF_AI_MODEL ?? "", transport: "cfBinding", intent,
    });
    if (!projection) return null;
    const authorizeAttempt = async (provider: string, model: string) => provider === "cfBinding" && model === env.CF_AI_MODEL
      && (await currentReceipt(env, scope.userId, scope.roomId, scope.consultantId, intent.division).catch(() => null))?.id === receipt.id;
    return { projection, authorizeAttempt };
  } catch {
    return null;
  }
}

const PLANETS = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu", "Ketu"];
const SIGNS = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"];
const ORDINAL = /\b(\d{1,2})(?:st|nd|rd|th)\s+house\b|\bhouse\s+(\d{1,2})\b|\bbhav\s+(\d{1,2})\b|भाव\s*(\d{1,2})/giu;

/** Accept narration only when every planet/sign/house it states is in the verified facts. */
export function validateChartNarration(text: string, projection: ChartProjection, focus: TopicFocus[]) {
  if (!text || text.length > 1800) return false;
  if (/https?:|www\.|\b(?:19|20)\d{2}\b|\b\d{1,2}[/-]\d{1,2}\b|\d+\s*°|\b(?:guarantee|will definitely|certainly will|dasha|antardasha|mahadasha)\b/iu.test(text)) return false;
  const facts = projection.facts;
  const placed = new Map<string, { sign: string; house: number }>();
  for (const fact of facts) if (fact.kind === "planet") placed.set(fact.planet, { sign: fact.sign, house: fact.house });
  const knownSigns = new Set<string>([...facts.flatMap((fact) => "sign" in fact ? [fact.sign] : []), ...focus.map(({ sign }) => sign)]);
  const knownHouses = new Set<number>([...facts.flatMap((fact) => "house" in fact ? [fact.house] : []),
    ...focus.flatMap(({ house, lordHouse }) => lordHouse ? [house, lordHouse] : [house])]);
  const knownPlanets = new Set<string>([...placed.keys(), ...focus.flatMap(({ lord, occupants }) => [...(lord ? [lord] : []), ...occupants])]);
  for (const sentence of text.split(/(?<=[.!?।])\s+/u)) {
    const planets = PLANETS.filter((planet) => new RegExp(`\\b${planet}\\b`, "u").test(sentence));
    const signs = SIGNS.filter((sign) => new RegExp(`\\b${sign}\\b`, "u").test(sentence));
    const houses = [...sentence.matchAll(ORDINAL)].map((match) => Number(match[1] ?? match[2] ?? match[3] ?? match[4]));
    if (planets.some((planet) => !knownPlanets.has(planet)) || signs.some((sign) => !knownSigns.has(sign))
      || houses.some((house) => !knownHouses.has(house))) return false;
    // A sentence pairing one planet with one sign or house must match that planet's placement.
    if (planets.length === 1 && placed.has(planets[0]!)) {
      const { sign, house } = placed.get(planets[0]!)!;
      if ((signs.length === 1 && signs[0] !== sign && !focus.some((entry) => entry.sign === signs[0] && entry.occupants.includes(planets[0]!)))
        || (houses.length === 1 && houses[0] !== house && !focus.some((entry) => entry.lord === planets[0] && entry.house === houses[0]))) return false;
    }
  }
  return true;
}

export function chartNarrationPrompt(input: {
  systemPrompt: string; graphProfile?: string; graphEvidence?: { title: string; summary: string }[];
  projection: ChartProjection; focus: TopicFocus[]; question: string; language: ConversationLanguage; languageRule: string;
}) {
  const facts = input.projection.facts.map(({ id: _id, ...fact }) => fact);
  return [
    { role: "system" as const, content: [
      input.systemPrompt,
      ...(input.graphProfile ? ["CONSULTANT PROFILE\n" + input.graphProfile] : []),
      "CHART NARRATION RULES",
      "Answer the seeker's question using only the verified chart facts supplied. Do not state any planet, sign or house that is not in them.",
      "Explain what the placements suggest for the question as traditional, symbolic interpretation for reflection, in your own consultant voice.",
      "Give no dates, ages, time windows, dasha periods, degrees, guarantees, medical, legal or financial directives, and no remedies that cost money.",
      "Do not repeat the fact list. Keep to 2 short paragraphs and end with one practical reflection question.",
      input.languageRule,
    ].join("\n\n") },
    { role: "user" as const, content: "VERIFIED CHART FACTS (read-only)\n" + JSON.stringify({
      division: input.projection.division, convention: input.projection.convention, facts, questionFocus: input.focus,
      ...(input.graphEvidence?.length ? { consultantKnowledge: input.graphEvidence } : {}),
    }) },
    { role: "user" as const, content: input.question },
  ];
}
