// ═══════════════════════════════════════════════════════════════════════════════
// Zeal AI — language detection
// ─────────────────────────────────────────────────────────────────────────────
// Zeal's default reply language is Hinglish (warm Roman-script Hindi + English
// mix). When the seeker writes in a clear English or Devanagari-Hindi register,
// the model should mirror it. This module gives the chat pipeline a fast,
// deterministic signal so it can prepend an explicit per-turn directive instead
// of hoping the model infers it.
//
// Returns:
//   "hi"        — Devanagari present (Hindi / Marathi / Nepali script).
//   "en"        — Latin-only with no Hindi-phonetic markers.
//   "hinglish"  — Latin script with Hindi-phonetic markers (default).
// ═══════════════════════════════════════════════════════════════════════════════

export type SeekerLang = "hi" | "en" | "hinglish";

const DEVANAGARI = /[\u0900-\u097F]/;

/**
 * Common Roman-script Hindi phonetic markers. If ≥1 appears in a Latin-script
 * message, treat the user as writing Hinglish rather than English.
 *
 * Deliberately narrow — we'd rather mis-classify as English and let the model
 * mirror the user's actual mix than force Hinglish on a clear English message.
 */
const HINGLISH_MARKERS = new Set<string>([
  // pronouns / copulas
  "aap", "aapki", "aapka", "aapko", "aapne", "tum", "tumne", "tumhari", "tumhara",
  "tumhe", "mujhe", "mujhko", "mujhse", "hamen", "hamein", "hum", "woh", "unhe",
  "unki", "unka", "isko", "yeh", "yah", "kya", "kyu", "kyon", "kyun",
  "kyunki", "hai", "hain", "ho", "hua", "hue", "hoga", "hogi", "hota", "hoti",
  "tha", "thi", "raha", "rahi", "rahe",
  // question / quantity words
  "kab", "kabhi", "kabse", "kaise", "kaisa", "kaisi", "kitna", "kitni", "kitne",
  "kaun", "kaunsa", "kaunsi", "kahan", "kahaan", "yahan", "wahan", "kuch", "kuchh",
  "thoda", "thodi", "thode", "zyada", "kam", "bahut", "bohot", "badiya", "badhiya",
  // common verbs / directives
  "karo", "kariye", "kijiye", "karein", "karun", "kar", "karna", "karne", "kiya",
  "kijiye", "batao", "bataiye", "bataye", "batayein", "dekho", "dekhiye", "dekh",
  "sun", "suno", "sunen", "puchho", "pucho", "poocho", "maano", "samjho", "samjha",
  "milega", "milegi", "milenge", "milen", "hojaye", "hojayein", "hojao",
  // greetings / fillers
  "namaste", "namaskar", "pranam", "kripya", "dhanyavaad", "shukriya", "thik",
  "theek", "sahi", "galat", "bilkul", "ekdam", "shayad", "zaroor", "haan", "na",
  "nahi", "nahin", "mat", "haa", "nahin", "nahi",
]);

function latinTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function detectLanguage(text: string): SeekerLang {
  if (!text) return "hinglish";
  if (DEVANAGARI.test(text)) return "hi";
  const tokens = latinTokens(text);
  if (tokens.length === 0) return "hinglish";
  const hits = tokens.filter((t) => HINGLISH_MARKERS.has(t)).length;
  // A single Hindi-phonetic word in a long English sentence is not enough to
  // flip to Hinglish — we want a clear signal (≥1 hit AND ≥10% of the tokens).
  if (hits === 0) return "en";
  const ratio = hits / tokens.length;
  return ratio >= 0.08 ? "hinglish" : "en";
}

const DIRECTIVE: Record<SeekerLang, string> = {
  en: "The seeker wrote this turn in English — reply in English.",
  hi: "The seeker wrote this turn in Devanagari Hindi — reply in Hindi (Devanagari script).",
  hinglish:
    "The seeker wrote this turn in Hinglish — reply in warm Roman-script Hindi+English mix.",
};

export function languageDirective(lang: SeekerLang): string {
  return DIRECTIVE[lang];
}

/** Convenience: detect + produce the directive in one call. */
export function directiveFor(text: string): string {
  return DIRECTIVE[detectLanguage(text)];
}

const LANGUAGE_REQUEST = /(?:^|[.!?।:]\s*|\bplease\s+)(?:(?:please|can you|could you|would you)\s+)?(?:reply|answer|respond|write|speak|continue|explain|tell me|use)\s+(?:(?:only|just|to me|this|that|again|it|in)\s+){0,4}(english|hinglish|hindi)\b|^\s*(english|hinglish|hindi)\s+(?:only|please)\b|(?:^|\s)(अंग्रेज़ी|अंग्रेजी|हिंग्लिश|हिंदी|हिन्दी)\s+में\s+(?:जवाब|उत्तर|बताइए|समझाइए)|\b(english|hinglish|hindi)\s+(?:mein|me)\s+(?:reply|answer|batao|bataiye|samjhao|please)\b|^\s*i\s+(?:(?:would|will)\s+)?prefer\s+(english|hindi|hinglish)\b/giu;
export const BRIEF = /\b(?:keep (?:it|this) (?:short|brief)|briefly|one sentence|short answer|short mein|sankshipt)\b|संक्षेप में|छोटा जवाब/iu;
export const DETAILED = /\b(?:in detail|explain (?:in detail|fully)|more detail|step by step|detail mein)\b|विस्तार से|पूरी तरह समझा/iu;
export const NO_ENDEARMENTS = /\b(?:(?:no|avoid) (?:terms of )?endearments|don['’]t (?:use (?:terms of )?endearments|call me (?:dear|beta)))\b|मुझे (?:बेटा|प्रिय) मत कह/iu;

export function resolveChatPreferences(request: string, pastUserTurns: string[] = []) {
  let explicitLanguage: SeekerLang | undefined;
  let length: "brief" | "detailed" | undefined;
  let noEndearments = false;
  for (const turn of [...pastUserTurns, request]) {
    // Quoted text and code in a message do not set preferences.
    const text = turn.replace(/`[^`]*`|“[^”]*”|"[^"]*"/gu, "");
    const mentions = [...text.matchAll(LANGUAGE_REQUEST)];
    const last = mentions.at(-1);
    const language = last?.slice(1).find(Boolean)?.toLowerCase();
    if (language) explicitLanguage = language === "english" || language.startsWith("अंग्रेज")
      ? "en" : language === "hinglish" || language === "हिंग्लिश" ? "hinglish" : "hi";
    if (DETAILED.test(text)) length = "detailed";
    else if (BRIEF.test(text)) length = "brief";
    if (NO_ENDEARMENTS.test(text)) noEndearments = true;
  }
  return { language: explicitLanguage ?? detectLanguage(request), length, noEndearments };
}
