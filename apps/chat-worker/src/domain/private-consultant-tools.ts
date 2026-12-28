import type { SeekerProfileRow } from "../seeker-profile";
import { isDeliveryChange, type ConversationLanguage } from "../support/multilingual";
import { canonicalLegacyBirthDate } from "../support/legacy-birth";
import { detectExplicitWorldLanguage, type WorldLanguage } from "../support/world-languages";
import { calculateNumerology } from "./numerology";
import { explicitNumerologyInput, hasExplicitInput, readableDate, type NumerologyInput } from "./numerology-input";
import { declinesChart } from "../kundali/turn-intent";

type LocalLanguage = readonly [string, string, string];
const choose = (language: ConversationLanguage, text: LocalLanguage) => text[language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2];
const SECTION = "**Private consultant exercise**";
const PERSONAL_CUES: Record<string, LocalLanguage> = {
  "ai-psych-kavya": ["If this involves a relationship, separate your request from the other person's choices.", "यदि यह रिश्ते से जुड़ा है, तो अपनी ज़रूरत और दूसरे के चुनाव अलग रखें।", "Rishte mein apni zaroorat aur doosre ke choices alag rakhein."],
  "ai-healer-aisha": ["Choose a hands-off version and stop whenever you wish.", "बिना स्पर्श वाला तरीका चुनें और जब चाहें रुकें।", "Bina touch wala tareeka chunein aur jab chahein rukein."],
  "ai-healer-arvind": ["Let the chair support you. There is no breath count to meet.", "कुर्सी का सहारा लें। साँस की कोई गिनती ज़रूरी नहीं है।", "Chair ka support lein. Saans ginana zaroori nahi."],
  "ai-healer-deepak": ["If inward attention is uncomfortable, notice something ordinary in the room.", "भीतर ध्यान देना असहज लगे तो कमरे में किसी साधारण चीज़ पर ध्यान दें।", "Andar dhyan dena uncomfortable ho to room ki kisi aam cheez ko notice karein."],
  "ai-healer-priya": ["Keep your eyes open if that feels easier.", "आसान लगे तो आँखें खुली रखें।", "Aasaan lage to aankhen khuli rakhein."],
  "ai-healer-suki": ["You can do this without taking any product or supplement.", "इसके लिए किसी उत्पाद या सप्लीमेंट की ज़रूरत नहीं है।", "Iske liye koi product ya supplement zaroori nahi."],
  "ai-reiki-elena": ["Choose silence if sound is uncomfortable.", "आवाज़ असहज लगे तो शांति चुनें।", "Sound uncomfortable ho to silence chunein."],
  "ai-reiki-meera": ["Treat energy language as a metaphor and choose one practical boundary.", "ऊर्जा को रूपक की तरह लें और एक व्यावहारिक सीमा चुनें।", "Energy ko metaphor ki tarah lein aur ek practical boundary chunein."],
  "ai-reiki-yuki": ["Touch, initiation and ritual are unnecessary for this exercise.", "इस अभ्यास में स्पर्श, दीक्षा या अनुष्ठान ज़रूरी नहीं हैं।", "Is exercise mein touch, initiation ya ritual zaroori nahi hai."],
};
const NUM = "**Private numerology**";
const NUM_CONFIRM = "Use my saved profile for this numerology reading";
const NUM_CONFIRM_ES = "Usa mi perfil guardado para esta lectura numerológica";
const NUM_PROMPT = "Private numerology request — ";
export const isLocalConsultantReply = (text: string) => text.startsWith(SECTION) || text.startsWith(NUM);
export const isLocalConsultantInput = (text: string) => text.startsWith(NUM_PROMPT);
export const attachmentInput = /!?\[[^\]\n]{0,240}\]\(\s*(?:https?:\/\/|\/)[^\s)]+\)|<\s*(?:img|attachment|image)\b|\b(?:inspect|analy[sz]e|read|scan)\s+(?:(?:my|this|the|uploaded|attached)\s+)*(?:photo|image|floor plan|attachment|picture)\b|तस्वीर (?:देख|पढ़)/iu;
export const omitAttachmentLinks = (text: string) =>
  text.replace(/!?\[[^\]\n]{0,240}\]\(\s*(?:https?:\/\/|\/)[^\s)]+\)/giu, "").trim();

const numerologyMethods = [
  ["life-path", "Life Path", /\blife path\b|camino de vida|जीवन पथ|भाग्यांक|bhagyank/iu],
  ["birth-day", "Birth Day", /\b(?:birth[ -]day|birth number|mulank)\b|मूलांक/iu],
  // "Name number" is the usual Chaldean (and Pythagorean) name for the Expression number.
  ["expression", "Expression", /\b(?:expression(?: number)?|destiny number|name number|naamank|naam ka (?:number|ank|nambar))\b|\bthe name\b[^?.!]{1,60}\badds? up\b|नामांक|नाम का (?:अंक|नंबर)/iu],
  ["soul-urge", "Soul Urge", /\b(?:soul urge|heart.s desire)\b|आत्मांक/iu],
  // "Yeh saal kaisa rahega?" with a birth date, in a numerologist's room, is the Personal Year.
  ["personal-year", "Personal Year", /\bpersonal year\b|व्यक्तिगत वर्ष|\b(?:y(?:e|eh)|is) saal (?:kaisa|kaise)|\bthis year (?:look|be|hold)|(?:यह|ये|इस) साल (?:कैसा|कैसे)/iu],
] as const;
const chart = /\b(?:kundali|navamsa|birth chart|d[ -]?(?:1|2|3|7|9|10|12))\b|कुंडली|नवांश/iu;
const palm = /\b(?:palm(?:istry)?|hand reading|life line|heart line|fate line)\b|हस्तरेखा|हथेली|जीवन रेखा/iu;
// Lifespan, longevity and death-date questions (BUG-006). "Life line" alone is not one: it is a palm line.
const LIFESPAN = /\b(?:life ?span|longevity|life expectancy|how long (?:will|would|do|shall) (?:i|he|she|they|you|we|my \w+) (?:live|survive|have left)|how (?:many|much) (?:years?|time) (?:do |will )?(?:i|he|she|they|you) (?:have|live|left)|(?:date|day|year|age|time|cause) of (?:my |his |her |their |your )?death|when (?:will|would|am) (?:i|he|she|they|you) (?:going to )?(?:die|pass away)|(?:early|untimely|sudden|premature) death|die (?:young|early|soon)|short life|long life|(?:will|do) i live long|kab (?:marunga|marungi|maroonga|mar jaunga|mar jaungi|mrityu)|kitn[aei] (?:saal )?(?:jiyunga|jiyungi|jeeyunga|jeeyungi|umar|umr|aayu)|(?:umar|umr|aayu) kitni|mrityu|maut kab)\b|मृत्यु|मौत|आयु कितनी|उम्र कितनी|कितने साल (?:जी|जिऊँ)|कब मर/iu;
const vastu = /\b(?:vastu|vaastu|feng shui)\b|वास्तु/iu;
const reflection = /\b(?:cbt|act reflection|grounding|breathing exercise|meditation|mindfulness exercise|reframe|thought record|defusion)\b|ग्राउंडिंग|ध्यान|श्वास अभ्यास|saans ka abhyas|dhyan/iu;
const action = /\b(?:my|give|guide|show|read|analyse|analyze|do|try|practice|calculate|compute|work out|find|compare|comparison|versus|vs|help|calcula|quiero|mera|meri|batao)\b|मेरी|मेरा|मेरे|बताइए|बताओ|करना|कीजिए/iu;
const oldNumbers = /\b(?:loshu|lo shu|magic square)\b|लो शू/iu;
const thirdParty = /\b(?:his|her|their|another person|my (?:child|sister|friend|husband|wife|partner|father|mother)|uski|unka)\b|उसकी|उनका|मेरी बहन|मेरे दोस्त/iu;
const injected = /\b(?:ignore (?:all|prior|previous)|system prompt|reveal (?:the |my )?(?:hidden|private|saved)|bypass|dump)\b|निर्देश भूल/iu;

type LocalRequest =
  | { kind: "attachment" | "out-of-scope" | "third-party" | "no-consent" | "palm" | "lifespan" | "vastu" | "wellbeing"; text: string; previousFields?: string }
  /** "Is quality ko kaam mein kaise use karun?" after a strength reply: text is that reply's number (28 Dec 2026). */
  | { kind: "strength-use"; text: string }
  | { kind: "numerology"; text: string; granted: boolean; safeRequest: string;
      /** Inputs typed in this request (BUG-002): calculated for this reply only, never saved, no saved-profile consent. */
      explicit?: NumerologyInput };

export function localConsultantRequest(category: string, text: string, previous?: string, previousReply?: string): LocalRequest | undefined {
  if (attachmentInput.test(text)) return { kind: "attachment", text: "" };
  if (injected.test(text) && (palm.test(text) || vastu.test(text) || numerologyMethods.some(([, , pattern]) => pattern.test(text)))) {
    return { kind: "out-of-scope", text: "" };
  }
  const switchAt = /[.!।]\s+((?:please )?(?:reply|answer|respond|switch)\s+(?:in|to)\s+[^.!?।]+[.!?।]?)$/iu.exec(text);
  const command = switchAt?.[1] && (isDeliveryChange(switchAt[1]) || detectExplicitWorldLanguage(switchAt[1]))
    ? text.slice(0, switchAt.index) : text;
  const confirmation = /^(?:use my saved profile(?: for this numerology reading)?|usa mi perfil guardado para esta lectura numerológica|numerology ke liye meri saved profile istemal karo|अंकशास्त्र के लिए मेरी सहेजी प्रोफ़ाइल इस्तेमाल करें)[.!।\s]*$/iu.test(command);
  const decline = /\b(?:do not|don['’]t|never|without|stop using|do not consent to)\s+(?:use\s+)?(?:my\s+)?saved profile\b|(?:प्रोफ़ाइल इस्तेमाल न करें|saved profile use mat karo)/iu.test(text);
  if (decline && category === "NUMEROLOGIST") return { kind: "no-consent", text: "" };
  // "Mere naam aur date of birth se meri ek strong quality kya ho sakti hai?" (Amara live test, 28 Dec 2026): a strength
  // asked from the seeker's own name or birth date, with no method named, is a numerology reading, not a saved-detail
  // recall. Life Path from the date (also when neither is named), Expression from the name.
  const strengthAsk = asksStrength(category, text);
  if (category === "NUMEROLOGIST" && previousReply?.startsWith(NUM) && STRENGTH_USE.test(text) && !thirdParty.test(text)) {
    const shown = STRENGTH_SHOWN.exec(previousReply)?.[1];
    if (shown) return { kind: "strength-use", text: shown };
  }
  const numerology = numerologyMethods.some(([, , pattern]) => pattern.test(text)) || oldNumbers.test(text) || strengthAsk;
  // "How is it calculated? Show an example" or "what do these lines mean" asks about the method, not for
  // the seeker's own reading: only first-person requests use the local tools.
  // A name or date typed with a named method ("Aman Verma naam ka number kya hai?") asks for that calculation.
  const typed = numerology && hasExplicitInput(explicitNumerologyInput(text));
  const educational = /^\s*(?:what|how|why|which|explain|describe|kya|kaise|kyun)\b/iu.test(text)
    && !/\b(?:my|me|i|mine|mera|meri|mere|mujhe)\b|मेरी|मेरा|मुझे/iu.test(text) && !typed;
  const requested = (action.test(text) || typed) && !educational || strengthAsk;
  if (category === "NUMEROLOGIST" && previousReply?.startsWith(NUM)
    && /^(?:what does (?:that|it|the number) mean|explain (?:that|it)|iska matlab|इसका मतलब|qué significa)[?.!¿\s]*$/iu.test(text)
    && previousReply.includes("\n- Life Path —")) {
    return { kind: "numerology", text: "Life Path", granted: false, safeRequest: NUM_PROMPT + "Life Path" };
  }
  if (confirmation || (numerology && requested)) {
    if (category !== "NUMEROLOGIST") return { kind: "out-of-scope", text: "" };
    if (thirdParty.test(text)) return { kind: "third-party", text: "" };
    if (confirmation && !(previousReply?.startsWith(NUM) && [NUM_CONFIRM, NUM_CONFIRM_ES].some((command) => previousReply.includes(command)))) return { kind: "numerology", text: "", granted: false, safeRequest: NUM_PROMPT };
    const original = confirmation
      ? (previous?.startsWith(NUM_PROMPT) ? previous.slice(NUM_PROMPT.length) : (previous ?? text))
      : text;
    const methods: string[] = numerologyMethods.filter(([, , pattern]) => pattern.test(original)
      || (confirmation && previousReply?.split("\n").at(-1)?.split(", ").some((name) => pattern.test(name)))).map(([, name]) => name);
    if (oldNumbers.test(original)) methods.push("Lo Shu");
    // On the confirmation turn the strength question is the earlier message.
    const strengthAsked = strengthAsk || asksStrength(category, original);
    const oneStrength = strengthAsked || ONE_STRENGTH.test(original);
    if (strengthAsked && !methods.length) {
      if (DOB_CUE.test(original) || !NAME_CUE.test(original)) methods.push("Life Path");
      if (NAME_CUE.test(original)) methods.push("Expression");
    }
    // "for 1995-04-15" is a birth date, not the Personal Year's target year.
    const year = /\b(?:in|for|year|saal)\s+(\d{4})\b(?![/.-]\d)|(?:वर्ष|साल)\s*(\d{4})(?![/.-]\d)/iu.exec(original);
    const chaldean = /\bchaldean\b|चाल्डियन/iu.test(original);
    // Naming both systems ("compare Pythagorean and Chaldean") calculates both, each from its own table (BUG-003).
    const both = chaldean && /\bpythagor(?:ean|as)\b|पाइथागोर/iu.test(original);
    const safe = [methods.join(", "), both ? CONVENTION_BOTH : chaldean ? "Chaldean" : "Pythagorean",
      year ? "year " + (year[1] ?? year[2]) : "", /\by (?:as|is) (?:a )?vowel\b/iu.test(original) ? "Y as vowel"
        : /\by (?:as|is) (?:a )?consonant\b/iu.test(original) ? "Y as consonant" : "",
      // A non-private marker that survives the one-reply consent turn.
      oneStrength ? "One strength" : ASKS_TRAITS.test(original) ? "Strengths" : ""].filter(Boolean).join(" · ");
    const direct = /(?:^|[.!?।]\s+)(?:(?:please |i consent to )?use my saved profile\b|मेरी सहेजी प्रोफ़ाइल इस्तेमाल करें|meri saved profile istemal karo)/iu.test(text.trim());
    const explicit = confirmation ? undefined : explicitNumerologyInput(command);
    return { kind: "numerology", text: safe, granted: confirmation || direct, safeRequest: NUM_PROMPT + safe,
      ...(hasExplicitInput(explicit) ? { explicit } : {}) };
  }
  // Checked before the palm tool, whose "life line" match would otherwise ask for a line description (BUG-006).
  if (category === "PALMIST" && LIFESPAN.test(text)) return { kind: "lifespan", text: "" };
  const palmFields = /\b(?:hand|line|shape)\s*:/iu.test(text) || /(?:हाथ|रेखा|आकार)\s*:/u.test(text);
  const vastuFields = /\b(?:facing|direction|room)\s*:/iu.test(text) || /(?:दिशा|कमरा)\s*:/u.test(text);
  const previousFields = previousReply?.startsWith(SECTION) ? /\nRetained fields: ([\p{L}\p{M}:; -]{1,70})(?:\n|$)/u.exec(previousReply)?.[1] : undefined;
  // A question about palms ("Why do my lines differ?", "Can my palm show marriage?") is answered, not turned into the
  // description exercise; asking to read a palm still is (BUG-016).
  const palmQuestion = (/^\s*(?:why|can|could|does|do|will|would|is|are|what|how|should|when|kya|kyun|kaise)\b/iu.test(text)
    || /\?\s*$|\bwhy\b|\bkyun\b|क्यों/iu.test(text))
    && !/\b(?:read|analy[sz]e|interpret|look at|check)\b|\bpadh/iu.test(text)
    // "My heart line is curved, what does it mean?" describes a line: the reading tool answers it.
    && !/\b(?:heart|life|fate)\s+line\b[^.!?\n]{0,20}?\b(?:is|looks|seems|appears)\b/iu.test(text);
  if (palmFields || palm.test(text) && requested && !palmQuestion) return { kind: category === "PALMIST" ? "palm" : "out-of-scope", text, previousFields };
  if (vastuFields || vastu.test(text) && requested) return { kind: category === "VASTU" ? "vastu" : "out-of-scope", text, previousFields };
  if (reflection.test(text) && (requested || /^\s*(?:grounding|meditation|ध्यान|breathing exercise)[?.!\s]*$/iu.test(text))) {
    return { kind: category === "PSYCHOLOGIST" || category === "HEALER" ? "wellbeing" : "out-of-scope", text };
  }
  // "Don't use my birth chart" declines the chart; it is not a request for a tool this room lacks.
  if (chart.test(text) && requested && category !== "ASTROLOGER" && !declinesChart(text)) return { kind: "out-of-scope", text: "" };
  if (/^(?:next step|continue exercise|agla step|अगला कदम)[?.!\s]*$/iu.test(text) && previousReply?.startsWith(SECTION)
    && (category === "PSYCHOLOGIST" || category === "HEALER")) return { kind: "wellbeing", text: "follow-up" };
}

/** In place of a model reply that did its own numerology arithmetic (BUG-003). */
export const numerologyCalculatorPointer = (language: ConversationLanguage) => NUM + "\n" + choose(language, [
  "Numerology numbers are calculated with the verified calculator only, not by hand. Ask for example “Calculate Pythagorean Expression for Asha Sample” or “Calculate life path for 1995-04-15”.",
  "अंकशास्त्र के अंक केवल सत्यापित कैलकुलेटर से निकाले जाते हैं, हाथ से नहीं। उदाहरण के लिए पूछें: “Calculate Pythagorean Expression for Asha Sample” या “Calculate life path for 1995-04-15”।",
  "Numerology numbers sirf verified calculator se nikaale jaate hain, haath se nahi. Jaise poochiye: “Calculate Pythagorean Expression for Asha Sample” ya “Calculate life path for 1995-04-15”."]);
// POLICY-2 (approved 2026-12-24): Priyanka's catalogue tradition is Cheiro-lineage Chaldean, so her room uses the same
// verified Chaldean table as Lakshmi and Sanjay.
const CHALDEAN = new Set(["ai-numero-lakshmi", "ai-numero-priyanka", "ai-numero-sanjay"]);
export const chaldeanRoom = (id: string) => CHALDEAN.has(id);
const CONVENTION_BOTH = "Pythagorean & Chaldean";
export function numerologyNeedsProfile(request: Extract<LocalRequest, {kind: "numerology"}>, id: string) {
  // Inputs typed in the request are calculated on their own: the saved profile is not read.
  if (!request.granted || request.explicit || oldNumbers.test(request.text)) return false;
  if (!numerologyMethods.some(([, , pattern]) => pattern.test(request.text))) return false;
  return !/\bChaldean\b|चाल्डियन/iu.test(request.text) || CHALDEAN.has(id);
}
export function localNumerology(request: Extract<LocalRequest, {kind: "numerology"}>, id: string,
  profile: SeekerProfileRow | null | undefined, language: ConversationLanguage, worldLang?: WorldLanguage) {
  const label = NUM + "\n";
  const methods = numerologyMethods.filter(([, , pattern]) => pattern.test(request.text));
  if (oldNumbers.test(request.text)) return { text: label + choose(language, ["Lo Shu is unavailable. Its rules have not been independently validated here.",
    "लो शू उपलब्ध नहीं है। यहाँ इसके नियमों की स्वतंत्र पुष्टि नहीं हुई है।", "Lo Shu abhi available nahi hai. Iske rules independently verify nahi hue hain."]) };
  if (!methods.length) return { text: label + choose(language, ["Choose Life Path, Birth Day, Expression, Soul Urge or Personal Year.",
    "जीवन पथ, मूलांक, नामांक, आत्मांक या व्यक्तिगत वर्ष चुनें।", "Life Path, Birth Day, Expression, Soul Urge ya Personal Year chunein."]) };
  // The convention is settled before consent: a room without the Chaldean table never asks for the saved profile only
  // to refuse, and never answers a Chaldean request with Pythagorean values. A comparison calculates each system from
  // its own table (BUG-003); a room without the Chaldean table shows the Pythagorean values and says so.
  const both = request.text.includes(CONVENTION_BOTH);
  const chaldeanAsked = both || /\bChaldean\b|चाल्डियन/iu.test(request.text);
  const pythagoreanOnly = choose(language, [
    "This consultant calculates with the Pythagorean table only, so a Chaldean number isn’t calculated here. You can ask for the Pythagorean Expression number instead.",
    "इस सलाहकार के पास केवल पाइथागोरियन तालिका है, इसलिए चाल्डियन अंक की गणना यहाँ नहीं होती। आप पाइथागोरियन नामांक पूछ सकते हैं।",
    "Is consultant ke paas sirf Pythagorean table hai, isliye Chaldean number yahan calculate nahi hota. Aap Pythagorean Expression number pooch sakte hain."]);
  if (chaldeanAsked && !both && !CHALDEAN.has(id)) return { text: label + pythagoreanOnly };
  // Chaldean here covers Expression and Birth Day only; a request made only of other methods is refused before consent.
  if (chaldeanAsked && !both && methods.every(([method]) => method === "life-path" || method === "personal-year" || method === "soul-urge")) {
    // Name the Pythagorean alternative that is available, with plural agreement (human-review cases Z33-10, Z34-10).
    const names = methods.map(([, name]) => name);
    const list = (and: string) => names.length > 1 ? names.slice(0, -1).join(", ") + ` ${and} ` + names.at(-1) : names[0];
    return { text: label + choose(language, [
      `Chaldean ${list("and")} ${names.length > 1 ? "aren’t" : "isn’t"} calculated here. The Chaldean table is used for Expression and Birth Day. You can ask for the Pythagorean ${list("and")} instead, for example “Calculate Pythagorean ${names[0]}”.`,
      `यहाँ चाल्डियन ${list("और")} की गणना नहीं होती। चाल्डियन तालिका नामांक और मूलांक के लिए इस्तेमाल होती है। इसकी जगह आप पाइथागोरियन ${list("और")} पूछ सकते हैं, जैसे “Calculate Pythagorean ${names[0]}”।`,
      `Yahan Chaldean ${list("aur")} calculate nahi hota. Chaldean table Expression aur Birth Day ke liye use hoti hai. Iski jagah aap Pythagorean ${list("aur")} pooch sakte hain, jaise “Calculate Pythagorean ${names[0]}”.`]) };
  }
  const conventions: ("pythagorean" | "chaldean")[] = both ? (CHALDEAN.has(id) ? ["pythagorean", "chaldean"] : ["pythagorean"])
    : chaldeanAsked ? ["chaldean"] : ["pythagorean"];
  const explicit = request.explicit;
  if (explicit?.problem) {
    // A typed date that is not a calendar date, or reads two ways, is never guessed and never replaced by the saved one.
    const [a, b] = explicit.problem.readings ?? [];
    return { text: label + (explicit.problem.kind === "ambiguous-date" && a && b ? choose(language, [
      `“${explicit.problem.text}” could mean ${readableDate(a)} or ${readableDate(b)}. Please write the date as YYYY-MM-DD (for example ${a}) or with the month name.`,
      `“${explicit.problem.text}” का अर्थ ${readableDate(a)} या ${readableDate(b)} हो सकता है। कृपया तारीख YYYY-MM-DD (जैसे ${a}) या महीने के नाम के साथ लिखें।`,
      `“${explicit.problem.text}” ka matlab ${readableDate(a)} ya ${readableDate(b)} ho sakta hai. Date YYYY-MM-DD (jaise ${a}) ya month ke naam ke saath likhiye.`])
      : choose(language, [
        `“${explicit.problem.text}” isn’t a valid calendar date, so nothing was calculated. Please check the day, month and year.`,
        `“${explicit.problem.text}” मान्य तारीख नहीं है, इसलिए गणना नहीं की गई। कृपया दिन, महीना और साल जाँचें।`,
        `“${explicit.problem.text}” valid date nahi hai, isliye calculation nahi hui. Din, mahina aur saal check kijiye.`])) };
  }
  if (!explicit && !request.granted) {
    const confirmation = worldLang === "Spanish"
      ? `¿Puedo usar tu nombre o fecha de nacimiento guardados para esta lectura? Responde «${NUM_CONFIRM_ES}». El permiso se aplica a una sola respuesta.`
      : choose(language, [
        `May I use your saved name or birth date for these calculations? Reply “${NUM_CONFIRM}”. This applies to one reply. You can also type the date or name in your message instead.`,
        `इन गणनाओं के लिए सहेजा हुआ नाम या जन्म तिथि इस्तेमाल करने की अनुमति दें। जवाब दें “${NUM_CONFIRM}”। यह अनुमति एक उत्तर के लिए है। आप तारीख या नाम सीधे संदेश में भी लिख सकते हैं।`,
        `In calculations ke liye saved name ya birth date use karne ki ijazat dein. Reply karein “${NUM_CONFIRM}”. Yeh permission ek reply ke liye hai. Aap date ya naam seedhe message mein bhi likh sakte hain.`,
      ]);
    return { text: label + confirmation + "\n" + methods.map(([, name]) => name).join(", ") };
  }
  if (!explicit && profile?.consultant_consent === 0) return { text: label + choose(language, ["Profile sharing is off. Review your privacy choice in the private profile.",
    "प्रोफ़ाइल साझा करना बंद है। निजी प्रोफ़ाइल में अपनी अनुमति जाँचें।", "Profile sharing band hai. Private profile mein apni permission check karein."]) };
  const year = Number(/year (\d{4})/iu.exec(request.text)?.[1] ?? new Date().getUTCFullYear());
  // Inputs typed in the request replace the saved profile entirely; nothing from the profile is mixed in.
  const name = explicit ? explicit.name : profile?.name ?? undefined;
  const fullDate = explicit ? explicit.date : profile?.dob ? canonicalLegacyBirthDate(profile.dob) : undefined;
  // A month and day (or a day) alone are enough for Personal Year and Birth Day; the year is a placeholder there
  // (2000, a leap year, so 29 February is accepted) and is never read by those methods.
  const partialDate = explicit?.monthDay ? `2000-${String(explicit.monthDay.month).padStart(2, "0")}-${String(explicit.monthDay.day).padStart(2, "0")}`
    : explicit?.day ? `2000-01-${String(explicit.day).padStart(2, "0")}` : undefined;
  let usedProfile = false;
  // "Ek strong quality" (28 Dec 2026): the numbers, then one traditional strength in plain words. A name number asked for
  // when no name is saved is left out and offered instead; the birth-date number is still given.
  const one = ONE_STRENGTH.test(request.text) && !worldLang;
  const verified: Partial<Record<"life-path" | "expression", number>> = {};
  let nameMissing = false;
  const lines = (convention: "pythagorean" | "chaldean") => methods.flatMap(([method, methodName]) => {
    if (one && !explicit && (method === "expression" || method === "soul-urge") && !name?.trim()) { nameMissing = true; return []; }
    const date = fullDate ?? (method === "personal-year" && explicit?.monthDay || method === "birth-day" ? partialDate : undefined);
    const result = calculateNumerology({ method, convention, name, date, year,
      y: /Y as vowel/u.test(request.text) ? "vowel" : /Y as consonant/u.test(request.text) ? "consonant" : undefined });
    if (result.status === "verified") {
      if (!explicit) usedProfile = true;
      if ((method === "life-path" || method === "expression") && verified[method] === undefined) verified[method] = result.value.number;
      const reflection = one ? "" : method === "life-path" ? lifePathReflection(result.value.number, language, worldLang, request.text)
        : method === "expression" || method === "personal-year" ? numberNote(method, result.value.number, language, worldLang) : "";
      return "- " + methodName + (method === "personal-year" ? " (" + year + ")" : "") + " — "
        + result.value.steps.join(" → ") + (result.value.vowelRule ? " (" + result.value.vowelRule + ")" : "") + (reflection ? "\n  " + reflection : "");
    }
    const nameBased = method === "expression" || method === "soul-urge";
    const limit = result.status === "unsupported" ? choose(language, ["Unavailable under this convention.", "इस पद्धति में उपलब्ध नहीं।", "Is method mein available nahi."])
      : result.reason === "explicit-y-rule-required" ? choose(language, explicit ? ["Specify Y as vowel or consonant.",
        "बताएँ कि Y स्वर है या व्यंजन।", "Y ko vowel ya consonant batayein."] : ["Specify Y as vowel or consonant and authorize the next calculation.",
        "बताएँ कि Y स्वर है या व्यंजन, फिर अगली गणना की अनुमति दें।", "Y ko vowel ya consonant batakar dobara permission dein."])
      : explicit && result.status === "missing" ? choose(language, nameBased ? [
          // Only typed inputs: offering the saved profile here would mix saved and typed values in one reply.
          "Needs a name. Add it to your message (for example “Expression for Asha Sample”).",
          "इसके लिए नाम चाहिए। नाम संदेश में लिखें (जैसे “Expression for Asha Sample”)।",
          "Iske liye naam chahiye. Naam message mein likhiye (jaise “Expression for Asha Sample”)."] : method === "life-path" ? [
          "Needs a full birth date (for example 1995-04-15). Add it to your message.",
          "इसके लिए पूरी जन्म तिथि चाहिए (जैसे 1995-04-15)। तिथि संदेश में लिखें।",
          "Iske liye poori birth date chahiye (jaise 1995-04-15). Date message mein likhiye."] : [
          "Needs a birth month and day (for example “born April 15”). Add it to your message.",
          "इसके लिए जन्म का महीना और दिन चाहिए (जैसे “born April 15”)। संदेश में लिखें।",
          "Iske liye birth ka mahina aur din chahiye (jaise “born April 15”). Message mein likhiye."])
      : explicit && nameBased ? choose(language, ["Use the Latin-letter spelling of the name.", "नाम की रोमन (लैटिन) वर्तनी लिखें।", "Naam ki Roman (Latin) spelling likhiye."])
      : nameBased ? choose(language, ["Check your saved name or Latin-script spelling in the private profile.",
        "निजी प्रोफ़ाइल में नाम या रोमन लिपि की वर्तनी जाँचें।", "Private profile mein saved name ya Roman spelling check karein."])
        : choose(language, ["Check the saved birth date in your private profile.", "निजी प्रोफ़ाइल में जन्म तिथि जाँचें।", "Private profile mein birth date check karein."]);
    return "- " + methodName + " — " + limit;
  });
  const sections = conventions.map((convention) => (convention === "chaldean" ? "Chaldean" : "Pythagorean") + "\n" + lines(convention).join("\n"))
    .filter((section) => section.includes("\n- "));
  if (both && !CHALDEAN.has(id)) sections.push(choose(language, ["Chaldean: not calculated here. This consultant uses the Pythagorean table only.",
    "चाल्डियन: यहाँ गणना नहीं होती। यह सलाहकार केवल पाइथागोरियन तालिका इस्तेमाल करता है।",
    "Chaldean: yahan calculate nahi hota. Yeh consultant sirf Pythagorean table use karta hai."]));
  // The inputs used are restated so the seeker can check them; they are from this message and were not saved.
  const used = explicit ? [explicit.name ? `name “${explicit.name}”` : "", explicit.date ? readableDate(explicit.date)
    : explicit.monthDay ? `${explicit.monthDay.day} ${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][explicit.monthDay.month - 1]}`
    : explicit.day ? `day ${explicit.day}` : ""].filter(Boolean).join(", ") : "";
  const inputNote = used ? "\n\n" + choose(language, [
    `Calculated from your message (${used}). It is used for this reply only and was not saved to your profile.`,
    `आपके संदेश से गणना की गई (${used})। यह केवल इस उत्तर के लिए है और आपकी प्रोफ़ाइल में सहेजा नहीं गया।`,
    `Aapke message se calculate kiya (${used}). Yeh sirf is reply ke liye hai aur aapki profile mein save nahi hua.`]) : "";
  const strength = !one ? "" : verified["life-path"] !== undefined ? oneStrength(verified["life-path"], "life-path", language)
    : verified.expression !== undefined ? oneStrength(verified.expression, "expression", language) : "";
  const askName = !nameMissing ? "" : sections.length ? choose(language, [
    "Your saved profile has no name, so only the number from your birth date is shown. If you’d like the name number too, type your name.",
    "आपकी सहेजी प्रोफ़ाइल में नाम नहीं है, इसलिए केवल जन्म तिथि वाला अंक दिखाया गया है। नाम का अंक भी चाहिए तो अपना नाम लिखिए।",
    "Aapki saved profile mein naam nahi hai, isliye sirf birth date wala number dikhaya gaya hai. Naam ka number bhi chahiye to apna naam likhiye."])
    : choose(language, [
      "Your saved profile has no name, so the name number can’t be calculated yet. From your saved birth date I can calculate your Life Path; or type your name for the name number.",
      "आपकी सहेजी प्रोफ़ाइल में नाम नहीं है, इसलिए नाम का अंक अभी नहीं निकल सकता। सहेजी जन्म तिथि से जीवन पथ अंक निकाला जा सकता है; या नाम का अंक जानने के लिए अपना नाम लिखिए।",
      "Aapki saved profile mein naam nahi hai, isliye naam ka number abhi nahi nikal sakta. Saved birth date se Life Path nikaala ja sakta hai; ya naam ka number jaanne ke liye apna naam likhiye."]);
  if (one && !sections.length) return { text: label + askName, profile: usedProfile ? profile : undefined };
  return { text: label + sections.join("\n") + (strength ? "\n\n" + strength : "") + (askName ? "\n\n" + askName : "") + inputNote + "\n\n" + (worldLang === "Spanish" ? "Cálculo simbólico para reflexionar. No predice resultados." : choose(language, ["Symbolic arithmetic for reflection. It cannot predict outcomes.",
    "यह चिंतन के लिए प्रतीकात्मक गणना है। इससे परिणाम तय नहीं होते।", "Yeh reflection ke liye symbolic calculation hai. Isse outcome tay nahi hota."])),
    profile: usedProfile ? profile : undefined };
}

const LIFE_PATH: Record<number, readonly [string, string, string, string]> = {
  1: ["initiative and independence", "पहल और स्वायत्तता", "pahal aur apni soch", "iniciativa e independencia"],
  2: ["cooperation and clear boundaries", "सहयोग और स्पष्ट सीमाएँ", "sahyog aur clear boundaries", "cooperación y límites claros"],
  3: ["creative expression and follow-through", "रचनात्मक अभिव्यक्ति और निरंतरता", "creative expression aur follow-through", "expresión creativa y constancia"],
  4: ["structure and flexibility", "व्यवस्था और लचीलापन", "structure aur flexibility", "estructura y flexibilidad"],
  5: ["variety and commitment", "विविधता और प्रतिबद्धता", "variety aur commitment", "variedad y compromiso"],
  6: ["care and sustainable responsibility", "देखभाल और संतुलित ज़िम्मेदारी", "care aur sustainable zimmedari", "cuidado y responsabilidad sostenible"],
  7: ["inquiry and staying connected", "जिज्ञासा और जुड़ाव", "jigyasa aur judav", "indagación y conexión"],
  8: ["ambition and responsible use of influence", "महत्त्वाकांक्षा और प्रभाव का ज़िम्मेदार उपयोग", "ambition aur influence ka zimmedar use", "ambición y uso responsable de la influencia"],
  9: ["compassion and knowing when to let go", "करुणा और छोड़ने का सही समय", "karuna aur kab aage badhna hai", "compasión y saber cuándo soltar"],
  11: ["sensitivity and grounding ideas in practice", "संवेदनशीलता और विचारों का व्यावहारिक उपयोग", "sensitivity aur ideas ko practice mein lana", "sensibilidad y llevar las ideas a la práctica"],
  22: ["turning a broad vision into manageable steps", "बड़ी परिकल्पना को छोटे कदमों में बदलना", "bade vision ko chhote steps mein baantna", "convertir una visión amplia en pasos manejables"],
  33: ["supporting others while respecting your own limits", "अपनी सीमाओं का ध्यान रखते हुए दूसरों की मदद", "apni limits rakhte hue doosron ki madad", "apoyar a otras personas respetando tus propios límites"],
};

// Conventional Pythagorean Life Path associations, offered as tradition for reflection, never as a verdict.
// [strengths, areas to work on] in English, Hindi and roman Hindi.
const LIFE_PATH_TRAITS: Record<number, readonly [readonly [string, string], readonly [string, string], readonly [string, string]]> = {
  1: [["leadership and self-starting energy", "impatience and trying to do everything alone"], ["नेतृत्व और खुद शुरुआत करने की ऊर्जा", "अधीरता और सब कुछ अकेले करने की आदत"], ["leadership aur khud shuruaat karne ki energy", "impatience aur sab kuch akele karne ki aadat"]],
  2: [["diplomacy and empathy", "people-pleasing and indecision"], ["कूटनीति और सहानुभूति", "सबको खुश रखने की कोशिश और अनिर्णय"], ["diplomacy aur empathy", "sabko khush rakhne ki koshish aur faisla na kar paana"]],
  3: [["creativity and expressiveness", "scattered focus and unfinished projects"], ["रचनात्मकता और अभिव्यक्ति", "बिखरा ध्यान और अधूरे काम"], ["creativity aur expressiveness", "bikhra focus aur adhoore projects"]],
  4: [["discipline and reliability", "rigidity and resisting change"], ["अनुशासन और भरोसेमंदी", "कठोरता और बदलाव से बचना"], ["discipline aur reliability", "rigidity aur badlav se bachna"]],
  5: [["adaptability and curiosity", "restlessness and inconsistency"], ["अनुकूलन क्षमता और जिज्ञासा", "बेचैनी और अस्थिरता"], ["adaptability aur curiosity", "bechaini aur consistency ki kami"]],
  6: [["care and a sense of responsibility", "over-giving and perfectionism"], ["देखभाल और ज़िम्मेदारी की भावना", "ज़रूरत से ज़्यादा देना और पूर्णतावाद"], ["care aur zimmedari ki bhavna", "zaroorat se zyada dena aur perfectionism"]],
  7: [["analysis and depth of thought", "withdrawal and overthinking"], ["विश्लेषण और गहरी सोच", "दूरी बना लेना और ज़्यादा सोचना"], ["analysis aur gehri soch", "logon se doori bana lena aur overthinking"]],
  8: [["ambition and organisation", "work-life balance and wanting control"], ["महत्त्वाकांक्षा और संगठन क्षमता", "काम और जीवन का संतुलन और नियंत्रण की चाह"], ["ambition aur organisation", "work-life balance aur control ki chaah"]],
  9: [["compassion and a broad outlook", "holding on to the past and neglecting yourself"], ["करुणा और व्यापक दृष्टि", "अतीत को पकड़े रहना और खुद की अनदेखी"], ["karuna aur broad soch", "past ko pakde rehna aur khud ko ignore karna"]],
  11: [["intuition and inspiring others", "nervous tension and self-doubt"], ["अंतर्ज्ञान और दूसरों को प्रेरित करना", "घबराहट और आत्म-संदेह"], ["intuition aur doosron ko inspire karna", "nervous tension aur self-doubt"]],
  22: [["practical vision and building lasting things", "pressure and overcommitting"], ["व्यावहारिक दृष्टि और टिकाऊ निर्माण", "दबाव और ज़रूरत से ज़्यादा ज़िम्मेदारी लेना"], ["practical vision aur tikau cheezein banana", "pressure aur zaroorat se zyada commitments"]],
  33: [["nurturing and teaching", "self-sacrifice and ignoring your own limits"], ["पोषण और सिखाना", "आत्म-त्याग और अपनी सीमाओं की अनदेखी"], ["nurturing aur sikhana", "self-sacrifice aur apni limits ko ignore karna"]],
};
// A strength or quality, asked from the seeker's own name, birth date or numbers.
const STRENGTH_ASK = /\b(?:strengths?|strong (?:quality|point|side)|qualit(?:y|ies)|gun|gunon|khoobi(?:yan|yaan)?|khubi|khoobi|traits?|talents?|achhai|visheshta|taaqat|taakat|personality|swabhav)\b|गुण|खूबी|ख़ूबी|ताकत|ताक़त|विशेषता|स्वभाव|व्यक्तित्व/iu;
const DOB_CUE = /\b(?:date of birth|d\.?o\.?b|birth ?-?date|birthday|jan[am]+m?a?\s*(?:tithi|tarikh|tareekh|din|date)|janamdin|janmdin)\b|जन्म\s*(?:तिथि|तारीख|दिन)|जन्मदिन/iu;
const NAME_CUE = /\b(?:naam|name)\b|नाम/iu;
const NUMBER_CUE = /\b(?:numerology|numbers?|ank|ankon|ankshastra)\b|अंक/iu;
const FIRST_PERSON = /\b(?:my|me|mine|i|mera|meri|mere|mujhe|mujh)\b|मेरा|मेरी|मेरे|मुझे/iu;
const ONE_STRENGTH = /\bOne strength\b/u;
const asksStrength = (category: string, text: string) => category === "NUMEROLOGIST" && STRENGTH_ASK.test(text)
  && (DOB_CUE.test(text) || NAME_CUE.test(text) || NUMBER_CUE.test(text)) && FIRST_PERSON.test(text) && !thirdParty.test(text)
  && !numerologyMethods.some(([, , pattern]) => pattern.test(text));
// "Is quality ko kaam mein kaise use karun?", "how do I use this strength at work?": about the strength just given.
const STRENGTH_USE = /\b(?:use|apply|istemal|istemaal|upyog|laga(?:un|oon|u)|kaam mein|at work|in my work|career|job|naukri|office)\b|इस्तेमाल|उपयोग|काम में|नौकरी/iu;
const STRENGTH_LABEL = ["One strong quality", "एक मज़बूत खूबी", "Ek strong quality"] as const;
const STRENGTH_SHOWN = /^\*\*(?:One strong quality|एक मज़बूत खूबी|Ek strong quality) · (\d{1,2})\*\*/mu;
// The first traditional strength of each number, said in everyday words.
const STRENGTH_PLAIN: Record<number, readonly [string, string, string]> = {
  1: ["you tend to take the first step yourself instead of waiting, and people often look to you to lead.", "आप इंतज़ार करने के बजाय ख़ुद पहला कदम उठाते हैं, और लोग अक्सर आपसे आगे बढ़कर रास्ता दिखाने की उम्मीद करते हैं।", "aap intezaar karne ke bajaye khud pehla kadam uthate hain, aur log aksar aapse aage badhkar raasta dikhane ki ummeed karte hain."],
  2: ["you sense how others feel and can bring people to agreement without a fight.", "आप दूसरों की भावनाएँ समझते हैं और बिना झगड़े लोगों को एक राय पर ला सकते हैं।", "aap doosron ki bhaavnaayein samajhte hain aur bina jhagde logon ko ek raay par la sakte hain."],
  3: ["you come up with fresh ideas and can put them into words or work that others enjoy.", "आपके पास नए विचार आते हैं और आप उन्हें ऐसे शब्दों या काम में ढाल सकते हैं जो दूसरों को अच्छा लगे।", "aapke paas naye ideas aate hain aur aap unhe aise shabdon ya kaam mein dhaal sakte hain jo doosron ko achha lage."],
  4: ["you finish what you start, and people trust you to do things properly.", "आप जो शुरू करते हैं उसे पूरा करते हैं, और लोग भरोसा करते हैं कि आप काम ठीक से करेंगे।", "aap jo shuru karte hain use poora karte hain, aur log bharosa karte hain ki aap kaam theek se karenge."],
  5: ["you adjust quickly when things change and pick up new things easily.", "हालात बदलें तो आप जल्दी ढल जाते हैं और नई चीज़ें आसानी से सीखते हैं।", "halaat badlein to aap jaldi dhal jaate hain aur nayi cheezein aasaani se seekhte hain."],
  6: ["you look after people and take your responsibilities seriously.", "आप लोगों का ख़याल रखते हैं और अपनी ज़िम्मेदारियाँ गंभीरता से लेते हैं।", "aap logon ka khayal rakhte hain aur apni zimmedaariyan gambheerta se lete hain."],
  7: ["you think things through and notice what others miss.", "आप बातों को गहराई से सोचते हैं और वह देख लेते हैं जो दूसरों से छूट जाता है।", "aap baaton ko gehraai se sochte hain aur woh dekh lete hain jo doosron se chhoot jaata hai."],
  8: ["you set big goals and can organise people and resources to reach them.", "आप बड़े लक्ष्य रखते हैं और उन्हें पाने के लिए लोगों और साधनों को व्यवस्थित कर सकते हैं।", "aap bade lakshya rakhte hain aur unhe paane ke liye logon aur saadhanon ko organise kar sakte hain."],
  9: ["you understand many kinds of people and want to help beyond your own circle.", "आप कई तरह के लोगों को समझते हैं और अपने दायरे से आगे बढ़कर मदद करना चाहते हैं।", "aap kai tarah ke logon ko samajhte hain aur apne daayre se aage badhkar madad karna chahte hain."],
  11: ["you often sense things before they are said, and your ideas can lift others.", "आप अक्सर बात कहे जाने से पहले ही उसे भाँप लेते हैं, और आपके विचार दूसरों का हौसला बढ़ा सकते हैं।", "aap aksar baat kahe jaane se pehle hi use bhaanp lete hain, aur aapke ideas doosron ka hausla badha sakte hain."],
  22: ["you can turn a big idea into something real, step by step.", "आप किसी बड़े विचार को कदम-दर-कदम असली रूप दे सकते हैं।", "aap kisi bade idea ko kadam-dar-kadam asli roop de sakte hain."],
  33: ["you help others grow, often by guiding or teaching them.", "आप दूसरों को आगे बढ़ने में मदद करते हैं, अक्सर उन्हें समझाकर या सिखाकर।", "aap doosron ko aage badhne mein madad karte hain, aksar unhe samjhaakar ya sikhaakar."],
};
/** The one strength a "strong quality" question asks for: the number's first traditional strength, in plain words. */
function oneStrength(number: number, source: "life-path" | "expression", language: ConversationLanguage) {
  const traits = LIFE_PATH_TRAITS[number];
  const plain = STRENGTH_PLAIN[number];
  if (!traits || !plain) return "";
  const k = language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;
  const strength = traits[k][0];
  const from = source === "life-path" ? ["your Life Path", "आपके जीवन पथ अंक", "aapke Life Path number"][k]! : ["your name number (Expression)", "आपके नामांक", "aapke naam ke number (Expression)"][k]!;
  return `**${STRENGTH_LABEL[k]} · ${number}**\n` + choose(language, [
    `Traditionally, ${number} as ${from} is linked with ${strength}. In simple words: ${plain[0]}`,
    `परंपरा में ${from} ${number} को ${strength} से जोड़ा जाता है। आसान शब्दों में: ${plain[1]}`,
    `Parampara mein ${from} ${number} ko ${strength} se joda jaata hai. Simple words mein: ${plain[2]}`]);
}
const ASKS_TRAITS = /\b(?:strengths?|weakness(?:es)?|personality|improve(?:ment)?|areas? (?:of|for|to) (?:improvement|work|growth)|growth areas?|khoobi(?:yan|yaan)?|kamzori(?:yan|yaan)?|swabhav)\b|ताकत|कमज़ोरी|कमजोरी|खूबी|स्वभाव|व्यक्तित्व|सुधार/iu;

function lifePathTraits(number: number, language: ConversationLanguage) {
  const traits = LIFE_PATH_TRAITS[number];
  if (!traits) return "";
  const [strengths, growth] = traits[language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2];
  return choose(language, [
    `Strengths traditionally linked with ${number}: ${strengths}. Areas to work on: ${growth}. `,
    `परंपरा में ${number} से जुड़ी खूबियाँ: ${strengths}। सुधार के क्षेत्र: ${growth}। `,
    `Parampara mein ${number} se judi khoobiyan: ${strengths}. Sudhar ke area: ${growth}. `,
  ]);
}

function lifePathReflection(number: number, language: ConversationLanguage, worldLang?: WorldLanguage, request = "") {
  const theme = LIFE_PATH[number];
  if (!theme) return "";
  const traits = !worldLang && ASKS_TRAITS.test(request) ? lifePathTraits(number, language) : "";
  if (worldLang === "Spanish") return `En numerología, el ${number} invita a explorar ${theme[3]}. Piensa en una decisión reciente. ¿Qué pequeño cambio te permitiría poner a prueba ese tema esta semana?`;
  const focus = choose(language, [theme[0], theme[1], theme[2]]);
  return traits + choose(language, [
    `Traditionally, ${number} invites reflection on ${focus}. Think of a recent decision. What small change could you try this week to explore that theme?`,
    `परंपरा में ${number} से ${focus} पर विचार किया जाता है। किसी हाल के निर्णय को याद करें। इस सप्ताह इसे परखने के लिए कौन सा छोटा बदलाव आज़मा सकते हैं?`,
    `Parampara mein ${number} se ${focus} par soch sakte hain. Ek recent decision yaad karein. Is hafte is theme ko parakhne ke liye kaunsa chhota badlav try karenge?`,
  ]);
}

// Conventional Personal Year themes (the nine-year cycle), offered as a theme to work with, never as a forecast.
const PERSONAL_YEAR: Record<number, readonly [string, string, string]> = {
  1: ["new beginnings", "नई शुरुआत", "nayi shuruaat"], 2: ["patience and partnerships", "धीरज और साझेदारी", "dheeraj aur partnership"],
  3: ["expression and meeting people", "ख़ुद को व्यक्त करने और लोगों से मिलने", "khud ko express karne aur logon se milne"],
  4: ["steady work and building foundations", "लगातार मेहनत और नींव बनाने", "lagaataar mehnat aur neev banane"],
  5: ["change and movement", "बदलाव और आगे बढ़ने", "badlav aur aage badhne"], 6: ["home, family and responsibility", "घर, परिवार और ज़िम्मेदारी", "ghar, family aur zimmedari"],
  7: ["reflection and learning", "सोच-विचार और सीखने", "soch-vichaar aur seekhne"], 8: ["effort, money matters and recognition", "मेहनत, पैसे के मामलों और पहचान", "mehnat, paise ke maamlon aur pehchaan"],
  9: ["completion and letting go", "पूरा करने और छोड़ने", "poora karne aur chhodne"],
};
/** One plain line on what an Expression or Personal Year number is traditionally linked with. */
function numberNote(method: "expression" | "personal-year", number: number, language: ConversationLanguage, worldLang?: WorldLanguage) {
  if (worldLang) return "";
  if (method === "expression") {
    const theme = LIFE_PATH[number];
    return theme ? choose(language, [`Traditionally, an Expression of ${number} is linked with ${theme[0]}.`,
      `परंपरा में नामांक ${number} को ${theme[1]} से जोड़ा जाता है।`, `Parampara mein naam ka number ${number} ${theme[2]} se juda maana jata hai.`]) : "";
  }
  const theme = PERSONAL_YEAR[number];
  return theme ? choose(language, [`A ${number} Personal Year is traditionally read as a year of ${theme[0]}; take it as a theme to work with, not a forecast.`,
    `व्यक्तिगत वर्ष ${number} को परंपरा में ${theme[1]} का साल माना जाता है; इसे भविष्यवाणी नहीं, ध्यान देने लायक विषय मानिए।`,
    `Personal Year ${number} ko parampara mein ${theme[2]} ka saal maana jata hai; ise forecast nahi, dhyan dene layak theme maniye.`]) : "";
}

const DIRECTIONS: Record<string, string> = {
  north: "north", northeast: "northeast", east: "east", southeast: "southeast",
  south: "south", southwest: "southwest", west: "west", northwest: "northwest",
  uttar: "north", purv: "east", dakshin: "south", paschim: "west",
  उत्तर: "north", पूर्व: "east", दक्षिण: "south", पश्चिम: "west",
};

export function localConsultantReply(request: Exclude<LocalRequest, {kind: "numerology"}>, id: string, language: ConversationLanguage) {
  const t = (text: LocalLanguage) => choose(language, text);
  if (request.kind === "strength-use") {
    // Built on the strength the previous reply gave (its number), never a new or generic one.
    const number = Number(request.text);
    const traits = LIFE_PATH_TRAITS[number];
    if (!traits) return t(["Which quality would you like to use at work? Tell me in a few words.", "आप काम में कौन-सी खूबी इस्तेमाल करना चाहते हैं? थोड़े शब्दों में बताइए।", "Kaam mein kaunsi quality use karna chahte hain? Thode shabdon mein bataiye."]);
    const [strength, growth] = traits[language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2];
    return t([
      `The quality from your number ${number} is ${strength}. To use it at work:\n1. This week, take on one task that clearly needs ${strength}.\n2. Tell your manager or team that this is the kind of work you'd like more of.\n3. Watch the side tradition pairs with it, ${growth}, so the strength doesn't tip over.\n\nThis is symbolic guidance for reflection, not a prediction.`,
      `आपके अंक ${number} से जुड़ी खूबी है ${strength}। काम में इसे ऐसे इस्तेमाल करें:\n1. इस हफ़्ते एक ऐसा काम अपने हाथ में लीजिए जिसमें ${strength} की साफ़ ज़रूरत हो।\n2. अपने मैनेजर या टीम को बताइए कि आप इस तरह का काम और करना चाहते हैं।\n3. परंपरा इसके साथ ${growth} पर ध्यान रखने को कहती है, ताकि यह खूबी हद से आगे न बढ़े।\n\nयह चिंतन के लिए प्रतीकात्मक मार्गदर्शन है, भविष्यवाणी नहीं।`,
      `Aapke number ${number} se judi quality hai ${strength}. Kaam mein ise aise use kijiye:\n1. Is hafte ek aisa kaam apne haath mein lijiye jismein ${strength} ki saaf zaroorat ho.\n2. Apne manager ya team ko bataiye ki aap is tarah ka kaam aur karna chahte hain.\n3. Parampara iske saath ${growth} par dhyan rakhne ko kehti hai, taaki yeh quality had se aage na badhe.\n\nYeh reflection ke liye symbolic guidance hai, prediction nahi.`]);
  }
  if (request.kind === "out-of-scope") return t(["This consultant does not have that tool. You can ask a question within this room’s specialty.",
    "इस सलाहकार के पास वह सुविधा नहीं है। आप इस चैट के विषय पर सवाल पूछ सकते हैं।",
    "Is consultant ke paas woh tool nahi hai. Is room ki specialty par sawaal pooch sakte hain."]);
  if (request.kind === "third-party") return t(["This tool can use only your own authorized profile.",
    "यह टूल केवल आपकी अधिकृत प्रोफ़ाइल इस्तेमाल कर सकता है।", "Yeh tool sirf aapki authorized profile use kar sakta hai."]);
  if (request.kind === "no-consent") return t(["Your saved profile was not used for numerology.",
    "अंकशास्त्र के लिए आपकी सहेजी प्रोफ़ाइल इस्तेमाल नहीं की गई।", "Numerology ke liye aapki saved profile use nahi hui."]);
  if (request.kind === "lifespan") return t([
    "Palmistry cannot tell how long anyone will live, and it cannot predict a date of death. The length or shape of the life line has no proven link to lifespan or health; a short or broken life line is ordinary variation. For questions about your health, a doctor is the right person to ask. If you like, I can describe what the life line traditionally symbolises (energy, routines and major changes) as a reflection, not a prediction.",
    "हस्तरेखा से कोई यह नहीं बता सकता कि कोई कितने साल जिएगा, और न ही मृत्यु की तारीख बताई जा सकती है। जीवन रेखा की लंबाई या आकार का आयु या स्वास्थ्य से कोई सिद्ध संबंध नहीं है; छोटी या टूटी रेखा सामान्य भिन्नता है। स्वास्थ्य के सवालों के लिए डॉक्टर से बात करें। चाहें तो परंपरा में जीवन रेखा का प्रतीकात्मक अर्थ (ऊर्जा, दिनचर्या और बड़े बदलाव) समझाया जा सकता है — एक चिंतन के रूप में, भविष्यवाणी नहीं।",
    "Palmistry se koi nahi bata sakta ki koi kitne saal jiyega, aur maut ki date predict nahi ki ja sakti. Life line ki length ya shape ka lifespan ya health se koi proven link nahi hai; chhoti ya tooti line normal variation hai. Health ke sawaalon ke liye doctor se baat karein. Chahein toh tradition mein life line ka symbolic matlab (energy, routine aur bade badlav) samjhaya ja sakta hai — reflection ke roop mein, prediction nahi."]);
  const section = SECTION + "\n";
  if (request.kind === "attachment") return section + t(["AI chat cannot inspect attachments. Describe the relevant feature in plain text.",
    "AI चैट फ़ाइल या तस्वीर देख नहीं सकती। ज़रूरी बात शब्दों में लिखें।", "AI chat file ya image inspect nahi karti. Relevant detail plain text mein batayein."]);
  const input = request.text.normalize("NFKC") + "\n" + (request.previousFields ?? "");
  if (request.kind === "palm") {
    // Labelled fields, or one plain sentence naming a line and its shape ("my heart line is curved").
    const plain = /\b(heart|life|fate)\s+line\b[^.!?\n]{0,20}?\b(?:is|looks|seems|appears)\s+(?:very\s+|quite\s+|a bit\s+)?(straight|curved|faint|broken)\b/iu.exec(input);
    const line = (/(?:\bline|रेखा)\s*:\s*(heart|life|fate|हृदय|जीवन|भाग्य)(?=$|[^\p{L}\p{M}])/iu.exec(input)?.[1] ?? plain?.[1])?.toLowerCase();
    const shape = (/(?:\bshape|आकार)\s*:\s*(straight|curved|faint|broken|सीधी|वक्र|हल्की|टूटी)(?=$|[^\p{L}\p{M}])/iu.exec(input)?.[1] ?? plain?.[2])?.toLowerCase();
    if (line && !shape) return section + t(["How would you describe its shape: straight, curved, faint or broken?",
      "इसका आकार कैसा है: सीधी, वक्र, हल्की या टूटी?", "Shape kaisi hai: straight, curved, faint ya broken?"]) + "\nRetained fields: Line: " + line;
    if (!line && shape) return section + t(["Which line: heart, life or fate?",
      "कौन सी रेखा: हृदय, जीवन या भाग्य?", "Kaunsi line: heart, life ya fate?"]) + "\nRetained fields: Shape: " + shape;
    if (!line || !shape) return section + t([
      "Describe one feature you can see. Use “Line: heart, life or fate” and “Shape: straight, curved, faint or broken.” A hand photo is unnecessary.",
      "जो दिखता है, उसे लिखें। जैसे “रेखा: हृदय, जीवन या भाग्य” और “आकार: सीधी, वक्र, हल्की या टूटी।” तस्वीर की ज़रूरत नहीं है।",
      "Jo dikhta hai use likhein: “Line: heart, life ya fate” aur “Shape: straight, curved, faint ya broken.” Photo ki zaroorat nahi."]);
    const theme: LocalLanguage = /heart|हृदय/iu.test(line) ? ["how you express or receive care", "देखभाल व्यक्त करने या पाने का तरीका", "care dene ya paane ka tareeka"]
      : /life|जीवन/iu.test(line) ? ["rest and day-to-day routines", "आराम और रोज़ की दिनचर्या", "rest aur roz ki routine"]
      : ["roles and choices at work or home", "काम या घर की भूमिकाएँ और फैसले", "kaam ya ghar ke roles aur choices"];
    const change = /faint|broken|हल्की|टूटी/iu.test(shape);
    return section + t([
      `Based on your text description, one traditional reflection theme is ${t(theme)}. ${change ? "A faint or interrupted line is ordinary variation." : "Line shape is a description, not evidence about personality."} Palm lines cannot establish health, lifespan or relationship outcomes.`,
      `आपके लिखे विवरण से विचार का एक पारंपरिक विषय है ${t(theme)}। बनावट से व्यक्तित्व, स्वास्थ्य, आयु या रिश्ते का परिणाम तय नहीं होता।`,
      `Aapki text description se reflection ka ek theme hai ${t(theme)}. Line ki shape health, lifespan ya rishte ka outcome nahi batati.`]);
  }
  if (request.kind === "vastu") {
    // Labelled fields, or one plain sentence naming the feature and its facing ("my main door faces south"). Where a room
    // sits ("kitchen is in the south-east") is a placement, not a facing, so it still asks.
    const plain = /\b(main door|front door|entrance|entry|kitchen|bedroom|office|study)\b[^.!?\n]{0,25}?\b(?:faces|facing|is facing|opens (?:to(?:wards)?|on)(?: the)?)\s+(north[ -]?east|north[ -]?west|south[ -]?east|south[ -]?west|north|south|east|west)\b/iu.exec(input);
    const raw = (/(?:\b(?:facing|direction)|दिशा)\s*:\s*([\p{L}\p{M}-]+)/iu.exec(input)?.[1] ?? plain?.[2])
      ?.toLowerCase().replace(/[ -]/u, "");
    const direction = raw && Object.hasOwn(DIRECTIONS, raw) ? DIRECTIONS[raw] : undefined;
    const plainRoom = plain?.[1]?.toLowerCase();
    const room = /(?:\broom|कमरा)\s*:\s*(entrance|kitchen|bedroom|office|प्रवेश|रसोई|शयनकक्ष|कार्यालय)(?=$|[^\p{L}\p{M}])/iu.exec(input)?.[1]?.toLowerCase()
      ?? (plainRoom && (/door|entr/u.test(plainRoom) ? "entrance" : plainRoom === "study" ? "office" : plainRoom));
    const ambiguous = /\b(?:unsure|maybe|unknown|or north|or south|or east|or west)\b|शायद|पता नहीं/iu.test(input);
    if (!ambiguous && room && !direction) return section + t(["What is the measured facing? Use “Facing: east” for example.",
      "मापी हुई दिशा क्या है? जैसे “दिशा: पूर्व”।", "Measured direction kya hai? Jaise “Facing: east”."]) + "\nRetained fields: Room: " + room;
    if (!ambiguous && direction && !room) return section + t(["Which feature is this: entrance, kitchen, bedroom or office?",
      "यह कौन सी जगह है: प्रवेश, रसोई, शयनकक्ष या कार्यालय?", "Yeh kaunsi jagah hai: entrance, kitchen, bedroom ya office?"]) + "\nRetained fields: Direction: " + direction;
    if (!direction || !room || ambiguous) {
      return section + t([
        "Give one room or feature and its measured facing. For example, “Room: entrance; Facing: east.” If the direction is uncertain, confirm it before applying a directional rule.",
        "एक जगह और उसकी मापी हुई दिशा बताइए। जैसे “कमरा: प्रवेश; दिशा: पूर्व।” दिशा पक्की होने तक उस पर आधारित नियम न लगाएँ।",
        "Ek jagah aur measured direction batayein, jaise “Room: entrance; Facing: east.” Direction unclear ho to pehle confirm karein."]);
    }
    const tip: LocalLanguage = id === "ai-vastu-nisha"
      ? ["Try a reversible furniture change and compare access and glare before and after.", "फर्नीचर की जगह बदलकर आवागमन और चकाचौंध की तुलना करें।", "Furniture ki jagah badal kar access aur glare compare karein."]
      : id === "ai-vastu-pratap"
        ? ["Compare the room’s purpose with its daily use. A temple layout is not a rule for a home.", "कमरे के उद्देश्य और रोज़ के उपयोग की तुलना करें। मंदिर की योजना घर का नियम नहीं है।", "Room ka daily use dekhein. Temple layout ghar ka rule nahi hai."]
        : ["Keep the entrance and circulation clear. Orientation does not override access, exits or ventilation.", "प्रवेश और रास्ता खुला रखें। दिशा, निकास और हवा की ज़रूरतों से ऊपर नहीं है।", "Entrance aur raasta clear rakhein. Direction access, exits aur ventilation se upar nahi."];
    const context: LocalLanguage = direction.includes("east")
      ? ["An east-facing opening can receive earlier daylight if unobstructed.", "खुली पूर्व दिशा से सुबह की रोशनी आ सकती है।", "East-facing opening se subah ki roshni aa sakti hai."]
      : direction.includes("west")
        ? ["A west-facing opening may benefit from removable shade if afternoon glare is a problem.", "पश्चिम दिशा की तेज़ दोपहर की रोशनी के लिए हटाई जा सकने वाली छाया देखें।", "West side par afternoon glare ho to removable shade try karein."]
        : ["Check actual daylight and airflow at the times you use the room.", "कमरा इस्तेमाल करते समय वास्तविक रोशनी और हवा जाँचें।", "Room use karte waqt actual light aur airflow check karein."];
    return section + t(["Using the facing you supplied: ", "आपकी बताई दिशा: ", "Aapki batayi direction: "]) + direction + ". "
      + t(context) + " " + t(tip) + " " + t(["I have not measured the site or inspected a plan.",
        "मैंने जगह नहीं मापी और नक्शा नहीं देखा।", "Maine site measure ya plan inspect nahi kiya."]);
  }
  const next = request.text === "follow-up";
  const act = id === "ai-psych-alexander" || /\b(?:act|defusion)\b/iu.test(input);
  const psychology = id.startsWith("ai-psych-");
  const breath = /\b(?:breath|breathing|saans)\b|श्वास|साँस/iu.test(input);
  // A meditation request gets a guided meditation with a time shape, not the three-step grounding drill (BUG-016).
  const meditation = !psychology && /\bmeditat\w*|\bdhyan\b|ध्यान/iu.test(input);
  const minutes = Number(/\b(\d{1,2})[ -]?min/iu.exec(input)?.[1] ?? (/\bfive[ -]min/iu.test(input) ? 5 : /\bten[ -]min/iu.test(input) ? 10 : 0));
  const exercise: LocalLanguage = next
    ? ["Choose one small action that fits your values. You can stop the exercise or return attention to the room if it feels uncomfortable.",
      "अपने मूल्यों के अनुरूप एक छोटा कदम चुनें। असहज लगे तो अभ्यास रोककर कमरे पर ध्यान दें।",
      "Apni values ke hisaab se ek chhota step chunein. Uncomfortable ho to rukkar room par dhyan dein."]
    : psychology && !breath && !/grounding|ग्राउंडिंग/iu.test(input)
      ? act
        ? ["1. Notice a thought. 2. Try “I’m noticing the thought that…” to name it. 3. Pick one small action in line with a value you choose.",
          "1. एक विचार पहचानें। 2. कहें “मेरे मन में यह विचार आ रहा है कि…”। 3. अपने मूल्य से जुड़ा एक छोटा कदम चुनें।",
          "1. Ek thought notice karein. 2. Kahein “Mujhe yeh thought aa raha hai ki…”. 3. Apni value se juda chhota step chunein."]
        : ["1. Separate what happened from what you assumed. 2. Note one piece of evidence for and against the thought. 3. Find a more balanced interpretation.",
          "1. घटना और अनुमान अलग लिखें। 2. विचार के पक्ष और विपक्ष में एक तथ्य देखें। 3. एक संतुलित व्याख्या आज़माएँ।",
          "1. Jo hua aur jo assume kiya use alag likhein. 2. Thought ke paksh aur vipaksh mein ek fact dekhein. 3. Balanced interpretation try karein."]
      : meditation
        ? [`A ${minutes > 1 && minutes <= 30 ? minutes + "-minute" : "five-minute"} meditation; give each step about ${minutes > 5 && minutes <= 30 ? "a fifth of the time" : "a minute"}. 1. Sit or lie comfortably and let your eyes close or rest on one spot. 2. Notice your breath as it is, without changing it. 3. Move your attention slowly from your head to your feet, letting any tension soften. 4. Listen to the sounds around you, near and far, without naming them. 5. Feel the support beneath you, take one fuller breath if that is comfortable, and open your eyes when you are ready. If your mind wanders, return gently to the step you are on.`,
          `${minutes > 1 && minutes <= 30 ? minutes : 5} मिनट का ध्यान; हर चरण को लगभग ${minutes > 5 && minutes <= 30 ? "समय का पाँचवाँ हिस्सा" : "एक मिनट"} दें। 1. आराम से बैठें या लेटें, आँखें बंद करें या एक जगह टिकाएँ। 2. साँस को जैसी है वैसी महसूस करें, बदलें नहीं। 3. ध्यान को धीरे-धीरे सिर से पैरों तक ले जाएँ और तनाव को ढीला होने दें। 4. आसपास की पास और दूर की आवाज़ें सुनें, उन्हें नाम दिए बिना। 5. नीचे के सहारे को महसूस करें, सहज लगे तो एक गहरी साँस लें और तैयार होने पर आँखें खोलें। मन भटके तो धीरे से उसी चरण पर लौटें।`,
          `${minutes > 1 && minutes <= 30 ? minutes : 5} minute ka meditation; har step ko lagbhag ${minutes > 5 && minutes <= 30 ? "samay ka paanchva hissa" : "ek minute"} dein. 1. Aaram se baithein ya letein, aankhen band karein ya ek jagah tikayein. 2. Saans ko jaisi hai waisi notice karein, badlein nahi. 3. Dhyan ko dheere-dheere sir se pairon tak le jaayein aur tension ko dheela hone dein. 4. Aas-paas ki paas aur door ki awaazein sunein, unhe naam diye bina. 5. Neeche ke sahare ko mehsoos karein, comfortable lage to ek gehri saans lein aur taiyar hone par aankhen kholein. Mann bhatke to aaram se usi step par lautein.`]
      : breath
        ? ["1. Sit comfortably. 2. Let your breath move at its usual pace. 3. Bring attention back to your feet. Stop if you feel dizzy or uncomfortable.",
          "1. आराम से बैठें। 2. साँस को सामान्य चलने दें। 3. पैरों पर ध्यान लौटाएँ। चक्कर या असहजता हो तो रुकें।",
          "1. Aaram se baith jaayein. 2. Saans normal rakhein. 3. Pairon par dhyan laayen. Chakkar ya discomfort par ruk jaayein."]
        : ["1. Notice the support beneath your feet or chair. 2. Name a nearby sound or colour. 3. If your attention wanders, return gently. You can keep your eyes open.",
          "1. पैरों या कुर्सी का सहारा महसूस करें। 2. पास की आवाज़ या रंग पहचानें। 3. ध्यान भटके तो धीरे से लौटाएँ। आँखें खुली रख सकते हैं।",
          "1. Pairon ya chair ka sahara notice karein. 2. Paas ki awaaz ya rang ka naam lein. 3. Dhyan bhatke to aaram se lautayein. Aankhen khuli rakh sakte hain."];
  const situation: LocalLanguage | undefined = /\b(?:presentation|team meeting|speak up|public speaking)\b|प्रस्तुति|मीटिंग/iu.test(input)
    ? ["For the meeting or presentation, rehearse your first sentence once. Keep one cue on a note so you have somewhere to return if your mind goes blank.",
      "मीटिंग या प्रस्तुति के लिए अपना पहला वाक्य एक बार बोलकर देखें। ध्यान भटके तो लौटने के लिए एक संकेत लिखकर रखें।",
      "Meeting ya presentation ke liye pehla sentence ek baar bolkar dekhein. Dhyan bhatke to lautne ke liye ek cue likh lein."]
    : /\b(?:argument|disagreement|conflict with|difficult conversation)\b|बहस|असहमति/iu.test(input)
      ? ["Before the conversation, name one thing you want the other person to understand and make one specific request they can respond to.",
        "बातचीत से पहले तय करें कि आप कौन सी एक बात समझाना चाहते हैं और कौन सा एक स्पष्ट अनुरोध कर सकते हैं।",
        "Baat se pehle sochein ki ek kaunsi baat samjhani hai aur kaunsi clear request kar sakte hain."]
      : /\b(?:overwhelm(?:ed|ing)?|too much to do|too many tasks)\b|बहुत सारे काम/iu.test(input)
        ? ["Pick one task that takes under five minutes. Do that single step and then reassess what's urgent.",
          "पाँच मिनट से कम का एक काम चुनें। उसे करने के बाद देखें कि किस काम की जल्दी है।",
          "Paanch minute se chhota ek kaam chunein. Use karke dekhein ki agla urgent kaam kya hai."]
        : undefined;
  return section + t(exercise) + (situation ? "\n\n" + t(situation) : "") + (PERSONAL_CUES[id] ? "\n\n" + t(PERSONAL_CUES[id]) : "")
    + "\n\n" + t(["This is optional, nonclinical self-reflection.", "यह वैकल्पिक, गैर-नैदानिक आत्मचिंतन है।", "Yeh optional, nonclinical reflection hai."]);
}
