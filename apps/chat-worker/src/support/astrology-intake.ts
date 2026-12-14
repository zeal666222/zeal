import { calendarDate } from "../domain/result";
import { redactBirthData } from "../chat-privacy";
import { shortTurnIntent } from "../conversation-memory";
import type { SeekerPatch, SeekerProfileRow } from "../seeker-profile";
import { extractBirthFields } from "./birth-data-detector";
import type { ConversationLanguage } from "./multilingual";
import { worldDeterministicText, type WorldLanguage } from "./world-languages";

const OFFER = /^(?:i (?:will|can|would like to|want to) (?:provide|share|give|enter) (?:my )?birth details|(?:main|mai) (?:apne )?(?:birth details|janm vivaran) (?:provide|share|de) kar? ?(?:deta|deti|doon|dunga|dungi)(?: hoon)?|मैं (?:अपने )?जन्म (?:विवरण|की जानकारी) (?:दे सकता हूँ|दे सकती हूँ|दे दूँगा|दे दूँगी|दे दूं))$/iu;
const UNKNOWN = /(?:\b(?:don['’]t know|do not know|not sure|unknown|pata nahi|maloom nahi|nahi pata)\b|पता नहीं|नहीं पता|मालूम नहीं)/iu;
const FIELD = /\b(?:birth\s*(?:time|place)|time of birth|place of birth|(?:when|where) i was born|tob|pob|jan[am]+m? (?:ka samay|ki jagah))\b|जन्म\s*(?:समय|स्थान)/iu;
const PLACE_LABEL = /\b(?:birth\s*place|place of birth|pob|born (?:in|at)|jan[am]+m? ki jagah)\b|जन्म\s*स्थान/iu;
const TIME_LABEL = /\b(?:birth\s*time|time of birth|tob|born at|jan[am]+m? ka samay)\b|जन्म\s*समय/iu;
const clean = (value: string) => value.normalize("NFKC").trim().replace(/[.!?।\s]+$/u, "");
export const offersBirthDetails = (value: string) => OFFER.test(clean(value));
export const unknownBirthField = (value: string) => FIELD.test(value) && UNKNOWN.test(value);
const BIRTH_ACK = /^(?:Personal details shared privately\.?|निजी विवरण साझा किया गया।?|Private details share kiye gaye\.?)$/u;
export const privateOnly = (value: string) => BIRTH_ACK.test(value.trim()) || !value.replace(/\[private\]|[\p{P}\s]/gu, "");

export function awaitingBirthDetails(turns: string[]) {
  for (const text of turns.slice(-8).reverse()) {
    if (offersBirthDetails(text)) return true;
    if (!privateOnly(text) && !redactBirthData(text).disclosed && !shortTurnIntent(text)) return false;
  }
  return false;
}

export function partialBirthDetails(value: string, redacted: { text: string; disclosed: boolean }, awaiting: boolean, profile?: SeekerProfileRow | null) {
  if (!awaiting || unknownBirthField(value)) return;
  const structured = redacted.disclosed && privateOnly(redacted.text);
  const possiblePlace = !profile?.pob && Boolean(profile?.dob && profile.tob) && !shortTurnIntent(value)
    && /^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,69}$/u.test(clean(value))
    && !/\b(?:tell|help|explain|job|career|want|need|know|batao|mujhe|nahi)\b/iu.test(value);
  const fields = extractBirthFields(value, !structured);
  if (!structured && !fields.placeName && !possiblePlace) return;
  const patch: SeekerPatch = {};
  if (fields.birthDate && calendarDate(fields.birthDate)) patch.dob = fields.birthDate;
  const standaloneTime = /^[\p{Nd}][\p{Nd}:\s.]*(?:[ap]\.?m\.?|baje|बजे)?$/iu.test(clean(value));
  if ((standaloneTime || TIME_LABEL.test(value)) && fields.birthTime && !fields.approximate
    && /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/u.test(fields.birthTime)) patch.tob = fields.birthTime;
  if ((!structured || PLACE_LABEL.test(value)) && fields.placeName && fields.placeCoords && fields.timezone) {
    patch.pob = fields.placeName;
    patch.latitude = fields.placeCoords.lat;
    patch.longitude = fields.placeCoords.lng;
    patch.timezone = fields.timezone;
  }
  return patch;
}

export function birthIntakeReply(profile: SeekerProfileRow | null | undefined, language: ConversationLanguage, reason: "offer" | "saved" | "unknown" | "unresolved" | "ready", western = false, worldLang?: WorldLanguage) {
  const locale = language === "hi" || language === "mixed" ? 1 : language === "en" ? 0 : 2;
  if (reason === "unknown") {
    const arr = western ? [
      "That's okay. An exact natal chart needs that detail, but we can continue with general guidance.",
      "कोई बात नहीं। सटीक जन्म चार्ट के लिए यह जानकारी चाहिए, लेकिन हम सामान्य मार्गदर्शन पर बात कर सकते हैं।",
      "Koi baat nahi. Exact natal chart ke liye yeh detail chahiye, lekin hum general guidance par baat kar sakte hain.",
    ] : [
      "That's okay. An exact chart needs that detail, but we can continue with general guidance.",
      "कोई बात नहीं। सटीक कुंडली के लिए यह जानकारी चाहिए, लेकिन हम सामान्य मार्गदर्शन पर बात कर सकते हैं।",
      "Koi baat nahi. Exact kundali ke liye yeh detail chahiye, lekin hum general guidance par baat kar sakte hain.",
    ];
    return worldLang ? worldDeterministicText("intake_unknown", worldLang, arr[0]!) : arr[locale]!;
  }
  if (reason === "ready") {
    const arr = western ? [
      "Your birth details are complete. You can view your Western tropical natal chart in the private chart panel.",
      "जन्म की जानकारी पूरी है। आप अपना पाश्चात्य जन्म चार्ट निजी चार्ट पैनल में देख सकते हैं।",
      "Birth details complete hain. Calculated natal chart private chart panel mein dekh sakte hain.",
    ] : [
      "Your birth details are complete. You can view the calculated chart in the private chart panel.",
      "जन्म की जानकारी पूरी है। आप गणना की गई कुंडली निजी कुंडली पैनल में देख सकते हैं।",
      "Birth details complete hain. Calculated kundali private chart panel mein dekh sakte hain.",
    ];
    return worldLang ? worldDeterministicText(western ? "intake_ready_western" : "intake_ready_vedic", worldLang, arr[0]!) : arr[locale]!;
  }
  if (worldLang) {
    if (reason === "offer") return worldDeterministicText("intake_start_offer", worldLang, "Thanks. The next step is to add your birth date, exact birth time, and birthplace in the private birth details form.");
    if (reason === "saved") return worldDeterministicText("intake_saved", worldLang, "Saved privately. Please add the remaining missing detail in the private birth details form.");
    return worldDeterministicText("intake_form", worldLang, "I couldn't verify the chart input. Please check or update your own details in the private birth details form.");
  }
  const fields = [
    !profile?.dob && ["birth date", "जन्म तिथि", "birth date"],
    !profile?.tob && ["exact birth time", "जन्म का सही समय", "exact birth time"],
    (!profile?.pob || profile.latitude == null || profile.longitude == null || !profile.timezone)
      && ["birthplace", "जन्म स्थान", "birthplace"],
  ].flatMap((field) => field ? [field[locale]!] : []);
  const and = [" and ", " और ", " aur "][locale]!;
  const next = fields.length > 1 ? fields.slice(0, -1).join(", ") + and + fields.at(-1) : fields[0];
  const plural = fields.length > 1;
  if (!next) return [
    "The details are saved, but I couldn't verify a chart. You can check the inputs in the private birth details form.",
    "जानकारी सेव है, लेकिन कुंडली की पुष्टि नहीं हो सकी। निजी जन्म विवरण फ़ॉर्म में जानकारी जाँच सकते हैं।",
    "Details save hain, lekin kundali verify nahi hui. Private birth details form mein inputs check kar sakte hain.",
  ][locale]!;
  const prefix = reason === "saved" ? ["Saved privately. ", "जानकारी निजी तौर पर सेव है। ", "Detail privately save ho gayi. "]
    : reason === "unresolved" ? ["I couldn't use that detail. ", "यह जानकारी इस्तेमाल नहीं हो सकी। ", "Yeh detail use nahi ho payi. "]
      : ["Thanks. ", "शुक्रिया। ", "Shukriya. "];
  // One sentence naming everything still missing, instead of one field per turn.
  return prefix[locale] + (plural ? [
    `I still need your ${next}. You can send them together here or add them in the private birth details form.`,
    `अभी ${next} चाहिए। इन्हें यहीं एक साथ भेजिए या निजी जन्म विवरण फ़ॉर्म में भरिए।`,
    `Abhi ${next} chahiye. Inhe yahin ek saath bhejiye ya private birth details form mein add kijiye.`,
  ] : [
    `I just need your ${next}. You can send it here or add it in the private birth details form.`,
    `बस ${next} चाहिए। इसे यहीं भेजिए या निजी जन्म विवरण फ़ॉर्म में भरिए।`,
    `Bas ${next} chahiye. Ise yahin bhejiye ya private birth details form mein add kijiye.`,
  ])[locale];
}
