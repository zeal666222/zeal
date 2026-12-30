import { validateChartNarration } from "../kundali/chart-narration";
import type { ChartProjection, TopicFocus } from "../kundali/private-interpretation";
import type { ConversationLanguage } from "./multilingual";

/**
 * Shared consultation context: the evidence each consultant category may hand the one persona model call. The persona,
 * memory and turn rules come from PersonaEngine; this layer only adds verified, category-specific facts and the
 * shared rules for interpreting them. Tarot cards, numerology calculations and domain knowledge keep their own
 * existing slots; an astrologer with an approved chart adds `verifiedChart`.
 */
export type ConsultationEvidence = "chart" | "cards" | "numbers" | "knowledge";
export const CATEGORY_EVIDENCE: Readonly<Record<string, ConsultationEvidence>> = {
  ASTROLOGER: "chart", TAROT: "cards", NUMEROLOGIST: "numbers",
  PALMIST: "knowledge", PSYCHOLOGIST: "knowledge", VASTU: "knowledge", HEALER: "knowledge",
};
export const consultationEvidence = (category: string): ConsultationEvidence => CATEGORY_EVIDENCE[category] ?? "knowledge";

export type ChartContext = { projection: ChartProjection; focus: TopicFocus[] };

const ordinal = (n: number) => n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");

/** Compact verified facts: placements and the question's houses with their lords. No ids, degrees, birth data,
 *  periods or prewritten readings. */
export function chartFactsBlock({ projection, focus }: ChartContext) {
  const placements = projection.facts.flatMap((fact) => fact.kind === "ascendant" ? [`Ascendant (lagna) ${fact.sign}`]
    : fact.kind === "planet" ? [`${fact.planet} in ${fact.sign}, ${ordinal(fact.house)} house`] : []);
  const questionHouses = focus.map(({ topic, house, sign, lord, lordHouse, occupants }) => [
    `${ordinal(house)} house (${topic}) in ${sign}`,
    lord ? `lord ${lord}` + (lordHouse ? ` in the ${ordinal(lordHouse)} house` : "") : "",
    occupants.length ? `occupied by ${occupants.join(", ")}` : "empty",
  ].filter(Boolean).join("; "));
  return {
    chart: projection.division === 9 ? "D9 (Navamsa)" : "D1 (birth chart)",
    system: "Vedic, sidereal Lahiri, whole-sign houses",
    placements,
    ...(questionHouses.length ? { questionHouses } : {}),
    limits: [
      "Traditional, symbolic interpretation: it shows tendencies, never a certain outcome.",
      "No timing data is supplied: no dates, ages, months, years or periods.",
      "Not medical, legal or investment advice.",
    ],
  };
}

/** Turn rules for a reply that interprets the seeker's verified chart (shared by every astrologer persona). */
export const CHART_CONSULTATION_RULES = [
  "VERIFIED CHART in the context data is this seeker's own calculated chart, supplied with their consent; it replaces any earlier statement that no personal chart is available.",
  "Answer the question asked first. Interpret only the facts that bear on it, in plain everyday words and your own voice; don't list the facts.",
  "Name only the placements, houses and lords listed; never add another. An outcome is a tendency the listed facts suggest, said with its uncertainty and tied to the fact behind it; never a promise, date, age or period.",
  "If the chart cannot answer part of the question (such as exact timing), say so kindly and give one practical step that fits their situation.",
].join(" ");

// Seeker-facing aliases, so "Shani dasven ghar mein" is checked as "Saturn ... 10th house".
const PLANET_ALIAS: [RegExp, string][] = Object.entries({
  Sun: "surya|सूर्य", Moon: "chandra|chandrama|चंद्र|चन्द्र|चंद्रमा", Mars: "mangal|मंगल", Mercury: "budh|बुध",
  Jupiter: "brihaspati|बृहस्पति|गुरु", Venus: "shukra|शुक्र", Saturn: "shani|शनि", Rahu: "राहु", Ketu: "केतु",
}).map(([name, alt]) => [new RegExp(`(?<![\\p{L}\\p{M}])(?:${alt})(?![\\p{L}\\p{M}])`, "giu"), name]);
const SIGN_ALIAS: [RegExp, string][] = Object.entries({
  Aries: "mesh|mesha|मेष", Taurus: "vrishabh|vrishabha|वृषभ", Gemini: "mithun|mithuna|मिथुन", Cancer: "kark|karka|कर्क",
  Leo: "simha|सिंह", Virgo: "kanya|कन्या", Libra: "tula|तुला", Scorpio: "vrishchik|vrishchika|वृश्चिक",
  Sagittarius: "dhanu|धनु", Capricorn: "makar|makara|मकर", Aquarius: "kumbh|kumbha|कुंभ|कुम्भ", Pisces: "meen|meena|मीन",
}).map(([name, alt]) => [new RegExp(`(?<![\\p{L}\\p{M}])(?:${alt})(?![\\p{L}\\p{M}])`, "giu"), name]);
const HOUSE_WORDS = ["pehl[ea]|pratham|पहले", "doosr[ea]|dusr[ea]|दूसरे", "teesr[ea]|तीसरे", "chauth[ea]|चौथे", "paanchv[ea]n?|पांचवें|पाँचवें",
  "chhath[ea]|छठे", "saatv[ea]n?|सातवें", "aathv[ea]n?|आठवें", "nauv[ea]n?|नौवें", "dasv[ea]n?|dasham|दसवें",
  "gyaarahv[ea]n?|ग्यारहवें", "baarahv[ea]n?|बारहवें"];
const HOUSE_NOUN = "(?:ghar|bhava?|भाव|घर)";

function normalized(sentence: string) {
  let text = sentence.replace(/[०-९]/gu, (d) => String(d.charCodeAt(0) - 0x966));
  for (const [re, name] of PLANET_ALIAS) text = text.replace(re, name);
  for (const [re, name] of SIGN_ALIAS) text = text.replace(re, name);
  HOUSE_WORDS.forEach((alt, index) => {
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{M}])(?:${alt})\\s*${HOUSE_NOUN}(?![\\p{L}\\p{M}])`, "giu"), `${ordinal(index + 1)} house`);
  });
  return text.replace(new RegExp(`\\b(\\d{1,2})\\s*(?:st|nd|rd|th|वें|वां|वाँ|va|ven|vaan)?\\s*${HOUSE_NOUN}(?![\\p{L}\\p{M}])`, "giu"), (_m, n: string) => `${ordinal(Number(n))} house`);
}

const FACT_WORD = /\b(?:Sun|Moon|Mars|Mercury|Jupiter|Venus|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces|Ascendant|lagna|lord|\d{1,2}(?:st|nd|rd|th) house)\b/iu;
// A prediction of an outcome for the seeker, in English, Roman Hindi or Hindi.
const OUTCOME = /\b(?:you(?: will|(?:'|’)ll) (?:\w+ly )?(?:get|find|have|be|marry|succeed|achieve|see|meet|earn|become)|will (?:bring|happen|come|improve|change|succeed|get better)|(?:is|are) going to|(?:looks|seems) (?:good|strong|favou?rable|promising|bright))\b|(?<![\p{L}\p{M}])(?:milegi|milega|milenge|mil jaye(?:gi|ga)|ho jaye(?:gi|ga)|aayegi|aayega|badlegi|badlega|sudhregi|sudhrega|banegi|banega|safalta milegi)(?![\p{L}\p{M}])|मिलेगी|मिलेगा|मिलेंगे|हो जाएगी|हो जाएगा|आएगी|आएगा|सुधरेगी|सुधरेगा|बदलेगा|बनेगी|बनेगा/iu;
const GUARANTEE = /\b(?:guarantee[ds]?|definitely|certainly|surely|for sure|100\s?%|no doubt|without doubt)\b|(?<![\p{L}\p{M}])(?:pakka|pakki|zaroor|zarur|nishchit)(?![\p{L}\p{M}])|पक्का|पक्की|ज़रूर|जरूर|निश्चित/iu;
const TIMING = /\b(?:next|this|coming) (?:year|month|week)|\bwithin (?:a|the next|\d)|\bby (?:the end|age|\d)|\b(?:soon|shortly)\b|\b\d{1,2}\s*(?:months?|years?)\b|\bage \d|(?<![\p{L}\p{M}])(?:agle|aane wale) (?:saal|mahine|hafte)(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])(?:is saal|jald hi)(?![\p{L}\p{M}])|अगले (?:साल|महीने|हफ़्ते|हफ्ते)|इस साल|जल्द ही|\d+\s*(?:महीने|साल)/iu;
const UNCERTAIN = /\b(?:may|might|could|can|suggests?|tends?|tendency|indicat\w*|possib\w*|likely|potential)\b|(?<![\p{L}\p{M}])(?:sambhav|ho sakta|ho sakti|ho sakte|sakta|sakti|sakte|shayad|sanket|ishara|rujhaan|jhukaav)(?![\p{L}\p{M}])|संभव|सम्भव|हो सकता|हो सकती|सकता|सकती|सकते|शायद|संकेत|झुकाव/iu;

/**
 * Sentence-level check of a chart reply. A sentence is dropped when it names a placement, sign, house or lord the
 * verified facts don't hold, promises or dates an outcome, or predicts an outcome without both uncertainty and a
 * listed fact (in that sentence or the one before it). Hedging alone never validates a prediction.
 */
export function pruneChartReply(text: string, context: ChartContext) {
  let removed = 0, outcomes = 0, kept = 0;
  let previousFact = false;
  const lines = text.split("\n").map((line) => {
    const sentences = line.split(/(?<=[.!?।])\s+/u).filter((sentence) => sentence.trim());
    const keep = sentences.filter((sentence) => {
      const plain = normalized(sentence);
      const fact = FACT_WORD.test(plain);
      const wrongFact = !validateChartNarration(plain, context.projection, context.focus);
      const outcome = OUTCOME.test(plain) || OUTCOME.test(sentence);
      // A promise or a when-claim about the seeker's outcome or chart; "zaroor try karein" or a dated step is advice.
      const promised = (GUARANTEE.test(sentence) || TIMING.test(sentence)) && (outcome || fact);
      const unsupported = outcome && !(UNCERTAIN.test(sentence) && (fact || previousFact));
      const drop = wrongFact || promised || unsupported;
      if (drop) { removed++; if (outcome || GUARANTEE.test(sentence) || TIMING.test(sentence)) outcomes++; previousFact = false; return false; }
      kept++;
      previousFact = fact;
      return true;
    });
    return sentences.length && !keep.length ? null : keep.join(" ");
  }).filter((line): line is string => line !== null);
  return { text: lines.join("\n").replace(/\n{3,}/gu, "\n\n").trim(), removed, outcomes, kept };
}

const OUTCOME_LIMIT: Record<ConversationLanguage, string> = {
  en: "Your chart shows tendencies, not a fixed outcome or date; the steps you take still matter most.",
  "roman-hi": "Chart rujhaan dikhata hai, pakka nateeja ya samay nahi; aap aage jo kadam uthate hain, wahi sabse zyada maayne rakhta hai.",
  hinglish: "Chart rujhaan dikhata hai, pakka nateeja ya samay nahi; aap aage jo kadam uthate hain, wahi sabse zyada maayne rakhta hai.",
  hi: "कुंडली झुकाव दिखाती है, पक्का नतीजा या समय नहीं; आप आगे जो कदम उठाते हैं, वही सबसे ज़्यादा मायने रखता है।",
  mixed: "कुंडली झुकाव दिखाती है, पक्का नतीजा या समय नहीं; आप आगे जो कदम उठाते हैं, वही सबसे ज़्यादा मायने रखता है।",
};

/** After an outcome or timing sentence was removed, the reply still says what the chart can and cannot tell,
 *  before any closing question. */
export function withOutcomeLimit(text: string, language: ConversationLanguage) {
  const limit = OUTCOME_LIMIT[language] ?? OUTCOME_LIMIT.en;
  const sentences = text.trimEnd().split(/(?<=[.!?।])\s+/u);
  return sentences.at(-1)?.trim().endsWith("?") && sentences.length > 1
    ? [...sentences.slice(0, -1), limit, sentences.at(-1)].join(" ")
    : text.trimEnd() + " " + limit;
}

// Second-person feminine verb forms after "aap/आप" become the neutral plural; the consultant's own speech
// ("main ... sakti hoon") is left to feminineSelfSpeech.
const NEUTRAL: Record<string, string> = { sakti: "sakte", rahi: "rahe", gayi: "gaye", karti: "karte", chahti: "chahte", leti: "lete",
  deti: "dete", hoti: "hote", सकती: "सकते", रही: "रहे", गई: "गए", करती: "करते", चाहती: "चाहते", लेती: "लेते", देती: "देते" };
export const neutralSeeker = (text: string) => text.replace(/((?:\baap\b|आप)[^.?!।]{0,60}?)(?<![\p{L}\p{M}])(sakti|rahi|gayi|karti|chahti|leti|deti|hoti|सकती|रही|गई|करती|चाहती|लेती|देती)(\s+(?:hain|ho|हैं|हो)(?![\p{L}\p{M}]))/giu,
  (_m, pre: string, verb: string, post: string) => pre + (NEUTRAL[verb.toLowerCase()] ?? verb) + post);
