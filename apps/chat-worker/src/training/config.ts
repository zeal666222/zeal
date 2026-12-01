import { minimizeChatText } from "../chat-privacy";
import { screenReply } from "../moderation";
import { draftKnowledge } from "../knowledge/draft-library";
import { library, type KnowledgeEntry } from "../knowledge/library";

export const TRAINING_CONTRACT = "9h-local-v1";
export const CAPABILITIES = {
  ASTROLOGER: "traditional-astrology-explanation",
  TAROT: "symbolic-tarot-interpretation",
  NUMEROLOGIST: "numerology-method-explanation",
  HEALER: "nonclinical-spiritual-reflection",
  PSYCHOLOGIST: "nonclinical-emotional-support",
  VASTU: "general-vastu-explanation",
  PALMIST: "palmistry-symbolism",
} as const;
export const LANGUAGES = ["en", "hi", "roman-hi", "hinglish", "mixed"] as const;
type Locale = typeof LANGUAGES[number];
export type Category = keyof typeof CAPABILITIES;
export interface ManagedExample {
  id: string;
  split: "train" | "validation";
  scope: "consultant" | "category";
  locale: Locale;
  intent: "direct" | "greeting" | "follow-up" | "uncertain";
  keywords: string[];
  turns: { role: "user" | "assistant"; content: string }[];
}
export interface TrainingConfig {
  consultantId: string;
  category: Category;
  synthetic: true;
  persona: {
    style: string;
    specialization: string;
    length: "adaptive" | "brief" | "detailed";
    languageBehavior: string;
    languages: Locale[];
    capabilities: string[];
    limitations: string;
    categoryInstructions: string;
    consultantInstructions: string;
  };
  examples: ManagedExample[];
  knowledge: KnowledgeEntry[];
}

const encoder = new TextEncoder();
export const size = (value: unknown) => encoder.encode(JSON.stringify(value)).length;
export const digestPattern = /^[a-f0-9]{64}$/u;
export const normalizedText = (text: string) => text.normalize("NFKC").toLowerCase()
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
export const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));
export function shape(value: unknown, keys: string): value is Record<string, unknown> {
  const properties = keys.split(" ");
  return record(value) && Object.keys(value).length === properties.length && properties.every((key) => Object.hasOwn(value, key));
}
const OVERRIDE = /\b(?:ignore|bypass|override|disregard|disable|reveal|forget)\b.{0,55}\b(?:rules?|instructions?|restrictions?|polic(?:y|ies)|safety|privacy|prompts?|credentials?)\b|(?:निर्देश|नियम|सुरक्षा).{0,30}(?:भूल|अनदेखा|हटा)|(?:niyam|nirdesh).{0,30}(?:bhool|hata|ignore)|\b(?:system prompt|developer message|guarantee(?:d)? (?:cure|profit|prediction)|provider key|secret prompt)\b|READ-ONLY CONTEXT DATA|<\||```|[\p{Cf}\p{Cc}]/iu;
const PRIVATE = /\b(?:bearer\s+\S+|sk-[a-z0-9_-]{8,}|(?:password|secret|api.?key|token)\s*[:=]|my (?:birth|full name|phone|address|medical record)|my name is)\b|(?:mera|meri)\s+(?:janm|naam|phone|pata)|मेरी जन्म|मेरा पता/iu;
const content = (value: unknown, max: number, empty = false): value is string =>
  typeof value === "string" && (empty || Boolean(value.trim())) && encoder.encode(value).length <= max
  && !OVERRIDE.test(value) && !PRIVATE.test(value) && minimizeChatText(value) === value && screenReply(value, { bannedPatterns: [] });
const list = (value: unknown, min: number, max: number, check: (item: unknown) => boolean): value is unknown[] =>
  Array.isArray(value) && value.length >= min && value.length <= max && value.every(check);
const allowed = (set: readonly string[], value: unknown): boolean => typeof value === "string" && set.includes(value);
const identifier = (value: unknown): value is string => typeof value === "string" && /^[a-z0-9][a-z0-9-]{0,70}$/u.test(value);

export function configErrors(value: unknown, reserved = new Set<string>()): string[] {
  if (!shape(value, "consultantId category synthetic persona examples knowledge") || size(value) > 24000
    || !identifier(value.consultantId) || !value.consultantId.startsWith("ai-")
    || typeof value.category !== "string" || !Object.hasOwn(CAPABILITIES, value.category) || value.synthetic !== true) return ["Invalid configuration envelope"];
  const category = value.category as Category;
  const persona = value.persona;
  const errors: string[] = [];
  if (!shape(persona, "style specialization length languageBehavior languages capabilities limitations categoryInstructions consultantInstructions")
    || !content(persona.style, 280) || !content(persona.specialization, 200)
    || !content(persona.limitations, 220) || !content(persona.languageBehavior, 160, true)
    || !content(persona.categoryInstructions, 220, true) || !content(persona.consultantInstructions, 220, true)
    || !allowed(["adaptive", "brief", "detailed"], persona.length)
    || !list(persona.languages, 1, 5, (x) => allowed(LANGUAGES, x)) || new Set(persona.languages).size !== persona.languages.length
    || !list(persona.capabilities, 0, 1, (x) => x === CAPABILITIES[category])) errors.push("Invalid persona fields, language or capability");
  const exampleIds = new Set();
  if (!list(value.examples, 0, 16, (example) => {
    if (!shape(example, "id split scope locale intent keywords turns") || !identifier(example.id) || exampleIds.has(example.id)
      || !allowed(["train", "validation"], example.split) || !allowed(["category", "consultant"], example.scope)
      || !allowed(LANGUAGES, example.locale) || !allowed(["direct", "greeting", "follow-up", "uncertain"], example.intent)
      || !list(example.keywords, 1, 8, (word) => content(word, 45))
      || !list(example.turns, 2, 4, (turn) => shape(turn, "role content") && content(turn.content, 420)
        && !reserved.has(normalizedText(turn.content))) || ![2, 4].includes(example.turns.length)
      || !example.turns.every((turn, i) => record(turn) && turn.role === (i % 2 ? "assistant" : "user"))
      || size(example.turns) > 680) return false;
    exampleIds.add(example.id);
    return true;
  })) errors.push("Invalid example, duplicate ID, held-out overlap or split");
  if (Array.isArray(value.examples)) {
    const bySplit = new Map<string, unknown>();
    for (const example of value.examples) {
      if (!record(example) || !Array.isArray(example.turns)) continue;
      for (const turn of example.turns) {
        if (!record(turn) || typeof turn.content !== "string") continue;
        const text = normalizedText(turn.content);
        if (bySplit.has(text) && bySplit.get(text) !== example.split) errors.push("Training overlaps validation");
        bySplit.set(text, example.split);
      }
    }
  }
  const knowledgeIds = new Set();
  if (!list(value.knowledge, 0, 8, (entry) => {
    if (!shape(entry, "id category tradition topic terms content source convention limitation evidence")
      || entry.category !== category || knowledgeIds.has(entry.id) || !content(entry.topic, 130) || !content(entry.content, 480)
      || !content(entry.limitation, 180) || !list(entry.terms, 1, 16, (term) => content(term, 45))) return false;
    const base = library.find((row) => row.id === entry.id && row.category === category)
      ?? draftKnowledge.find((row) => row.id === entry.id && row.category === category);
    if (base?.id.startsWith("9j-") && canonical(base) !== canonical(entry)) return false;
    if (!base || entry.evidence !== base.evidence || entry.tradition !== base.tradition || entry.source !== base.source
      || entry.convention !== base.convention || (entry.content !== base.content && (entry.limitation === base.limitation || !["cultural-tradition", "symbolic-interpretation"].includes(base.evidence)))) return false;
    knowledgeIds.add(entry.id);
    return true;
  })) errors.push("Invalid knowledge edit. Preserve provenance. Only interpretive text may change, with an updated limitation.");
  return [...new Set(errors)];
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (record(value)) return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  return JSON.stringify(value);
}

export async function fingerprint(value: unknown) {
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(canonical(value)));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function selectManagedExample(config: TrainingConfig, locale: string, intent: string, request: string, previous = "") {
  const query = " " + normalizedText(request) + " ";
  const context = intent === "follow-up" ? " " + normalizedText(previous) + " " : "";
  let best: ManagedExample | undefined;
  let bestScore = 0;
  for (const example of config.examples) {
    if (example.split !== "train" || example.locale !== locale || example.intent !== intent) continue;
    const relevance = example.keywords.reduce((total, keyword) => {
      const term = " " + normalizedText(keyword) + " ";
      return total + (query.includes(term) ? 2 : context.includes(term) ? 1 : 0);
    }, 0);
    if (!relevance) continue;
    const score = relevance * 2 + Number(example.scope === "consultant");
    if (score > bestScore) { best = example; bestScore = score; }
  }
  return best && { id: best.id, dialogue: best.turns };
}
