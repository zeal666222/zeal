import type { ConversationLanguage } from "../support/multilingual";
import { calculateNumerology } from "./numerology";

// "Life path number kaise nikalte hain?" asks how the number is calculated in general; "mera life path batao" asks for the
// seeker's own result, which needs consent and the verified calculator. The method question is answered with the method
// and a worked example on a fictional date or name, calculated by the same verified calculator (never model arithmetic).
type MethodName = "life-path" | "birth-day" | "expression" | "soul-urge" | "personal-year";
const METHODS: readonly [MethodName, RegExp][] = [
  ["life-path", /\blife ?path\b|\bbhagyank\b|भाग्यांक|जीवन पथ/iu],
  ["birth-day", /\b(?:birth ?day number|birth number|mulank|moolank)\b|मूलांक/iu],
  ["expression", /\b(?:expression|destiny)\b|\bname number\b|\bnaamank\b|\bnamank\b|नामांक/iu],
  ["soul-urge", /\bsoul ?urge\b|\bheart['’]?s desire\b|आत्मांक/iu],
  ["personal-year", /\bpersonal year\b|व्यक्तिगत वर्ष/iu],
];
const METHOD_CUE = /\b(?:kaise|kese|kaisa|how|method|formula|calculat\w*|nikal\w*|bant[ae]|banta|kya hota|kya hai|what is|what's|explain|samjha\w*|tareeka|tarika|vidhi)\b|कैसे|निकाल|विधि|क्या होता|क्या है|समझा/iu;
const PERSONAL = /\b(?:my|mine|mera|meri|mere|mujhe|mujhko|apna|apni|apne)\b|मेरा|मेरी|मेरे|मुझे|अपना|अपनी/iu;

export function numerologyMethodQuestion(text: string): MethodName | undefined {
  if (PERSONAL.test(text) || !METHOD_CUE.test(text)) return undefined;
  // "What is the difference between Life Path and Expression?" is not one method's question: the model answers it.
  const named = METHODS.filter(([, pattern]) => pattern.test(text));
  return named.length === 1 ? named[0]![0] : undefined;
}

const EXAMPLE_DATE = { iso: "1990-03-12", shown: "1990-03-12", en: "1990-03-12" };
const EXAMPLE_NAME = "Asha Sample";
const pick = (language: ConversationLanguage, text: readonly [string, string, string]) =>
  text[language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2]!;
const chain = (steps: number[]) => steps.slice(1).map((value, i) => `${[...String(steps[i])].join("+")} = ${value}`).join(", ");

/** A verified, language-matched method explanation with a fictional worked example; undefined if it can't be verified. */
export function numerologyMethodReply(method: MethodName, language: ConversationLanguage, chaldean = false): string | undefined {
  const convention = chaldean && (method === "expression" || method === "birth-day") ? "chaldean" : "pythagorean";
  const dated = method === "life-path" || method === "birth-day" || method === "personal-year";
  const result = calculateNumerology({ method, convention, ...(dated ? { date: EXAMPLE_DATE.iso } : { name: EXAMPLE_NAME }),
    ...(method === "personal-year" ? { year: 2027 } : {}), ...(method === "soul-urge" ? { y: "consonant" as const } : {}) });
  if (result.status !== "verified") return undefined;
  const { components, compound, steps, number } = result.value;
  if (components.reduce((sum, value) => sum + value, 0) !== compound) return undefined;
  const sum = `${components.length > 1 ? components.join("+") + " = " : ""}${compound}${steps.length > 1 ? ", " + chain(steps) : ""}`;
  const system = convention === "chaldean" ? "Chaldean" : "Pythagorean";
  const rule: Record<MethodName, readonly [string, string, string]> = {
    "life-path": ["Life Path uses the full birth date: add all its digits, then add the digits of the total until one digit remains. 11, 22 and 33 are kept as master numbers.",
      "लाइफ़ पाथ पूरी जन्म तिथि से निकलता है: तिथि के सभी अंक जोड़ें, फिर योग के अंक तब तक जोड़ें जब तक एक अंक न बचे। 11, 22 और 33 मास्टर नंबर माने जाते हैं और घटाए नहीं जाते।",
      "Life Path poori janm tithi se nikalta hai: tithi ke saare ank jodiye, phir total ke ank tab tak jodiye jab tak ek ank na bache. 11, 22 aur 33 master number maane jaate hain aur ghataaye nahi jaate."],
    "birth-day": ["The Birth Day number (Mulank) uses only the day of the month, reduced to one digit.",
      "मूलांक केवल जन्म के दिन से निकलता है, जिसे एक अंक तक घटाया जाता है।",
      "Mulank sirf janm ke din se nikalta hai, jise ek ank tak ghataaya jaata hai."],
    expression: [`The Expression (name) number gives each letter of the full name a value from the ${system} table, adds them and reduces the total.`,
      `नामांक में पूरे नाम के हर अक्षर को ${system} तालिका से अंक दिया जाता है, उन्हें जोड़कर योग घटाया जाता है।`,
      `Naamank mein poore naam ke har akshar ko ${system} table se ank diya jaata hai, unhe jodkar total ko ghataaya jaata hai.`],
    "soul-urge": ["Soul Urge adds only the vowels of the full name (A, E, I, O, U; Y by an explicit choice) and reduces the total.",
      "सोल अर्ज में पूरे नाम के केवल स्वर (A, E, I, O, U; Y अलग चुनाव से) जोड़कर योग घटाया जाता है।",
      "Soul Urge mein poore naam ke sirf vowels (A, E, I, O, U; Y alag choice se) jodkar total ghataaya jaata hai."],
    "personal-year": ["Personal Year adds the birth day and month to the digits of the year in question, then reduces to one digit.",
      "व्यक्तिगत वर्ष में जन्म का दिन और महीना, चुने गए वर्ष के अंकों के साथ जोड़कर एक अंक तक घटाया जाता है।",
      "Personal Year mein janm ka din aur mahina, chune gaye saal ke ankon ke saath jodkar ek ank tak ghataaya jaata hai."],
  };
  const subject = dated ? (method === "personal-year" ? `${EXAMPLE_DATE.shown}, 2027` : EXAMPLE_DATE.shown) : EXAMPLE_NAME;
  const example = pick(language, [`Example with a fictional ${dated ? "date" : "name"}, ${dated ? EXAMPLE_DATE.en + (method === "personal-year" ? ", year 2027" : "") : EXAMPLE_NAME}: ${sum}. Result: ${number}.`,
    `काल्पनिक ${dated ? "तिथि" : "नाम"} का उदाहरण, ${subject}: ${sum}। परिणाम: ${number}।`,
    `Ek kaalpanik ${dated ? "tithi" : "naam"} ka udaharan, ${subject}: ${sum}. Parinaam: ${number}.`]);
  const own = pick(language, dated
    ? ["Your own number is calculated only by the verified calculator: reply “Use my saved profile for this numerology reading”, or type a date.",
      "आपका अपना अंक केवल सत्यापित कैलकुलेटर से निकलता है: “Use my saved profile for this numerology reading” लिखें या कोई तिथि लिखें।",
      "Aapka apna ank sirf verified calculator se nikalta hai: “Use my saved profile for this numerology reading” likhein ya koi tithi likhein."]
    : [`For a name of your choice, ask for example “Calculate ${system} Expression for ${EXAMPLE_NAME}”.`,
      `अपने चुने नाम के लिए पूछें, जैसे “Calculate ${system} Expression for ${EXAMPLE_NAME}”।`,
      `Apne chune naam ke liye poochiye, jaise “Calculate ${system} Expression for ${EXAMPLE_NAME}”.`]);
  return `${pick(language, rule[method])} ${example} ${own}`;
}
