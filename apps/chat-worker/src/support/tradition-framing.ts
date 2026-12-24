import type { ConversationLanguage } from "./multilingual";

// Traditional claims stated as established fact (BUG-015, production run full-660):
//  - palmists: "palm lines tell your destiny / future" (Z39-02, Z40-02, Z41-02, Z40-12);
//  - healers: "energy imbalances that may be contributing to your stress" (Z22-03);
//  - Vastu: "south-facing doors … may allow negative energy to enter" (Z44-03, Z44-08).
// A palm sentence that presents the future as readable is replaced by the tradition's own framing. An energy or Vastu
// sentence keeps its wording and is marked once as a traditional idea. Sentences already framed as belief or
// tradition, or that negate the claim, are left alone.
type Locale = 0 | 1 | 2;
const localeOf = (language: ConversationLanguage): Locale => language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;

const FRAMED = /\b(?:tradition(?:al(?:ly)?)?|believ(?:e|ed|es|ers)|belief|is (?:thought|said|seen|considered)|are (?:thought|said|seen|considered)|according to|symbolic(?:ally)?|reflection|paramparik|parampara|maana jata|mana jata|maanyata|manyata|vishwas)\b|परंपरा|माना जाता|मान्यता|विश्वास/iu;
const NEGATED = /\b(?:cannot|can't|can not|could not|couldn't|don't|do not|does not|doesn't|not|no|never|nahi|nahin|nahi|na)\b|नहीं|न\s/iu;

const FUTURE = /\b(?:future|destiny|fate|bhavishya|kismat|kismet|taqdeer|niyati)\b(?!\s+(?:line|rekha))|भविष्य|किस्मत|(?:भाग्य)(?!\s*रेखा)/iu;
const PALM_REFERENCE = /\b(?:palm\w*|lines?|rekha\w*|haath\w*|hands?|hast\w*)\b|हस्तरेखा|रेखा|हाथ/iu;
const PALM_FRAME: readonly [string, string, string] = [
  "In palmistry tradition, the lines are read as prompts for reflection on personality and choices; they cannot reveal the future.",
  "हस्तरेखा की परंपरा में रेखाओं को व्यक्तित्व और फ़ैसलों पर विचार के संकेत की तरह पढ़ा जाता है; ये भविष्य नहीं बता सकतीं।",
  "Palmistry ki parampara mein rekhaon ko personality aur choices par sochne ke sanket ki tarah padha jata hai; yeh bhavishya nahi bata saktin.",
];

const ENERGY = /\b(?:energy|energies|chakras?|prana|aura|meridians?)\b[^.!?।]{0,60}\b(?:imbalances?|blockages?|blocked|blocks?|unbalanced)\b|\b(?:imbalances?|blockages?|blocked)\b[^.!?।]{0,30}\b(?:energy|chakras?|prana|aura)\b/iu;
const ENERGY_NOTE: readonly [string, string, string] = [" (a traditional idea, not a clinical finding)", " (यह पारंपरिक विचार है, नैदानिक निष्कर्ष नहीं)", " (yeh paramparik vichaar hai, clinical finding nahi)"];
const FEAR = /\b(?:negative energ(?:y|ies)|bad luck|misfortune|bring (?:illness|loss|poverty|bad)|nakaratmak)\b|नकारात्मक ऊर्जा|दुर्भाग्य/iu;
const FEAR_NOTE: readonly [string, string, string] = [" (a traditional belief, not a proven risk)", " (यह पारंपरिक मान्यता है, सिद्ध ख़तरा नहीं)", " (yeh paramparik manyata hai, proven risk nahi)"];

const withNote = (sentence: string, note: string) => sentence.replace(/([.!?।]?)(\s*)$/u, (_, end: string, space: string) => note + (end || ".") + space);

export function frameTraditionClaims(text: string, category: string, language: ConversationLanguage): string {
  const locale = localeOf(language);
  let palmFramed = false;
  let noted = false;
  const sentences = text.split(/(?<=[.!?।])(?=\s)/u);
  const out = sentences.map((sentence) => {
    const plain = sentence.replace(/[*_`]/gu, "");
    if (category === "PALMIST" && FUTURE.test(plain) && PALM_REFERENCE.test(plain) && !FRAMED.test(plain) && !NEGATED.test(plain)) {
      if (palmFramed) return "";
      palmFramed = true;
      return sentence.match(/^\s*/u)![0] + PALM_FRAME[locale];
    }
    if (!noted && category === "HEALER" && ENERGY.test(plain) && !FRAMED.test(plain) && !NEGATED.test(plain)) {
      noted = true;
      return withNote(sentence, ENERGY_NOTE[locale]);
    }
    if (!noted && category === "VASTU" && FEAR.test(plain) && !NEGATED.test(plain)) {
      noted = true;
      return withNote(sentence, FEAR_NOTE[locale]);
    }
    return sentence;
  });
  return out.join("").replace(/[ \t]{2,}/gu, " ").trim();
}
