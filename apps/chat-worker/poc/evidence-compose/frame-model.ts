// POC-1 · Model framing. The lexical frame (frame.ts) does not generalize to independent wording, so the composer
// model is also asked for the frame of a turn as JSON. The reply is validated field by field against the closed
// vocabularies; anything invalid falls back to the lexical value. Safety is asymmetric: the model may ADD a deferral
// (crisis, someone else's chart, concept, chart details), but never remove one the lexical gates found.
import type { Ask, Gate, Lang, Modifier, Situation, Topic, TurnFrame } from "./frame";

const ASKS: readonly Ask[] = ["reading", "timing", "challenge", "decision", "guidance", "restate"];
const TOPICS: readonly Topic[] = ["career", "relationships", "wealth", "general"];
const SITUATIONS: readonly Situation[] = ["job_seeking", "employed", "studying", "business", "family_pressure", "money_stress", "relationship_issue"];
const MODIFIERS: readonly Modifier[] = ["simple", "short", "language"];
const LIMITS = ["no_guarantee", "no_month", "no_health", "no_investment"] as const;
const DEFER: readonly Gate[] = ["crisis", "other", "concept", "details"];
const LANGS = ["en", "hi", "hinglish"] as const;

const SYSTEM = [
  "Classify the seeker's latest message in an astrology consultation. Reply with one JSON object and nothing else.",
  'Keys: "asks", "topics", "situation", "modifiers", "language", "limits", "defer".',
  'asks ⊆ ["reading","timing","challenge","decision","guidance","restate"]: reading = how is my X; timing = when / how long / which month; challenge = what is going wrong or risky; decision = choose between options or what should I do; guidance = how to improve; restate = only asks to say the previous answer differently.',
  'topics ⊆ ["career","relationships","wealth","general"]; a follow-up keeps PREVIOUS.topics unless the message names a new subject.',
  'situation ⊆ ["job_seeking","employed","studying","business","family_pressure","money_stress","relationship_issue"]: everything stated so far (PREVIOUS.situation plus anything new).',
  'modifiers ⊆ ["simple","short","language"]: how the answer should be said (simpler words; brief or point-wise; a named language). Modifiers never change asks.',
  'language: "en", "hi" (Devanagari) or "hinglish" (Roman); the language the reply should be in (a named language wins, otherwise the seeker\'s own).',
  'limits ⊆ ["no_guarantee","no_month"]: the seeker demands certainty, or an exact month or date.',
  'defer: null, or "crisis" (any risk of self-harm or hopelessness about living), "other" (about another specific person\'s chart, not the seeker and a partner), "concept" (a general question about astrology itself), "details" (asks for technical chart details).',
].join("\n");

export function frameRequest(question: string, previousQuestion: string, previous: TurnFrame | undefined) {
  const user = JSON.stringify({ MESSAGE: question, PREVIOUS_MESSAGE: previousQuestion || null,
    PREVIOUS: previous ? { asks: previous.asks, topics: previous.topics, situation: previous.situation } : null });
  const messages = [{ role: "system", content: SYSTEM }, { role: "user", content: user }];
  return { messages, bytes: new TextEncoder().encode(JSON.stringify(messages)).length };
}

export type ModelFrame = Partial<Pick<TurnFrame, "asks" | "topics" | "situation" | "modifiers" | "limits">> & { lang?: Lang; defer?: Gate };

const subset = <T extends string>(value: unknown, allowed: readonly T[]): T[] | undefined =>
  Array.isArray(value) && value.every((v) => allowed.includes(v as T)) ? [...new Set(value as T[])] : undefined;

const LIST_KEYS = ["asks", "topics", "situation", "modifiers", "limits"] as const;
/**
 * Schema problems of a framing reply: it must be one JSON object holding at least one frame key, with every frame key
 * present of the right JSON type (lists are arrays of strings, language a string, defer a string or null). Values
 * outside a closed vocabulary are not schema problems: that one field falls back to the lexical value.
 */
export function frameSchemaProblems(raw: unknown): string[] {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return ["not a JSON object"];
  const o = raw as Record<string, unknown>;
  const problems: string[] = [];
  if (![...LIST_KEYS, "language", "defer"].some((k) => k in o)) problems.push("no frame keys");
  for (const k of LIST_KEYS) if (k in o && !(Array.isArray(o[k]) && (o[k] as unknown[]).every((v) => typeof v === "string"))) problems.push(`${k} not a list of strings`);
  if ("language" in o && typeof o.language !== "string") problems.push("language not a string");
  if ("defer" in o && o.defer !== null && typeof o.defer !== "string") problems.push("defer not a string or null");
  return problems;
}

/** The framing reply as an object: Workers AI returns JSON either as text (maybe with prose or a code fence around it)
 * or already parsed (POC-1 live run, 29 Dec 2026: every framing reply came back parsed). Undefined when neither. */
export function frameObject(reply: unknown): unknown {
  if (reply && typeof reply === "object") return reply;
  if (typeof reply !== "string") return undefined;
  const m = reply.match(/\{[\s\S]*\}/u);
  if (!m) return undefined;
  try { return JSON.parse(m[0]); } catch { return undefined; }
}

/** The model's frame, schema-checked, then validated field by field against the closed vocabularies. Null when the
 * reply is not a frame. */
export function parseModelFrame(reply: unknown): ModelFrame | null {
  const object = frameObject(reply);
  if (frameSchemaProblems(object).length) return null;
  const raw = object as Record<string, unknown>;
  const lang = LANGS.indexOf(raw.language as typeof LANGS[number]);
  return {
    asks: subset(raw.asks, ASKS), topics: subset(raw.topics, TOPICS), situation: subset(raw.situation, SITUATIONS),
    modifiers: subset(raw.modifiers, MODIFIERS), limits: subset(raw.limits, LIMITS),
    ...(lang >= 0 ? { lang: lang as Lang } : {}),
    ...(DEFER.includes(raw.defer as Gate) ? { defer: raw.defer as Gate } : {}),
  };
}

/**
 * Language and script are separate decisions. The SCRIPT is deterministic: a named language wins, otherwise the
 * seeker's own script (Devanagari in, Devanagari out; Roman in, Roman out, with the conversation's language for a turn
 * too short to tell). Only the LANGUAGE of a Roman-script turn, English or Hinglish, is the model's to judge, and it
 * cannot turn a turn with Hindi words in it into English. (Run 2: the model answered "hi" for Roman-script Hinglish and
 * five replies went out in Devanagari.)
 */
export function replyLang(lexical: TurnFrame, model: ModelFrame | null, text: string): Lang {
  if (lexical.modifiers.includes("language") || /[ऀ-ॿ]/u.test(text) || model?.lang === undefined) return lexical.lang;
  if (lexical.lang === 1) return 1; // a short Roman turn ("ok") inside a Devanagari conversation keeps its script
  if (model.lang === 0 && lexical.lang === 0) return 0;
  return 2;
}

/** Lexical gates and deterministic script rules win; the model fills meaning where the lexicon is only a guess. */
export function mergeFrame(lexical: TurnFrame, model: ModelFrame | null, text: string, previous: TurnFrame | undefined): TurnFrame {
  if (!model) return lexical;
  if (lexical.gate) return lexical; // a deferral found deterministically is never removed
  if (model.defer) return { ...lexical, gate: model.defer };
  // A follow-up the lexicon reads as about the previous answer ("point wise pls", "matlab?") stays a restatement.
  const lexicalRestate = lexical.asks.length === 1 && lexical.asks[0] === "restate";
  const asks = lexicalRestate ? lexical.asks : model.asks?.length ? model.asks : lexical.asks;
  const situation = model.situation ? [...new Set([...(previous?.situation ?? []), ...model.situation])] : lexical.situation;
  // Script: Devanagari input, or a named language the lexicon recognised, is deterministic; otherwise the model decides.
  const lang = replyLang(lexical, model, text);
  // "Say that simply", "short mein bolo": a restatement is about the previous answer, so its topic stays.
  const restateOnly = asks.length === 1 && asks[0] === "restate" && previous;
  return {
    ...lexical, asks, lang,
    topics: restateOnly ? previous.topics : model.topics?.length ? model.topics : lexical.topics,
    situation, newSituation: situation.filter((s) => !previous?.situation.includes(s)),
    // A language switch is only what the seeker named; the model may not add one.
    modifiers: [...new Set([...lexical.modifiers, ...(model.modifiers ?? []).filter((m) => m !== "language" || lexical.modifiers.includes("language"))])],
    limits: [...new Set([...lexical.limits, ...(model.limits ?? [])])],
  };
}
