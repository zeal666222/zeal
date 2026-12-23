import { calculateNumerology, SOUL_URGE_METHOD } from "./numerology";
import type { MissingResult } from "./result";
import type { ConversationLanguage } from "../support/multilingual";
import { EXISTING_TAROT_TERMS, PERSONAL_ASTRO_TERMS, PERSONAL_NUMBER_TERMS } from "../support/domain-terms";

const PRACTICE = /^\/practice-numerology(?:\s+([\s\S]*))?$/iu;
const PRACTICE_FOLLOW = /^(?:why\??|(?:can you )?explain (?:that|the) (?:practice )?(?:result|calculation)|what does that number mean|इस (?:अंक|संख्या) का क्या मतलब|iska (?:kya matlab|result))/iu;
// A personal chart request names the seeker's own chart or placements, or asks for their own forecast.
// Educational questions and hypothetical examples do not.
const ASTRO_REQUEST = /\b(?:my|mine)\b.{0,40}\b(?:chart|placements?|houses?|dasha|lagna|sublord|ascendant|rising|sun|moon|signs?|planets?|nakshatra|transits?|future|forecast)\b|\b(?:personal (?:forecast|reading|prediction|chart)|(?:when )?will i)\b|मेरी (?:कुंडली|दशा|लग्न)|meri (?:kundal[oi]i?|dasha|lagna)/iu;
const NUMBER_REQUEST = /\b(?:calculate|find|tell me|what is)\b.{0,40}\b(?:my|personal)\b.{0,35}\b(?:life path|birth day|expression|destiny|personal year|soul urge|number)\b|मेरा (?:भाग्यांक|मूलांक|नामांक)|mera (?:mulank|bhagyank|naamank)/iu;
// Systems the app does not calculate (lots, manzils, midpoints, composites, progressions, returns, Kabbalistic numbers,
// Uranian points) are listed too: a stated personal value for any of them can only be invented.
const PERSONAL_CLAIM = /\b(?:your|aapka|aapki|aapke)\b.{0,36}\b(?:sun|moon|mercury|venus|mars|jupiter|saturn|rahu|ketu|ascendant|lagna|dasha|sublord|life path|birth day|destiny|expression|personal year|soul urge|nakshatra|pada|manzil|lunar mansion|part of (?:fortune|spirit)|lots? of (?:fortune|spirit|eros|necessity|courage|victory|nemesis|marriage)|arabic parts?|midpoints?|composite (?:chart|sun|moon|ascendant|venus|mars)|progressed|(?:solar|lunar) return|(?:\d{1,2}(?:st|nd|rd|th)\s+)?cusp(?:al)? sub-?lord|\d{1,2}(?:st|nd|rd|th) (?:house )?cusp|kabbalistic|chaldean|name number|sefirah|cupido|hades|zeus|kronos|apollon|admetos|vulkanus|poseidon)\b.{0,32}(?:\b(?:is|are|starts|ends|falls|lies|sits|hai|mein)\b|\d)|आपक[ाीे].{0,25}(?:लग्न|दशा|मूलांक|भाग्यांक|चंद्र).{0,18}(?:है|में|\p{N})/iu;

export const isPracticeCalculation = (text: string) => PRACTICE.test(text.trim());
// Model-written numerology arithmetic (BUG-003): letter values ("A=1, S=1, H=8"), totals that are reduced
// ("total 58", "55 → 10 → 1", "reduces to 7"), or a digit sum ("1+9+9+5"). Numbers are calculated by the local
// calculator only, so a reply that works one out itself is not shown.
const LETTER_VALUES = /(?:\b[A-Z]\s*(?:=|:|→)\s*\d\b[^\n]{0,16}?){3,}/u;
const REDUCTION = /\b\d{2,}\s*(?:→|->|=>|⇒)\s*\d+\b|\breduc(?:es|ed|ing)?\s+(?:it\s+)?to\s+\d+\b|\b\d\s*\+\s*\d\s*\+\s*\d/iu;
const TOTAL = /\b(?:total(?:s|led)?|sum(?:s)?|adds?\s+up\s+to|comes?\s+to|which\s+gives)\b[^.\n]{0,24}?\b\d{2,3}\b/iu;
const NUMEROLOGY_TERM = /\b(?:life\s+path|expression|destiny|soul\s+urge|personal\s+year|name\s+number|birth\s*day\s+number|numerolog\w*|pythagorean|chaldean|letters?|vowels?)\b/iu;
export const writesNumerologyArithmetic = (text: string) => LETTER_VALUES.test(text) || REDUCTION.test(text)
  || TOTAL.test(text) && NUMEROLOGY_TERM.test(text);

const PYTHAGOREAN_VALUES: Record<string, number> = Object.fromEntries([..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((letter, index) => [letter, index % 9 + 1]));
const CHALDEAN_VALUES: Record<string, number> = Object.fromEntries(["AIJQY", "BKR", "CGLS", "DMT", "EHNX", "UVW", "OZ", "FP"]
  .flatMap((letters, index) => [...letters].map((letter) => [letter, index + 1])));
const digitSum = (n: number) => [...String(n)].reduce((sum, digit) => sum + Number(digit), 0);
const reductionOf = (n: number) => { const steps = [n]; while (steps.at(-1)! > 9) steps.push(digitSum(steps.at(-1)!)); return steps; };
/** Every sum, reduction step and letter value the text states is arithmetically right under one of the two tables. */
function arithmeticHolds(raw: string) {
  const text = raw.normalize("NFKC").replace(/[०-९]/gu, (digit) => String(digit.charCodeAt(0) - 0x0966));
  for (const [, terms, total] of text.matchAll(/(\d+(?:\s*\+\s*\d+)+)\s*=\s*(\d+)/gu)) {
    if (terms!.split("+").reduce((sum, term) => sum + Number(term), 0) !== Number(total)) return false;
  }
  for (const [chain] of text.matchAll(/\d+(?:\s*(?:→|->|=>|⇒)\s*\d+)+/gu)) {
    const steps = chain.split(/→|->|=>|⇒/u).map(Number);
    if (steps.some((step, index) => index > 0 && step !== digitSum(steps[index - 1]!))) return false;
  }
  for (const [, from, to] of text.matchAll(/\b(\d{2,})\b[^.\n]{0,30}?\breduc\w*\s+(?:it\s+)?to\s+(\d+)/giu)) {
    if (!reductionOf(Number(from)).includes(Number(to))) return false;
  }
  for (const [, letter, value] of text.matchAll(/\b([A-Z])\s*=\s*(\d)\b/gu)) {
    if (PYTHAGOREAN_VALUES[letter!] !== Number(value) && CHALDEAN_VALUES[letter!] !== Number(value)) return false;
  }
  return true;
}
const PERSONAL_NUMBER = /\b(?:my|mine|meri|mera|mere|mujhe)\b|मेरी|मेरा|मेरे|मुझे/iu;
/**
 * A numerologist's model reply that states arithmetic the calculator did not produce (BUG-003). When the seeker asked
 * about their own numbers or typed a name or date, any arithmetic in the reply is the model's own calculation of a
 * personal value, which only the calculator gives. Otherwise (a hypothetical teaching example) the arithmetic is
 * checked step by step, and only a wrong step stops the reply.
 */
export const unverifiedNumerologyArithmetic = (candidate: string, seekerText: string, personalInput: boolean) =>
  writesNumerologyArithmetic(candidate) && (personalInput || PERSONAL_NUMBER.test(seekerText) || !arithmeticHolds(candidate));
export const isPersonalChartRequest = (result: ReturnType<typeof modelCalculationEvidence>) =>
  result?.status === "unsupported" && result.reason === "personal-chart-evidence-is-private";
const HOUSE_CLAIM = /\byour\s+(?:\d{1,2}(?:st|nd|rd|th)\s+house|chart)\s+(?:contains|shows|places|confirms|has)\b/iu;
const DRAW_CLAIM = /\b(?:i (?:just |have |have just )?(?:drew|drawn|pulled)|the cards i (?:drew|pulled))\b|मैंने.{0,24}कार्ड (?:निकाला|खींचा)/iu;
// "Aapki kundali mein Guru 10th house mein hai": the seeker's chart, a planet (English, Roman Hindi or Devanagari) and a
// house or sign in one sentence. Requiring all three keeps "guru" as a mentor and general tradition talk out of it.
const CHART_PLACEMENT_CLAIM = /\b(?:your|aapk[aie]|tumhar[aie])\b[^.!?।\n]{0,40}\b(?:kundali|kundli|chart|janam ?patri|horoscope)\b[^.!?।\n]{0,40}\b(?:sun|moon|mars|mercury|jupiter|venus|saturn|rahu|ketu|surya|chandra(?:ma)?|mangal|budh|guru|brihaspati|shukra|shani)\b[^.!?।\n]{0,30}(?:\b(?:house|bhav|bhaav|ghar|rashi|aries|taurus|gemini|cancer|leo|virgo|libra|scorpio|sagittarius|capricorn|aquarius|pisces)\b|\d)|(?:आपकी|आपका|तुम्हारी)\s*(?:कुंडली|कुण्डली|चार्ट)[^.!?।\n]{0,40}(?:सूर्य|चंद्र|चन्द्र|मंगल|बुध|गुरु|बृहस्पति|शुक्र|शनि|राहु|केतु)[^.!?।\n]{0,30}(?:भाव|घर|राशि|\p{Nd})/iu;
export const isUnverifiedPersonalClaim = (text: string) => PERSONAL_CLAIM.test(text) || HOUSE_CLAIM.test(text) || CHART_PLACEMENT_CLAIM.test(text);
// The provider never receives the seeker's chart, so any placement it states about the seeker is invented, whatever
// was asked ("Meri details batao" produced "aapka lagna Taurus hai"). Only an explicit hypothetical stays allowed.
const HYPOTHETICAL = /\b(?:if|suppose|say|for example|e\.g\.|agar|maan\s+lijiye|jaise\s+ki)\b[^.!?\n]{0,24}\b(?:your|aapka|aapki|aapke)\b|(?:अगर|यदि|मान लीजिए)[^.!?।\n]{0,24}आपक[ाीे]/iu;
// A sentence that only says how a value is found or what a term means ("your Life Path is calculated from the birth
// date", "your Ascendant is the sign rising at birth") states no value about the seeker (BUG-005). It is still a claim
// when it names one: a number, a sign or a house.
const METHOD_OR_DEFINITION = /\b(?:is|are)\s+(?:(?:usually|always|simply|traditionally)\s+)?(?:calculated|derived|computed|worked out|found|based on|taken from|reduced|added up|read (?:as|from)|(?:the|a|an)\s+(?:sign|point|degree|number|sum|total|planet|period|zodiac))\b|\bcomes? from\b|\b(?:nikala|nikalta|nikalti) (?:jata|jati|hai)\b/iu;
const STATED_VALUE = /\p{Nd}|\b(?:aries|taurus|gemini|cancer|leo|virgo|libra|scorpio|sagittarius|capricorn|aquarius|pisces|mesh|vrishabh|mithun|kark|simha|kanya|tula|vrischik|dhanu|makar|kumbh|meen)\b/iu;
const describesMethod = (sentence: string) => METHOD_OR_DEFINITION.test(sentence) && !STATED_VALUE.test(sentence);
/** A placement stated as fact about the seeker, outside any explicitly hypothetical sentence. */
export const assertsPersonalPlacement = (text: string) =>
  isUnverifiedPersonalClaim(text.split(/(?<=[.!?।\n])/u).filter((sentence) => !HYPOTHETICAL.test(sentence) && !describesMethod(sentence)).join(""));
export const claimsNewDraw = (text: string) => DRAW_CLAIM.test(text);

export function practiceCalculation(text: string, multilingual = true) {
  const input = multilingual ? text.replace(/[०-९]/gu, (digit) => String(digit.charCodeAt(0) - 0x0966)) : text;
  const match = PRACTICE.exec(input.trim());
  return match ? calculateNumerology({ method: "practice", convention: "pythagorean", digits: match[1] }) : undefined;
}

export function modelCalculationEvidence(text: string, priorText: string | undefined, category: string, hasTarot: boolean, multilingual = true) {
  if (category === "NUMEROLOGIST") {
    if (priorText && (PRACTICE_FOLLOW.test(text) || (multilingual && /^(?:yeh (?:ank|jod)|is ank ka|यह जोड़|इस जोड़)/iu.test(text)))) return practiceCalculation(priorText, multilingual);
    if (multilingual && /\bsoul[ -]+urge\b|सोल अर्ज/iu.test(text)) return {
      status: "unsupported", reason: "name-derived-result-is-local-only",
      localTool: { ...SOUL_URGE_METHOD, command: SOUL_URGE_COMMAND, input: "fictional Latin-letter name only",
        y: "explicit vowel or consonant choice when Y occurs", reduction: "retain 11, 22, 33" },
    } as const;
    if (NUMBER_REQUEST.test(text) || (multilingual && PERSONAL_NUMBER_TERMS.test(text))) return { status: "unsupported", reason: "personal-numerology-inputs-stay-local" } satisfies MissingResult;
  }
  if (category === "ASTROLOGER" && (ASTRO_REQUEST.test(text) || (multilingual && PERSONAL_ASTRO_TERMS.test(text)))) return {
    status: "unsupported", reason: "personal-chart-evidence-is-private",
  } satisfies MissingResult;
  if (category === "TAROT" && !hasTarot && (/\b(?:last|previous|second|first) card\b|पिछला कार्ड|दूसरा कार्ड/iu.test(text) || (multilingual && EXISTING_TAROT_TERMS.test(text)))) return {
    status: "missing", reason: "no-eligible-spread-in-room",
  } satisfies MissingResult;
  return undefined;
}

export function practiceReply(result: NonNullable<ReturnType<typeof practiceCalculation>>, language: ConversationLanguage) {
  if (result.status !== "verified") {
    if (language === "hi" || language === "mixed") return "अभ्यास के लिए /practice-numerology के बाद एक से छह अलग-अलग अंक लिखें। निजी जानकारी की ज़रूरत नहीं है।";
    if (language === "roman-hi") return "Abhyaas ke liye /practice-numerology ke baad ek se chhe alag ank likhein. Niji vivaran dene ki zaroorat nahi hai.";
    if (language === "hinglish") return "Practice ke liye /practice-numerology ke baad ek se chhe alag digits likhein. Personal details ki zaroorat nahi hai.";
    return "For a practice calculation, enter /practice-numerology followed by one to six separate digits. Leave out personal details.";
  }
  const { components, steps, number } = result.value;
  const calculation = components.join(" + ") + " = " + steps.join(" → ");
  if (language === "hi" || language === "mixed") return `पाइथागोरस अभ्यास: ${calculation}। परिणाम ${number} है। इस नियम में 11, 22 और 33 नहीं घटाए जाते।`;
  if (language === "roman-hi") return `Paithagoras ki vidhi ka abhyaas: ${calculation}. Uttar ${number} hai. Is niyam mein 11, 22 aur 33 ko aur nahi ghatate.`;
  if (language === "hinglish") return `Pythagorean practice: ${calculation}. Result ${number} hai. Is rule mein 11, 22 aur 33 reduce nahi hote.`;
  return `Pythagorean practice: ${calculation}. The result is ${number}. This rule keeps 11, 22 and 33 when reached.`;
}

export function contradictsPractice(result: NonNullable<ReturnType<typeof practiceCalculation>>, candidate: string) {
  if (result.status !== "verified") return false;
  // Enforce candidate arithmetic expressed with Latin or Devanagari digits.
  // Human review remains necessary for symbolic, implicit or spelled-out claims.
  const text = candidate.normalize("NFKC").replace(/[०-९]/gu, (char) => String(char.charCodeAt(0) - 0x0966));
  const valid = new Set([...result.value.components, ...result.value.steps, 11, 22, 33]);
  return [...text.matchAll(/\b\d+(?:\.\d+)?\b/gu)].some(([number]) => !valid.has(Number(number)))
    || [...text.matchAll(/(?:\b(?:result|answer|total)\s*(?:is|=|:)\s*|(?:=|→)\s*)(\d+)\b/giu)]
      .some((match, index, all) => {
        if (index === all.length - 1) return Number(match[1]) !== result.value.number;
        return !result.value.steps.includes(Number(match[1]));
      });
}

export const SOUL_URGE_COMMAND = "/practice-soul-urge";
const SOUL_URGE = /^\/practice-soul-urge(?:\s+([\s\S]*))?$/iu;
export const isSoulUrgePractice = (text: string) => SOUL_URGE.test(text.trim());

export function soulUrgePractice(text: string) {
  const match = SOUL_URGE.exec(text.trim());
  if (!match) return;
  const argument = match[1] ?? "";
  const option = /^--y=(vowel|consonant)(?:\s+|$)/iu.exec(argument);
  const value = option?.[1]?.toLowerCase();
  return calculateNumerology({ method: SOUL_URGE_METHOD.method, convention: SOUL_URGE_METHOD.convention,
    y: value === "vowel" || value === "consonant" ? value : undefined,
    name: option ? argument.slice(option[0].length) : argument });
}

// Exclude rendered results even when concurrent turns interleave transcript rows.
export const isSoulUrgeReply = (text: string) =>
  /^(?:Pythagorean Soul Urge \(AEIOUY?\):|पाइथागोरस सोल अर्ज \(AEIOUY?\):|(?:No result\.|Ganana nahi ho saki\.|गणना नहीं हो सकी।).{0,140}\/practice-soul-urge)/u.test(text);

export function soulUrgeReply(result: NonNullable<ReturnType<typeof soulUrgePractice>>, language: ConversationLanguage) {
  const hi = language === "hi" || language === "mixed";
  const roman = language === "roman-hi" || language === "hinglish";
  const rule = result.status === "verified" ? result.value.vowelRule : undefined;
  if (result.status !== "verified") {
    const command = "/practice-soul-urge [--y=vowel|--y=consonant]";
    if (hi) return `गणना नहीं हो सकी। काल्पनिक नाम को लैटिन अक्षरों में ${command} के बाद लिखें। Y हो तो उसका नियम स्पष्ट चुनें। सुधार के लिए नया पूरा उदाहरण दें।`;
    if (roman) return `Ganana nahi ho saki. Kalpanik naam Latin aksharon mein ${command} ke baad likhein. Y ho to uska niyam chunein. Sudhaar ke liye poora naya udaharan dein.`;
    return `No result. Use a fictional name in Latin letters after ${command}. Choose a Y rule when the name contains Y. For corrections, submit the full corrected example again.`;
  }
  const { components, steps, number } = result.value;
  const arithmetic = components.join(" + ") + " = " + steps.join(" → ");
  if (hi) return `पाइथागोरस सोल अर्ज (${rule}): ${arithmetic}। परिणाम ${number} है। इस नियम में 11, 22 और 33 नहीं घटते। यह अंकज्योतिष की परंपरा है, वैज्ञानिक आकलन नहीं।`;
  if (roman) return `Pythagorean Soul Urge (${rule}): ${arithmetic}. Uttar ${number} hai. 11, 22 aur 33 ko aur nahi ghatate. Yeh paramparik ganana hai, vaigyanik aakalan nahi.`;
  return `Pythagorean Soul Urge (${rule}): ${arithmetic}. Result: ${number}. This rule retains 11, 22 and 33. This is traditional numerology, not a scientific assessment.`;
}
