import { intentForTradition, requestedTradition, usesPlacidusHouses } from "./chart-tradition";
import { GAZETTEER, normalizePlace } from "@zeal/astrology";
import type { Env } from "../env";
import { calendarDate } from "../domain/result";
import { readConsultantConsent, type SeekerPatch, type SeekerProfileRow } from "../seeker-profile";
import { extractBirthClockAndDate, extractBirthFields, extractBirthName, extractPlacePhrase } from "../support/birth-data-detector";
import { birthIntakeReply, offersBirthDetails } from "../support/astrology-intake";
import { ianaZoneFor } from "./geo-timezone";
import { CHART_BASIS, conceptQuestion, interpretationIntent, isPlanetName, mentionsTransit, type InterpretationIntent } from "./interpretation-intent";
import { declinesChart, declinesDetails, divisionScope, thirdPartyBirthSubject, thirdPartyDetailsRequest, valueFreeReference, MAKE_CHART_VERB, MAKE_CHART_VERB_HI, DO_FOR_ME_VERB, DO_FOR_ME_VERB_HI } from "./turn-intent";
import { redactBirthData } from "../chat-privacy";
import type { ConversationLanguage } from "../support/multilingual";
import { worldDeterministicText, type WorldLanguage } from "../support/world-languages";

export function privateKundaliEnabled(env: Env, consultantId: string | null) {
  return env.AI_CHAT_PRIVATE_KUNDALI === "priya-v1" && consultantId === "ai-astro-priya";
}

/** Birth-data ingestion is for astrology rooms. Vedic calculation is a separate grant. */
export function sharedAstrologyProfile(env: Env, category: string | null | undefined) {
  return env.AI_CHAT_SHARED_PROFILE === "v1" && category === "ASTROLOGER";
}
// Arjun uses the same verified Parashari (Lahiri sidereal) engine for D1/D9; KP and Nadi stay unavailable.
const VEDIC_PROFILE_TOOLS = new Set(["ai-astro-priya", "ai-astro-devika", "ai-astro-rohan", "ai-astro-swati", "ai-astro-arjun"]);
export const hasVedicCalculator = (id: string) => VEDIC_PROFILE_TOOLS.has(id);
// Tropical natal chart for Western-based traditions. Carlos (eclipse cycles), Hans (cosmobiology) and
// Fatima (Arabic astrology) get the same verified chart; midpoints, dials, lots and manzils are not computed.
const WESTERN_PROFILE_TOOLS = new Set(["ai-astro-ananya", "ai-astro-emma", "ai-astro-isabel", "ai-astro-kenji",
  "ai-astro-carlos", "ai-astro-hans", "ai-astro-fatima"]);
export const privateToolkitEnabled = (env: Env) => env.AI_CHART_INTERPRETATION_MODE === "local-v1";
export const hasWesternPrivateChartTool = (env: Env, id: string) => privateToolkitEnabled(env) && WESTERN_PROFILE_TOOLS.has(id);
export function hasPrivateChartTool(env: Env, id: string, category: string | null | undefined) {
  return privateKundaliEnabled(env, id) || (sharedAstrologyProfile(env, category)
    && (hasVedicCalculator(id) || hasWesternPrivateChartTool(env, id)));
}
// Saved birth details are used only with an explicit authorization (1): onboarding submission after its disclosure,
// the one-time profile authorization card, the private form, or details the seeker types in chat. A legacy profile
// with no recorded choice (null) is never treated as authorized, and an explicit refusal (0) always withholds them.
// The Priya pilot follows the same rule: her chat intake records the authorization like every other consultant's.
export function canUsePrivateChart(env: Env, id: string, category: string | null | undefined, profile: SeekerProfileRow | null) {
  return profile?.consultant_consent === 1 && hasPrivateChartTool(env, id, category);
}

export function profileOnlyReply(language: ConversationLanguage, reason: "unsupported" | "start" | "saved" | "available", worldLang?: WorldLanguage) {
  const localized = {
    unsupported: ["This consultant does not offer Vedic D1 or D9 calculations. You can manage your private birth profile separately.",
      "इस सलाहकार के पास वैदिक D1 या D9 गणना की सुविधा नहीं है। निजी जन्म प्रोफ़ाइल अलग से संपादित कर सकते हैं।",
      "Yeh consultant Vedic D1 ya D9 calculate nahi karta. Apni private birth profile alag se edit kar sakte hain."],
    start: ["For your private profile, you can share your own birth date, time and city, or use the private form. What you share here can be used by eligible consultants.",
      "निजी प्रोफ़ाइल के लिए अपनी जन्म तिथि, समय और शहर बताइए या निजी फ़ॉर्म इस्तेमाल कीजिए। आपके दिए हुए विवरण योग्य सलाहकार इस्तेमाल कर सकेंगे।",
      "Private profile ke liye apni janm tithi, samay aur shehar bata sakte hain. Eligible consultants ye details use kar sakenge."],
    saved: ["Your details were saved to your private profile. You can edit them in the private form.",
      "आपके विवरण निजी प्रोफ़ाइल में सहेजे गए हैं। उन्हें निजी फ़ॉर्म में बदल सकते हैं।",
      "Aapki details private profile mein save ho gayi hain. Private form mein unhe badal sakte hain."],
    available: ["You can review or edit your saved details in the private birth profile form.",
      "सहेजे हुए विवरण निजी जन्म प्रोफ़ाइल फ़ॉर्म में देख या बदल सकते हैं।",
      "Saved details private birth profile form mein dekh ya badal sakte hain."],
  };
  const base = localized[reason][language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2]!;
  if (worldLang) {
    if (reason === "unsupported") return worldDeterministicText("profile_unsupported", worldLang, localized.unsupported[0]!);
    if (reason === "saved") return worldDeterministicText("profile_saved", worldLang, localized.saved[0]!);
    if (reason === "start") return worldDeterministicText("intake_start_offer", worldLang, localized.start[0]!);
    return worldDeterministicText("profile_saved", worldLang, localized.available[0]!);
  }
  return base;
}

export type IntakeMode = "pending" | "ready";
type PendingPlaceLookup = { id: string; query: string; allowCorrection: boolean };
export type IntakeState = {
  mode: IntakeMode;
  expiresAt: number;
  revision?: number;
  interpretation?: InterpretationIntent;
  placeLookup?: PendingPlaceLookup;
  /** GeoNames options offered for an ambiguous birthplace; a numbered reply picks one. */
  placeOptions?: PlaceOption[];
};
export type PlaceOption = { pob: string; latitude: number; longitude: number; timezone: string };
const INTAKE_TTL = 30 * 60_000;

// Private Worker-to-room binding. Room membership is checked before calling it.
export async function roomKundaliIntake(env: Env, room: string, user: string, mode?: IntakeMode | null,
  interpretation?: InterpretationIntent, revision?: number,
  lookup?: { placeLookup?: PendingPlaceLookup; consumeLookup?: string; expectedLookup?: string; placeOptions?: PlaceOption[] }) {
  const stub = env.CHAT_ROOM.get(env.CHAT_ROOM.idFromName(room));
  const response = await stub.fetch(new Request("https://room/kundali-intake", {
    method: "POST",
    body: JSON.stringify({ user, mode, interpretation, revision, ...lookup }),
  }));
  if (!response.ok) throw new Error("Private intake state unavailable");
  return response.json<IntakeState | null>();
}

/** This room's stored consent decision for the seeker's saved birth profile: true while a refusal is in force. */
export type RoomChartConsent = {
  refused: boolean;
  /** A profile-wide withdrawal here was just lifted because the profile is consented again. */
  lifted?: true;
  /** true only when the room answered: a reply never says a change was recorded unless the room stored it. */
  saved: boolean;
  /** The room's consent version (it only grows); -1 when the room could not be read. */
  version: number;
  /** false: a grant the room did not apply (stale, or unversioned and not yet confirmed). */
  applied: boolean;
  /** When the current refusal was recorded (ms), if known. Provider history keeps no consultant reply from before it. */
  refusedAt?: number;
};
// The seeker's chart-consent decision for this room (BUG-001; rules in chart-consent-state). Fails closed: when the
// room cannot answer, the turn continues as refused, so no saved profile is read and no chart is calculated.
async function postRoomConsent(env: Env, room: string, body: Record<string, unknown>) {
  const stub = env.CHAT_ROOM.get(env.CHAT_ROOM.idFromName(room));
  const response = await stub.fetch(new Request("https://room/chart-consent", { method: "POST", body: JSON.stringify(body) }));
  if (!response.ok) throw new Error("status " + response.status);
  const state = await response.json<{ refused?: unknown; version?: unknown; applied?: unknown; refusedAt?: unknown; global?: unknown }>();
  if (typeof state.refused !== "boolean") throw new Error("malformed consent state");
  return state as { refused: boolean; version?: unknown; applied?: unknown; refusedAt?: unknown; global?: unknown };
}

export async function roomChartConsentState(env: Env, room: string, user: string,
  action: "get" | "refuse" | "grant" = "get", expectedVersion?: number, confirm = false): Promise<RoomChartConsent> {
  try {
    const body = await postRoomConsent(env, room, { user, action,
      ...(action === "grant" && expectedVersion !== undefined ? { expectedVersion } : {}), ...(action === "grant" && confirm ? { confirm: true } : {}) });
    const version = Number.isSafeInteger(body.version) ? body.version as number : 0;
    // A profile-wide withdrawal made here, granted again since (in another room, the Allow card or the private form):
    // the room follows the profile. Only the consent value is read; a room-only refusal is never lifted this way.
    if (body.refused && body.global === true && action !== "refuse" && await readConsultantConsent(env, user).catch(() => null) === 1) {
      const lifted = await postRoomConsent(env, room, { user, action: "lift", expectedVersion: version }).catch(() => null);
      if (lifted && !lifted.refused) {
        return { refused: false, saved: true, version: Number.isSafeInteger(lifted.version) ? lifted.version as number : 0, applied: true, lifted: true };
      }
    }
    return { refused: body.refused, saved: true, version, applied: body.applied !== false,
      ...(typeof body.refusedAt === "number" ? { refusedAt: body.refusedAt } : {}) };
  } catch (error) {
    console.warn("Room chart consent unavailable; treating the room as refused", error instanceof Error ? error.message : "");
    return { refused: true, saved: false, version: -1, applied: false };
  }
}

/** Marks the room's refusal (the version just recorded) as a profile-wide withdrawal, once the profile holds it. */
export async function markRoomRefusalGlobal(env: Env, room: string, user: string, version: number) {
  await postRoomConsent(env, room, { user, action: "mark-global", expectedVersion: version }).catch(() => null);
}

export async function roomChartConsent(env: Env, room: string, user: string) {
  return (await roomChartConsentState(env, room, user)).refused;
}

const CHART = /\b(?:d\s*-?\s*[19]|navam(?:sha|sa|sh)|kundal[iy]|kundli|(?:birth|natal|rashi) chart)\b|कुंडली|कुण्डली|नवांश|नवमांश/iu;
const PERSONAL = /\b(?:my|mine|meri|mera|mere)\b|मेरी|मेरा|मेरे/iu;
// "Create D9 chart", "D9 chart banao": a request to make the chart is a request to see it (live, 30 Dec 2026).
const ACTION = new RegExp(String.raw`\b(?:calculate|analyse|analyze|analysis|show|read|create|make|generate|draw|build|dekho|dekhiye|batao|bataiye|${MAKE_CHART_VERB}|${DO_FOR_ME_VERB}|dikhao|dikhaiye|nikalo)\b|देखिए|दिखाइए|दिखाओ|बताइए|विश्लेषण|${MAKE_CHART_VERB_HI}|${DO_FOR_ME_VERB_HI}`, "iu");
const CHART_KIND = /\b(?:d\s*-?\s*[19]|navam(?:sha|sa|sh))\b|नवांश|नवमांश/iu;
// A pronoun alone ("uska kya significance hai?") can point back at the seeker's own planet; relations and names cannot.
const THIRD_PARTY_PRONOUN = /\b(?:his|her|their|uski|uska|unki|unka)\b|उसकी|उसका|उनकी|उनका/iu;
const PRONOUN_REFERS_BACK = /\b(?:his|her|their|its|uski|uska|unki|unka|iski|iska)\s+(?:(?:kya|what)\s+)?(?:significance|meaning|matlab|mahatva|mahattva|asar|effect|prabhav|result|phal|fal|role|impact|placement|position|sthiti)\b|(?:उसका|उसकी|इसका|इसकी)\s+(?:क्या\s+)?(?:मतलब|अर्थ|महत्व|महत्त्व|असर|प्रभाव|फल)/giu;
const OWN_CHART = /\b(?:my|meri|mera|mere)\s+(?:\S+\s+){0,2}(?:kundali|kundli|chart|horoscope|janam\s*patri)\b|(?:मेरी|मेरे|मेरा)\s+(?:\S+\s+){0,2}(?:कुंडली|कुण्डली|चार्ट)/iu;
const THIRD_PARTY = /\b(?:someone else|another person|third.party)\b|(?:\b(?:sister|brother|mother|father|friend|child|daughter|son|wife|husband|partner|cousin|client|behen|bahen|bhai|dost|bet[ai]|pati|patni|mummy|papa)\b)|(?:उसकी|उसका|उनकी|उनका|बहन|भाई|दोस्त|बेट[ाी]|पिता|माता|पत्नी|पति)/iu;
const OTHER_SUBJECT = /(?:^|[.!?]\s+)(?!i\b|main\b|mai\b)(?:[\p{L}\p{M}]+\s+){1,4}(?:was born|ka janam|ki kundali)\b|\b[\p{L}\p{M}]+(?:'s|’s)\s+(?:dob|birth|d9|kundali)\b/iu;
const FIELD_LABEL = /\b(?:d\.?o\.?b|tob|pob|time of birth|date of birth|place of birth|birth\s*(?:date|time|place|details)|jan[am]+m?\s+(?:ka\s+samay|ki\s+(?:jagah|tarikh|tareekh|tithi))|(?:i was )?born)\b|जन्म\s*(?:तिथि|तारीख|दिनांक|समय|स्थान|स्थल|विवरण)|पैदा/iu;
const LABELS = new RegExp(FIELD_LABEL.source, "giu");
const NAME_LABEL = /\b(?:my\s+name\s+is|mera\s+naam|name\s*[:=-])|मेरा\s+नाम/iu;
// "Using my saved birth details, explain…" points at the saved profile; it carries no field value.
const SAVED_DETAILS = /\b(?:(?:using|use|with|from|based on|according to)\s+)?(?:my\s+)?(?:saved|stored|existing|profile)\s+(?:birth\s*)?(?:details|profile|data)\b|(?:मेरे\s+)?सहेजे\s+(?:गए|हुए)\s+(?:जन्म\s+)?विवरण/giu;
const UNKNOWN = /\b(?:don't know|do not know|not sure|unknown|pata nahi|nahi pata)\b|पता नहीं|नहीं पता/iu;
const CANCEL = /^(?:cancel|stop|skip|forget|never mind|rehne do|रहने दो|रद्द करें)[.!।\s]*$/iu;
const FOLLOW_UP = /^(?:(?:please |(?:can|could|would) you )?(?:show|open|calculate|analy[sz]e|tell me about)(?: it| that| (?:the|my|this) chart)?(?: again| now)?|continue|go ahead|yes|haan|batao|phir dikhao|दिखाइए|बताइए|हाँ)[.!?।\s]*$/iu;
const GLUE = /\b(?:my|mera|meri|mere|is|at|in|on|to|and|ko|ka|ki|ke|se|par|pe|main|mai|hum|actually|update|change|correct|edit|fix|replace|jan[am]+m?|paida|hai|hain|mein|me|hua|hui|tha|thi|baje|subah|suvah|savere|bhor|morning|dopahar|shaam|sham|evening|raa?t|night|city|shehar|shahar|place|jagah|time|samay|date|tarikh|tareekh|tithi|please|pls)\b|(?:को|का|की|के|से|पर|मैं|जन्म|पैदा|है|था|थी|बजे|में|हुआ|हुई|सुबह|सवेरे|भोर|दोपहर|शाम|रात|शहर|जगह|समय|तारीख)/giu;
const SPACE = /^[\s,;:।.!?—-]+|[\s,;:।.!?—-]+$/gu;
const PLACE_SHAPE = /^[\p{L}\p{M}][\p{L}\p{M}\s,.'’-]{1,109}$/u;
const AMBIGUOUS_PLACE = /\b(?:or|ya|maybe|possibly|either)\b|(?<![\p{L}\p{M}])(?:या|शायद)(?![\p{L}\p{M}])/iu;
// While birthplace intake is pending, questions, feelings and acknowledgements are ordinary
// conversation, not place answers: they go to the consultant instead of the place prompt.
// "My nakshatra", "meri dasha", "my North Node": a possessive named chart object is a request for the seeker's own chart,
// even when phrased as a question. A planet or worry on its own ("Saturn is troubling me") stays conversation.
const OWN_CHART_OBJECT = /\b(?:my|meri|mera|mere)\s+(?:own\s+|current\s+|moon\s+)?(?:nakshatra|pada|mahadasha|antardasha|dasha|lagna|ascendant|rising(?:\s+sign)?|north\s+node|south\s+node|sun\s+sign|moon\s+sign|rashi|transits?|panchang|(?:sun|moon|mars|mercury|jupiter|venus|saturn|rahu|ketu|surya|chandra|mangal|budh|guru|shukra|shani)(?:\s+(?:placement|position|sign|house))?)\b|(?:मेरी|मेरा|मेरे)\s+(?:नक्षत्र|दशा|महादशा|लग्न|राशि|गोचर|सूर्य|चंद्र|मंगल|बुध|गुरु|शुक्र|शनि|राहु|केतु)/iu;
const CONVERSATIONAL = /\?|^(?:what|why|how|when|who|which|can|could|should|would|will|is|are|am|do|does|did|tell|explain|kya|kaise|kyun|kyon|kab|kaun|kitna)\b|\b(?:i am|i['’]m|i feel|worried|anxious|stressed|confused|career|job|marriage|love|relationship|health|money|finance|saturn|jupiter|mars|venus|mercury|rahu|ketu|shani|dasha|planet|thank(?:s| you)?|okay|ok|hmm+|sure|alright|accha|achha|theek|thik)\b|^(?:no|nahi|nahin|hello|hi|hey|namaste)[.!\s]*$|क्या|कैसे|क्यों|कब|चिंता|धन्यवाद|ठीक/iu;
// "What is my date of birth?" asks for saved values; it is not a request to (re)enter them.
// "What is one strong quality of mine from my name and date of birth?": a reading drawn from the details, not a request
// to see them (Amara live test, 28 Dec 2026).
const READING_FROM_DETAILS = /\b(?:qualit(?:y|ies)|strengths?|weakness(?:es)?|personality|traits?|talents?|khoobi(?:yan|yaan)?|khubi|numerology|life path|mulank|bhagyank|naamank)\b|गुण|खूबी|ताकत|ताक़त|स्वभाव|व्यक्तित्व|अंक/iu;
const RECALL = /\b(?:tell|show|give|remind|what(?:'s| is| are| was| were)|which|do you (?:know|have))\b[\s\S]{0,40}\b(?:my|mera|meri|mere)\b[\s\S]{0,30}(?:date of birth|d\.?o\.?b|birth\s*date|birthday|birth\s*place|place of birth|birth\s*time|time of birth|birth details|jan[am]+m?\s*(?:tithi|tarikh|tareekh|sthan|samay))|(?:मेरी|मेरा)\s*जन्म\s*(?:तिथि|तारीख|स्थान|समय|विवरण)/iu;
// A question about the seeker's own saved details, in any word order ("Mera birth time kya hai?",
// "Meri DOB kya thi?", "Mera janm kahan hua?", "Meri details batao"). Answered locally from the saved profile.
const RECALL_OWNER = /\b(?:my|mera|meri|mere|mujhe|main|mai)\b|\bwhere was i born\b|\bwhen was i born\b|(?:मेरा|मेरी|मेरे|मैं|मुझे)(?![\p{L}\p{M}])/iu;
const RECALL_ASK = /\b(?:what|when|where|which|tell|show|give|remind|share|confirm|kya|kab|kahan|kahaan|kaha|kaun|kitne|batao|bataiye|batayiye|bata\s*do|bata\s*dijiye|dikhao|dikhaiye|dekhna|yaad)\b|\?|(?:क्या|कब|कहाँ|कहां|बताओ|बताइए|बताइये|बता दो|दिखाओ|दिखाइए)/iu;
const RECALL_FIELDS: [RecallField, RegExp][] = [
  ["date", /\b(?:date of birth|d\.?o\.?b|birth\s*-?date|birthday|jan[am]+m?a?\s*(?:tithi|tarikh|tareekh|din|date)|when was i born|kab\s+(?:paida|janm|janam)\w*)\b|जन्म\s*(?:तिथि|तारीख|दिन)|कब\s*(?:पैदा|जन्म)/iu],
  ["time", /\b(?:birth\s*-?time|time of birth|jan[am]+m?a?\s*(?:samay|time|ka\s+(?:samay|time))|kitne\s+baje\s+(?:paida|janm|janam)\w*)\b|जन्म\s*(?:का\s*)?समय|कितने\s*बजे/iu],
  ["place", /\b(?:birth\s*-?place|place of birth|where was i born|jan[am]+m?a?\s*(?:sthan|sthaan|place|jagah|shahar)|(?:jan[am]+m?a?|paida)\s+kaha+n?\s+(?:hua|hui|huaa)|kaha+n?\s+(?:paida|janm|janam)\w*)\b|जन्म\s*(?:स्थान|कहाँ|कहां)|कहाँ\s*(?:पैदा|जन्म)|कहां\s*(?:पैदा|जन्म)/iu],
  ["all", /\b(?:birth\s+details|(?:my|meri|mere|saved)\s+(?:details|detail|profile|jaankari|jankari|information|info)|janm\s*vivaran)\b|जन्म\s*विवरण|(?:मेरी|मेरा)\s*(?:डिटेल्स|जानकारी|प्रोफ़ाइल|प्रोफाइल)/iu],
];
// Changing the details, or using them for a reading ("using my saved birth details, explain my Sun sign"), is not recall.
const RECALL_NOT = /\b(?:update|change|correct|wrong|galat|badal|badlo|save|add|kar\s*do|kar\s*dijiye|hata|delete|remove|using|use|based on|according to|hisaab|hisab|anusaar|sun|moon|rising|ascendant|lagna|signs?|planets?|personality|strengths?|qualit(?:y|ies)|khoobi|khubi|gun|traits?|talents?|numerology|ank|mulank|bhagyank|weakness(?:es)?|career|reading|horoscope|predict\w*|nakshatra|dasha|houses?|bhav|rashi|chart|marriage|future)\b|बदल|सुधार|हटा|गलत|लग्न|राशि|ग्रह|दशा|भविष्य|अनुसार|हिसाब/iu;
export type RecallField = "date" | "time" | "place" | "all";
export function recallField(text: string): RecallField | undefined {
  if (!RECALL_OWNER.test(text) || !RECALL_ASK.test(text) || RECALL_NOT.test(text) || CHART.test(text)) return undefined;
  const fields = RECALL_FIELDS.filter(([, pattern]) => pattern.test(text)).map(([field]) => field);
  return fields.length === 1 ? fields[0] : fields.length ? "all" : undefined;
}
/** A question about the seeker's own saved birth details, for consultants outside the chart intake. */
export function savedDetailsQuestion(text: string): RecallField | undefined {
  const intake = classifyPrivateIntake(text, null, false);
  return intake?.kind === "recall" ? intake.field : undefined;
}
// "What is my DOB and birthplace? Also, would software engineering suit me?" — a saved-detail question combined with
// another request. The detail part is answered locally; only the rest goes on through the normal routing.
const SENTENCES = /(?<=[?!.।])\s+|\n+/u;
const CLAUSES = /\s*,?\s+(?:and also|and then|and|also|plus|aur|aur phir|saath hi|sath hi|और|साथ ही)\s+(?=\S)/iu;
const recallOf = (part: string) => {
  const intake = classifyPrivateIntake(part, null, false);
  return intake?.kind === "recall" ? intake.field : undefined;
};
export function splitSavedDetails(text: string): { field: RecallField; rest: string } | undefined {
  if (declinesDetails(text) || thirdPartyDetailsRequest(text)) return;
  const fields = new Set<RecallField>();
  const rest: string[] = [];
  for (const sentence of text.normalize("NFKC").split(SENTENCES).map((part) => part.trim()).filter(Boolean)) {
    // "Meri DOB kya hai aur aaj ka din kaisa rahega?": a detail question joined to a substantive second request.
    const [first, ...others] = sentence.split(CLAUSES);
    const tail = others.length ? sentence.slice(sentence.indexOf(others[0]!)) : "";
    const lead = tail.split(/\s+/u).length >= 3 && !recallOf(tail) ? recallOf(first!) : undefined;
    if (lead) { fields.add(lead); rest.push(tail); continue; }
    const whole = recallOf(sentence);
    if (whole) fields.add(whole);
    else rest.push(sentence);
  }
  // "Meri DOB kya hai? Aur birth time?" — a short follow-on that only names another field is part of the same question.
  const short = rest.length === 1 && rest[0]!.split(/\s+/u).length <= 4 ? rest[0]! : "";
  const extra: RecallField | undefined = !short ? undefined
    : RECALL_FIELDS.find(([, pattern]) => pattern.test(short))?.[0]
      ?? (/\b(?:birth\s*time|time|samay)\b|समय/iu.test(short) ? "time" : /\b(?:birth\s*place|place|jagah|sthan)\b|स्थान/iu.test(short) ? "place"
        : /\b(?:birth\s*date|dob|date|tithi|tarikh)\b|तिथि|तारीख/iu.test(short) ? "date" : undefined);
  if (extra) { fields.add(extra); rest.length = 0; }
  if (!fields.size || !rest.length) return undefined;
  const remainder = rest.join(" ").trim();
  if (!/[\p{L}\p{N}]{2,}[\s\S]*[\p{L}\p{N}]{2,}/u.test(remainder)) return undefined;
  return { field: fields.size === 1 ? [...fields][0]! : "all", rest: remainder };
}
const PLACE_CHOICE = /^\s*(?:#|no\.?\s*|option\s*)?([1-4])\s*[.)]?\s*$/iu;
const PLACE_REJECT = /\b(?:or|ya|maybe|possibly|either|tell|explain|show|career|want|need|please)\b|(?<![\p{L}\p{M}])(?:या|शायद)(?![\p{L}\p{M}])/iu;

export function resolveIntakePlace(value: string) {
  const city = value.replace(/प्रयागराज|इलाहाबाद/gu, "prayagraj").replace(/दिल्ली/gu, "delhi").replace(/भारत/gu, "India");
  const parts = city.split(",").map(normalizePlace).filter(Boolean);
  if (!parts.length) return null;
  const matches = GAZETTEER.filter(({ names, country }) =>
    names.some((name) => {
      const alias = normalizePlace(name);
      const normCountry = normalizePlace(country);
      return (parts.length === 1 && (parts[0] === alias || parts[0] === alias + " " + normCountry))
        || (parts.length >= 2 && parts[0] === alias && (parts.at(-1) === normCountry || parts.length === 2));
    }));
  if (matches.length !== 1) return null;
  const [place] = matches;
  const name = place!.names[0]!.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  return { pob: name, latitude: place!.lat, longitude: place!.lng, timezone: place!.tz };
}

const geocodeCache = new Map<string, { value: { pob: string; latitude: number; longitude: number; timezone: string } | null; at: number }>();
const GEOCODE_TTL_MS = 24 * 60 * 60 * 1000;

const GEOCODE_QUERY = /^[\p{L}\p{M}][\p{L}\p{M} ,.'’-]{1,79}$/u;

export function geocodingQuery(value: string, env?: Pick<Env, "AI_CHAT_GEOCODER">) {
  if (env?.AI_CHAT_GEOCODER !== "online") return null;
  const query = value.normalize("NFKC").replace(/\s+/gu, " ").trim();
  return GEOCODE_QUERY.test(query) && query.split(" ").length <= 6 && normalizePlace(query).length >= 2
    && !AMBIGUOUS_PLACE.test(query) ? query : null;
}

export function birthplaceLookupDecision(text: string, pending: boolean) {
  const answer = text.normalize("NFKC").trim().replace(/[.!?।]+$/u, "").trim();
  if (/^(?:withdraw|revoke|cancel|stop) (?:(?:my|the) )?(?:birthplace lookup|location lookup|geocoding)(?: (?:consent|permission))?$/iu.test(answer)
    || /^(?:no,? |please )?(?:don['’]t|do not) (?:look (?:it|my birthplace) up|look up (?:my birthplace|the (?:city|place))|share my birthplace)$/iu.test(answer)) return "withdraw";
  if (!pending) return undefined;
  if (/^(?:i )?(?:withdraw|revoke) my (?:consent|permission)$/iu.test(answer)) return "withdraw";
  if (/^(?:no(?:,? thanks|,? thank you)?|nope|i (?:don['’]t|do not) consent|nahi|nahin|नहीं|नहीं धन्यवाद)$/iu.test(answer)) return "deny";
  if (/^(?:(?:yes|haan|han|हाँ|हां)(?:[, ]+(?:please|go ahead|(?:you can )?look it up|look up my birthplace))?|go ahead|i (?:agree|consent)|(?:please )?look (?:it|my birthplace) up)$/iu.test(answer)) return "approve";
  return undefined;
}

const LOOKUP_REPLIES = {
  ask: [
    "May I send just your birth city to an external map service to find its location? You can say yes or no.",
    "क्या मैं जगह ढूँढने के लिए सिर्फ़ आपका जन्म शहर किसी बाहरी नक्शा सेवा को भेजूँ? हाँ या नहीं कह सकते हैं।",
    "Kya jagah dhoondhne ke liye sirf aapka janm shehar ek external map service ko bheja ja sakta hai? Haan ya nahi keh sakte hain.",
  ],
  stopped: [
    "Any pending birthplace lookup is cancelled. You can choose a birthplace in your private birth details form.",
    "जन्म स्थान की कोई लंबित खोज रद्द कर दी गई है। निजी जन्म विवरण फ़ॉर्म में जन्म स्थान चुन सकते हैं।",
    "Birthplace ki pending lookup cancel ho gayi hai. Private birth details form mein janm sthan chun sakte hain.",
  ],
  waiting: [
    "I’m waiting for your yes or no about the birthplace lookup.",
    "जन्म स्थान की खोज के लिए आपके हाँ या नहीं का इंतज़ार है।",
    "Birthplace lookup ke liye aapki haan ya nahi ka intezar hai.",
  ],
};

export function birthplaceLookupReply(language: ConversationLanguage, kind: keyof typeof LOOKUP_REPLIES) {
  return LOOKUP_REPLIES[kind][language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2]!;
}

const PLACE_ECHO = /^(?:Your saved birth details|आपके सहेजे गए जन्म विवरण|Aapki saved birth details|Birthplace: |जन्म स्थान: |Janm sthan: |I found more than one place|इस नाम की एक से ज़्यादा जगहें|Is naam ki ek se zyada jagah)/u;

export function isBirthplaceLookupReply(text: string) {
  return PLACE_ECHO.test(text) || Object.values(LOOKUP_REPLIES).some((replies) => replies.includes(text));
}

/**
 * Online geocoding is opt-in (AI_CHAT_GEOCODER = "online") and needs the seeker's explicit
 * one-time lookup consent. Only the extracted place phrase is sent; timezones come from the
 * country (or a nearby known city), never from a longitude band.
 */
export async function resolveIntakePlaceWithGeocoder(value: string, env?: Pick<Env, "AI_CHAT_GEOCODER">,
  options: { consent?: boolean } = {}) {
  const offlineHit = resolveIntakePlace(value);
  if (offlineHit) return offlineHit;
  if (options.consent !== true) return null;
  const query = geocodingQuery(value, env);
  if (!query) return null;
  const key = normalizePlace(query);
  const cached = geocodeCache.get(key);
  if (cached && Date.now() - cached.at < GEOCODE_TTL_MS) return cached.value;

  type Resolved = { pob: string; latitude: number; longitude: number; timezone: string };
  const fetchJson = async <T>(url: string, headers: Record<string, string>) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(url, { signal: controller.signal, headers, redirect: "manual" });
      return res.ok ? await res.json() as T : null;
    } finally {
      clearTimeout(timer);
    }
  };
  const build = (lat: number, lng: number, labels: (string | undefined)[], code?: string, country?: string): Resolved | null => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    const timezone = ianaZoneFor(code, country, lat, lng);
    if (!timezone) return null;
    const pob = [...new Set(labels.filter((label): label is string => Boolean(label)))].join(", ") || query;
    return { pob: pob.slice(0, 120), latitude: lat, longitude: lng, timezone };
  };

  let resolved: Resolved | null = null;
  let upstreamChecked = false;
  try {
    const json = await fetchJson<Array<{ lat: string; lon: string; display_name?: string;
      address?: { city?: string; town?: string; village?: string; state_district?: string; state?: string; country?: string; country_code?: string } }>>(
      "https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&accept-language=en&q=" + encodeURIComponent(query),
      { "User-Agent": "Zeal-Astro/1.0 (contact: zealer.co.in)", Accept: "application/json" });
    if (json) {
      upstreamChecked = true;
      const top = json[0];
      const address = top?.address;
      if (top) resolved = build(Number(top.lat), Number(top.lon), [address?.city || address?.town || address?.village
        || address?.state_district || top.display_name?.split(",")[0]?.trim(), address?.state, address?.country],
        address?.country_code, address?.country);
    }
  } catch {
    resolved = null;
  }
  if (!resolved) {
    try {
      const json = await fetchJson<{ features?: Array<{ geometry?: { coordinates?: [number, number] };
        properties?: { name?: string; city?: string; state?: string; country?: string; countrycode?: string } }> }>(
        "https://photon.komoot.io/api/?limit=1&lang=en&q=" + encodeURIComponent(query), { Accept: "application/json" });
      if (json) {
        upstreamChecked = true;
        const top = json.features?.[0];
        const props = top?.properties ?? {};
        const coords = top?.geometry?.coordinates;
        if (top) resolved = build(Number(coords?.[1]), Number(coords?.[0]), [props.city || props.name, props.state, props.country],
          props.countrycode, props.country);
      }
    } catch {
      resolved = null;
    }
  }
  if (upstreamChecked) geocodeCache.set(key, { value: resolved, at: Date.now() });
  return resolved;
}

const CORRECTION = /\b(?:update|change|correct|edit|fix|actually|replace)\b|बदल|सुधार|badlo|sahi karo/iu;

// Conversational corrections the existing "update my birth time to …" path already handles, in the forms customers
// type: "Mera birth time 10 AM nahi, 11 AM hai", "My birth time is 11 AM, not 10 AM", "Birth time 11:30 AM kar do".
const CORRECTION_FIELDS = [
  ["birth time", /\b(?:birth\s*time|time\s+of\s+birth|tob|jan[am]+m?\s*(?:ka\s*)?samay|samay|time)\b|जन्म\s*(?:का\s*)?समय|समय/iu],
  ["birth date", /\b(?:birth\s*date|date\s+of\s+birth|d\.?o\.?b|birthday|jan[am]+m?\s*(?:ki\s*)?(?:tarikh|tareekh|tithi)|date|tarikh|tareekh)\b|जन्म\s*(?:तिथि|तारीख)|तारीख/iu],
  ["birthplace", /\b(?:birth\s*place|place\s+of\s+birth|pob|jan[am]+m?\s*(?:ka\s*)?sthan|jagah|city|shehar)\b|जन्म\s*स्थान|शहर/iu],
] as const;
const HI_NEGATION = /^(.*?\S)\s*[,;]?\s+(?:nahi|nahin|nhi|नहीं)\s*[,;:-]?\s*(?:balki\s+|बल्कि\s+|sahi\s+(?:wala\s+)?|सही\s+)?(.+?)\s*(?:hai|he|h|है)?[.!।\s]*$/iu;
const EN_NOT_BUT = /^(.*?)\bnot\s+(.+?)\s*[,;]?\s+(?:but|it(?:'s| is)|actually)\s+(.+?)[.!\s]*$/iu;
const EN_NOT = /^(.+?)\s*[,;]\s*not\s+(.+?)[.!\s]*$/iu;
const MAKE_IT = /^(.+?)\s+(?:kar\s*do|kardo|kar\s+dijiye|kar\s+dein|kariye|badal\s*do|change\s+(?:karo|kar\s+do|kariye)|set\s+(?:karo|kar\s+do))[.!।\s]*$/iu;
function correctionValue(field: string, value: string) {
  const tokens = extractBirthClockAndDate(value);
  if (field === "birth time") return tokens.clocks.length === 1 && !tokens.dates.length ? value : undefined;
  if (field === "birth date") return tokens.dates.length === 1 && !tokens.clocks.length ? value : undefined;
  return !tokens.clocks.length && !tokens.dates.length && /^[\p{L}\p{M}][\p{L}\p{M} ,.'-]{1,80}$/u.test(value.trim()) ? value : undefined;
}
const FIELD_WORDS = /\b(?:my|mera|meri|mere|is|was|ka|ki|ke|to|actually|correct|sahi)\b|मेरा|मेरी|मेरे|सही/giu;
const fieldValue = (field: string, text: string) => correctionValue(field, text
  .replace(CORRECTION_FIELDS.find(([name]) => name === field)![1], " ").replace(FIELD_WORDS, " ").replace(/\s+/gu, " ").trim());
/** Rewrites a conversational correction of one birth field as the canonical correction the intake parses. */
export function correctionRequest(text: string) {
  const normalized = text.normalize("NFKC").replace(/\p{Cf}/gu, "").trim();
  if (thirdPartyBirthSubject(normalized) || OTHER_SUBJECT.test(normalized)) return;
  // [text naming the field, replaced value (if stated), new value]
  const forms: [string, string | undefined, string][] = [];
  const notBut = EN_NOT_BUT.exec(normalized);
  if (notBut) forms.push([notBut[1]!, notBut[2]!, notBut[3]!]);
  const en = !notBut ? EN_NOT.exec(normalized) : null;
  if (en) forms.push([en[1]!, en[2]!, en[1]!]);
  const hi = HI_NEGATION.exec(normalized);
  if (hi) forms.push([hi[1]!, hi[1]!, hi[2]!]);
  const make = MAKE_IT.exec(normalized);
  if (make) forms.push([make[1]!, undefined, make[1]!]);
  for (const [context, previous, next] of forms) {
    // Without a label, two values of the same kind ("10 AM nahi, 11 AM") still name the field.
    const field = CORRECTION_FIELDS.find(([, label]) => label.test(context))?.[0]
      ?? (previous !== undefined ? (["birth time", "birth date"] as const)
        .find((name) => correctionValue(name, previous.trim()) && correctionValue(name, next.trim())) : undefined);
    if (!field) continue;
    const corrected = fieldValue(field, next);
    // Only a correction: a replaced value must be the same kind of field ("10 AM nahi, 11 AM hai").
    if (corrected && (previous === undefined || fieldValue(field, previous) !== undefined)) return field === "birthplace" ? `update my birthplace: ${corrected}` : `update my ${field} to ${corrected}`;
  }
  return undefined;
}

export function classifyPrivateIntake(text: string, state: IntakeState | null, redactedDisclosure: boolean, extended = false, isWestern = false,
  dualTradition = false, chartReady = false, bareTopic = true) {
  const base = text.normalize("NFKC").replace(/\p{Cf}/gu, "");
  // The redactor keeps any birth-detail phrase away from the provider. For routing, a phrase that names the saved
  // details without a value ("based on my birth details", "my birth details are saved") is not a disclosure.
  CHART_BASIS.lastIndex = 0;
  const disclosed = redactedDisclosure && redactBirthData(valueFreeReference(base.replace(CHART_BASIS, " "))).disclosed;
  const originalTokens = extractBirthClockAndDate(base);
  if ((thirdPartyBirthSubject(base) || OTHER_SUBJECT.test(base)) && (CORRECTION.test(base) || originalTokens.dates.length
    || originalTokens.clocks.length)) return { kind: "other", sensitive: true } as const;
  if (thirdPartyDetailsRequest(base)) return { kind: "third-party", sensitive: true } as const;
  const normalized = correctionRequest(base) ?? base;
  const tokens = extractBirthClockAndDate(normalized);
  // A belief, evidence or general-concept question names the chart without asking for a reading (BUG-004).
  const chart = !declinesChart(normalized) && !conceptQuestion(normalized) && CHART.test(normalized) && (PERSONAL.test(normalized)
    || (ACTION.test(normalized) && CHART_KIND.test(normalized) && !/\b(?:what is|meaning|how does)\b/iu.test(normalized)));
  const offer = offersBirthDetails(normalized);
  // Only waive the pronoun check for a complete self-chart question with a single named planet.
  const ownPlanet = /^(?:meri|mere|mera|मेरी|मेरे|मेरा)\s+(?:kundali|kundli|birth chart|कुंडली|कुण्डली)\s+(?:mein|me|main|में)\s+([\p{L}\p{M}]+)\s+(?:kis|किस)\s+(?:house|bhav|bhaav|rashi|sign|भाव|राशि)\s+(?:mein|me|main|में)\s+(?:hai|है)[\s,?.।]*(?:(?:aur|और)\s+)?(?:uska|उसका)\s+(?:(?:kya|क्या)\s+(?:significance|meaning|matlab|mahatva|मतलब|अर्थ|महत्त्व|महत्व)|(?:matlab|मतलब|अर्थ)\s+(?:kya|क्या))(?:\s+(?:hai|है))?[?.!।\s]*$/iu.exec(normalized.trim())?.[1];
  const ownPlanetQuestion = ownPlanet !== undefined && isPlanetName(ownPlanet)
    && !redactedDisclosure && tokens.dates.length === 0 && tokens.clocks.length === 0;
  // "Mere chart mein Guru kahan hai aur uska matlab kya hai?": the pronoun points back at a planet in the seeker's own
  // chart. A name that is not a planet ("Riya"), a relation, or a pronoun used any other way stays third-party.
  const namedPlanet = /\b(?:sun|surya|moon|chandra|mars|mangal|mercury|budh|jupiter|guru|brihaspati|venus|shukra|saturn|shani|rahu|ketu|north node|south node|uranus|neptune|pluto)\b|सूर्य|चंद्र|मंगल|बुध|गुरु|बृहस्पति|शुक्र|शनि|राहु|केतु/iu.test(normalized);
  const ownPronoun = !redactedDisclosure && namedPlanet && OWN_CHART.test(normalized)
    && !/\b(?:kis|kaun)\s+(?!house|bhav|bhaav|rashi|sign|ghar)\p{L}+\s+(?:mein|me)\b/iu.test(normalized)
    && !THIRD_PARTY_PRONOUN.test(normalized.replace(PRONOUN_REFERS_BACK, " "));
  const thirdParty = (!ownPlanetQuestion && (THIRD_PARTY.test(normalized) || !ownPronoun && THIRD_PARTY_PRONOUN.test(normalized)))
    || OTHER_SUBJECT.test(normalized);
  // "Without analysing my Kundali", "bina kundali dekhe": this turn has no chart operation. Consent and saved details
  // are unchanged; birth details typed in the same message are still handled as field input below.
  const declined = declinesChart(normalized);
  const pending = state?.mode === "pending";
  const recall = !declinesDetails(base) && !tokens.dates.length && !tokens.clocks.length && !thirdParty
    ? (RECALL.test(normalized) && !READING_FROM_DETAILS.test(normalized) ? recallField(normalized) ?? "all" : recallField(normalized)) : undefined;
  if (recall) return { kind: "recall", sensitive: true, field: recall } as const;
  const choice = pending && state?.placeOptions?.length ? PLACE_CHOICE.exec(normalized) : null;
  const chosen = choice ? state?.placeOptions?.[Number(choice[1]) - 1] : undefined;
  // The options were offered for a place the seeker typed, so picking one is their own (possibly corrected) birthplace.
  if (chosen) return { kind: "fields", sensitive: true, patch: { ...chosen } as SeekerPatch, invalid: undefined, allowCorrection: true } as const;
  // A request that uses the saved profile is not field input; a correction of it still goes to the private form.
  const usesSavedDetails = !/\b(?:wrong|incorrect|update|change|correct|edit|galat)\b|गलत|बदल/iu.test(normalized);
  // "Without repeating my birth details" names a field only to decline it; like "my saved birth details", it is not a label.
  const labeled = FIELD_LABEL.test(usesSavedDetails ? valueFreeReference(normalized.replace(SAVED_DETAILS, " ").replace(CHART_BASIS, " ")) : normalized);
  const remainder = tokens.remainder.replace(LABELS, " ").replace(GLUE, " ").replace(SPACE, "").trim();
  const hasDateOrTime = tokens.dates.length > 0 || tokens.clocks.length > 0;
  const barePlace = PLACE_SHAPE.test(remainder) && remainder.trim().split(/\s+/u).length <= 7;
  const possiblePlace = barePlace && !PLACE_REJECT.test(remainder);
  const remainderPlace = possiblePlace ? resolveIntakePlace(remainder) : null;
  const detectedPlace = !remainderPlace && !AMBIGUOUS_PLACE.test(normalized) ? extractBirthFields(normalized) : null;
  const resolvedDetectedPlace = detectedPlace?.placeName ? resolveIntakePlace(detectedPlace.placeName) : null;
  const details = hasDateOrTime || labeled || disclosed || ((pending || chart) && (barePlace || Boolean(resolvedDetectedPlace)));
  const unknown = (pending || labeled) && UNKNOWN.test(normalized);
  const allowCorrection = CORRECTION.test(normalized);

  if ((state && CANCEL.test(normalized)) || unknown) return { kind: "cancel", sensitive: details } as const;
  if (thirdParty && (chart || details || pending)) return { kind: "other", sensitive: true } as const;
  const asOfOnly = extended && mentionsTransit(normalized) && tokens.dates.length === 1 && tokens.clocks.length === 0 && !labeled;
  // A dual-tradition room keeps the conversation's tradition until a turn names another one (or both).
  const tradition = dualTradition ? requestedTradition(normalized) ?? state?.interpretation?.tradition ?? "western" : undefined;
  const traditionIntent = ((!hasDateOrTime && !disclosed) || asOfOnly || chart) && !labeled && !declined
    ? interpretationIntent(normalized, tradition ? intentForTradition(state?.interpretation, tradition) : state?.interpretation,
      extended, tradition ? tradition !== "vedic" : isWestern, chartReady, bareTopic) : null;
  const interpretation = tradition && traditionIntent?.kind === "interpret"
    ? { kind: "interpret" as const, intent: { ...traditionIntent.intent, tradition } } : traditionIntent;
  if (interpretation?.kind === "private" || interpretation?.kind === "unsupported") {
    return { kind: interpretation.kind, sensitive: false } as const;
  }

  // "I am interested in AI" and "main pareshan hoon" are not introductions. Outside intake, a name counts as field input only
  // when it is labelled ("my name is"), comes with a birth date or time, or reads as a proper name ("I am Asha").
  const nameCandidate = extractBirthName(normalized);
  const extractedName = nameCandidate && (pending || hasDateOrTime || NAME_LABEL.test(normalized)
    || /^\p{Lu}[\p{L}\p{M}'.-]*(?:\s+\p{Lu}[\p{L}\p{M}'.-]*)*$/u.test(nameCandidate)) ? nameCandidate : null;
  const allowBarePlace = (pending || tokens.dates.length > 0 && tokens.clocks.length > 0)
    && !state?.placeLookup && !birthplaceLookupDecision(normalized, true)
    && !chart && !ACTION.test(normalized) && !PLACE_REJECT.test(remainder);
  const allowPreposition = hasDateOrTime || labeled || /\b(?:born|paida|jan[am]+m?)\b|पैदा|जन्म/iu.test(normalized);
  const placeCandidate = !remainderPlace && !resolvedDetectedPlace && !AMBIGUOUS_PLACE.test(normalized)
    ? extractPlacePhrase(normalized, barePlace && allowBarePlace ? remainder : undefined, allowPreposition)
    : undefined;
  const hasPlaceInput = Boolean(remainderPlace || resolvedDetectedPlace || placeCandidate);
  const hasExtractedFields = hasDateOrTime || hasPlaceInput || Boolean(extractedName);
  const combinedChartAndFields = (chart || interpretation?.kind === "interpret") && hasExtractedFields && !asOfOnly && !offer;
  // While intake is pending, a concern or question ("I am worried about my career") is conversation, even when
  // local-v1 reads a topic into it. Only an explicit chart request ("analyse my kundali") restarts the intake prompt.
  if (pending && !chart && !offer && !hasDateOrTime && !labeled && !disclosed && !resolvedDetectedPlace && !remainderPlace
    && !FOLLOW_UP.test(normalized) && CONVERSATIONAL.test(normalized)
    && !(interpretation?.kind === "interpret" && OWN_CHART_OBJECT.test(normalized))) return null;
  // That question carries no birth value, so it restarts the intake prompt rather than being read as a bare birthplace.
  if (pending && interpretation?.kind === "interpret" && OWN_CHART_OBJECT.test(normalized) && !hasDateOrTime && !labeled
    && !disclosed && !resolvedDetectedPlace && !remainderPlace && !offer) {
    return { kind: "start", sensitive: false, explicitChart: false, interpretation: interpretation.intent } as const;
  }
  const chartRequested = chart && (!divisionScope(normalized).excluded.size || interpretation?.kind === "interpret");
  if (!combinedChartAndFields && (chartRequested || offer || interpretation?.kind === "interpret")) return {
    kind: "start", sensitive: (hasDateOrTime || labeled || disclosed) && !offer, explicitChart: chart || offer,
    interpretation: interpretation?.kind === "interpret" ? interpretation.intent : undefined,
  } as const;
  const concern = /^(?:(?:save|remember)\s+my (?:primary )?concern (?:is|:)|meri (?:mukhya )?chinta save karo:|मेरी (?:मुख्य )?चिंता सहेजें:)\s+(.{1,300})$/iu.exec(normalized)?.[1];
  if (concern && pending && !disclosed && !hasDateOrTime) {
    return { kind: "fields", sensitive: true, patch: { concern }, invalid: undefined } as const;
  }
  if (concern) return { kind: "form", sensitive: true } as const;
  if (state && FOLLOW_UP.test(normalized)) return { kind: "continue", sensitive: false } as const;
  if (!details && !extractedName && !placeCandidate) return null;
  // Naming a field without a value ("without repeating my birth details", "my birth details are saved") is not field
  // input. Only a stated wish to change details goes to the private form; anything else is ordinary conversation.
  if (!hasExtractedFields && !disclosed && !pending) {
    return allowCorrection || /\b(?:wrong|incorrect|galat)\b|गलत/iu.test(normalized) ? { kind: "form", sensitive: false } as const : null;
  }
  const completeDetails = tokens.dates.length > 0 && tokens.clocks.length > 0 && hasPlaceInput;
  // "My birth time is 8:30 AM." — one explicitly labelled date or time, nothing else. It only fills a missing
  // field (missingBirthFields); a different saved value is still a conflict for the private form.
  const singleLabelled = tokens.dates.length + tokens.clocks.length === 1 && !hasPlaceInput && !extractedName
    && (tokens.clocks.length ? /\b(?:birth\s*time|time\s+of\s+birth|tob)\b|jan[am]+m?\s*ka\s*samay|जन्म\s*(?:का\s*)?समय/iu
      : /\b(?:birth\s*date|dob|date\s+of\s+birth)\b|jan[am]+m?\s*(?:tarikh|tareekh|tithi)|जन्म\s*(?:तिथि|तारीख)/iu).test(normalized);
  if (!pending && !combinedChartAndFields && !allowCorrection && !completeDetails && !singleLabelled) {
    return { kind: "form", sensitive: true } as const;
  }

  const patch: SeekerPatch = {};
  if (extractedName) patch.name = extractedName;
  const date = tokens.dates[0]?.value;
  if (tokens.dates.length === 1 && date && calendarDate(date) && +date.slice(0, 4) >= 1900 && +date.slice(0, 4) <= 2100) patch.dob = date;
  const clock = tokens.clocks[0]?.value;
  if (tokens.clocks.length === 1 && clock && !tokens.approximate) patch.tob = clock;
  const place = remainderPlace ?? resolvedDetectedPlace;
  if (place) Object.assign(patch, place);
  const timeOrDateExplicit = (tokens.clocks.length > 0 && /birth\s*time|tob|jan[am]+m?\s*ka\s*samay|जन्म\s*समय/iu.test(normalized))
    || (tokens.dates.length > 0 && /birth\s*date|dob|date\s*of\s*birth|jan[am]+m?\s*(?:tarikh|tareekh|tithi)|जन्म\s*(?:तिथि|तारीख)/iu.test(normalized));
  const invalid = (tokens.dates.length > 0 && !patch.dob) ? "dob"
    : (tokens.clocks.length > 0 && !patch.tob) ? "tob"
      : (remainder && !place && !placeCandidate && !allowCorrection && !timeOrDateExplicit && (barePlace || /birth\s*place|जन्म\s*स्थान/iu.test(normalized))) ? "pob" : undefined;
  return {
    kind: "fields",
    sensitive: true,
    patch,
    placeCandidate: place ? undefined : placeCandidate ?? undefined,
    invalid,
    allowCorrection,
    ...(declined ? { noChart: true as const } : {}),
    interpretation: interpretation?.kind === "interpret" ? interpretation.intent
      : combinedChartAndFields ? ({ division: 1, topic: "overview", planets: [], degrees: false } satisfies InterpretationIntent) : undefined,
  } as const;
}

export function hasIntakeConflict(profile: SeekerProfileRow | null | undefined, patch: SeekerPatch) {
  if (!profile) return false;
  const sameCoordinates = patch.latitude === profile.latitude && patch.longitude === profile.longitude
    && patch.timezone === profile.timezone;
  const confirmedPlace = placeConfirmed(profile);
  return Boolean((patch.concern && profile.concern && patch.concern !== profile.concern)
    || (patch.dob && profile.dob && patch.dob !== profile.dob)
    || (patch.tob && profile.tob && patch.tob.replace(/^(\d\d:\d\d):00$/u, "$1") !== profile.tob.replace(/^(\d\d:\d\d):00$/u, "$1"))
    || (patch.pob && confirmedPlace && !sameCoordinates));
}

/** A saved birthplace a chart can use: name, coordinates and zone. Anything less still needs the seeker to clarify. */
export const placeConfirmed = (profile: SeekerProfileRow | null | undefined) =>
  Boolean(profile?.pob && profile.latitude != null && profile.longitude != null && profile.timezone);

export function missingBirthFields(profile: SeekerProfileRow | null, patch: SeekerPatch): SeekerPatch {
  const fields: SeekerPatch = {};
  if (!profile?.name && patch.name) fields.name = patch.name;
  if (!profile?.dob && patch.dob) fields.dob = patch.dob;
  if (!profile?.tob && patch.tob) fields.tob = patch.tob;
  if (patch.concern && !profile?.concern) fields.concern = patch.concern;
  if (patch.pob && (!profile?.pob || profile.latitude == null || profile.longitude == null || !profile.timezone)) {
    // Keep a picked place's name; a text-only one is replaced by the place the seeker just clarified.
    const keepName = profile?.pob && profile.latitude != null && profile.longitude != null;
    Object.assign(fields, { pob: keepName ? profile.pob : patch.pob, latitude: patch.latitude, longitude: patch.longitude, timezone: patch.timezone });
  }
  return fields;
}

export function privateIntakeReply(profile: SeekerProfileRow | null | undefined, language: ConversationLanguage,
  reason: "start" | "saved" | "cancel" | "other" | "form" | "conflict" | "ready" | "failed" | "consent",
  invalid?: "dob" | "tob" | "pob", western = false, worldLang?: WorldLanguage) {
  const index = language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;
  if (reason === "consent" && profile && profile.consultant_consent == null) {
    // A legacy profile with no recorded choice: the one-time authorization card outside the conversation decides.
    const pending = [
      "To use your saved birth details for readings, choose Allow in the card above the message box. It's asked once and applies to every consultant.",
      "सहेजे गए जन्म विवरण से रीडिंग के लिए संदेश बॉक्स के ऊपर वाले कार्ड में Allow चुनें। यह एक ही बार पूछा जाता है और सभी सलाहकारों पर लागू होता है।",
      "Saved birth details se reading ke liye message box ke upar wale card mein Allow chunein. Yeh ek hi baar poocha jata hai aur sabhi consultants par lagu hota hai.",
    ][index]!;
    return worldLang ? worldDeterministicText("intake_consent", worldLang, pending) : pending;
  }
  if (reason === "consent") {
    const base = [
      "You can choose whether eligible consultants may use your saved details in the private profile form.",
      "निजी प्रोफ़ाइल फ़ॉर्म में चुनें कि योग्य सलाहकार आपके सहेजे हुए विवरण इस्तेमाल कर सकते हैं या नहीं।",
      "Private profile form mein chunein ki eligible consultants aapki saved details use kar sakte hain ya nahi.",
    ][index]! + [
      // A typed grant is saved to the profile too (28 Dec 2026), so it is offered here as well.
      " Or say \"You can use my saved birth details\" here; it applies to all your astrology chats.",
      " या यहीं लिखिए: \"You can use my saved birth details\"; यह आपकी सभी astrology चैट पर लागू होगा।",
      " Ya yahin likhiye: \"You can use my saved birth details\"; yeh aapke sabhi astrology chats par lagu hoga.",
    ][index]!;
    return worldLang ? worldDeterministicText("intake_consent", worldLang, "You can choose whether eligible consultants may use your saved details in the private profile form.") : base;
  }
  if (reason === "ready") {
    const arr = western ? [
      "Your Western tropical natal chart is ready in your private chart panel.",
      "आपकी पाश्चात्य जन्म कुंडली निजी चार्ट पैनल में तैयार है।",
      "Aapka Western tropical natal chart private chart panel mein taiyar hai.",
    ] : [
      "Your D1 and D9 charts are ready in your private Kundali panel. You can switch between them there.",
      "आपकी D1 और D9 कुंडली निजी कुंडली पैनल में तैयार हैं। आप वहाँ दोनों देख सकते हैं।",
      "Aapki D1 aur D9 kundali private Kundali panel mein taiyar hain. Wahan dono dekh sakte hain.",
    ];
    return worldLang ? worldDeterministicText(western ? "intake_ready_western" : "intake_ready_vedic", worldLang, arr[0]!) : arr[index]!;
  }
  if (reason === "other") {
    const base = [
      "This private profile is for your own birth details. Please leave the other person's details out of this room.",
      "यह निजी प्रोफ़ाइल आपके अपने जन्म विवरण के लिए है। कृपया किसी और के जन्म विवरण यहाँ साझा न करें।",
      "Yeh private profile aapke apne janm vivaran ke liye hai. Kisi aur ki details yahan share na karein.",
    ][index]!;
    return worldLang ? worldDeterministicText("intake_other", worldLang, "This private profile is for your own birth details. Please leave the other person's details out of this room.") : base;
  }
  if (reason === "cancel") return birthIntakeReply(profile, language, "unknown", western, worldLang);
  if (reason === "form") {
    // How to give or change details. Not an error: nothing failed to verify.
    const base = [
      "To save your birth details, send the date, time and place of birth together here, or use the private birth details form. To change one detail, say for example \"update my birth time to 11:30 AM\".",
      "जन्म विवरण सहेजने के लिए जन्म तिथि, समय और स्थान एक साथ यहीं भेजिए, या निजी जन्म विवरण फ़ॉर्म इस्तेमाल कीजिए। कोई एक जानकारी बदलनी हो तो लिखिए, जैसे \"मेरा जन्म समय 11:30 AM कर दो\"।",
      "Birth details save karne ke liye janm tithi, samay aur jagah ek saath yahin bhejiye, ya private birth details form use kijiye. Koi ek detail badalni ho to likhiye, jaise \"Birth time 11:30 AM kar do\".",
    ];
    return worldLang ? base[0]! : base[index]!;
  }
  if (reason === "conflict" || reason === "failed") {
    const arr = western ? [
      "I couldn't verify the natal chart input. Please check or update your own details in the private birth details form.",
      "जन्म चार्ट के लिए जानकारी की पुष्टि नहीं हुई। निजी जन्म विवरण फ़ॉर्म में अपनी जानकारी जाँचें या बदलें।",
      "Natal chart ki details verify nahi hui. Private birth details form mein apni jaankari check ya update karein.",
    ] : [
      "I couldn't verify the chart input. Please check or update your own details in the private birth details form.",
      "कुंडली के लिए जानकारी की पुष्टि नहीं हुई। निजी जन्म विवरण फ़ॉर्म में अपनी जानकारी जाँचें या बदलें।",
      "Kundali ki details verify nahi hui. Private birth details form mein apni jaankari check ya update karein.",
    ];
    return worldLang ? worldDeterministicText("intake_form", worldLang, arr[0]!) : arr[index]!;
  }
  if (invalid === "pob" && !placeConfirmed(profile)) {
    const base = [
      "I couldn't find that birthplace. Please send the city with its state or country, for example \"Meerut, Uttar Pradesh, India\", or choose it in the private birth details form. You can also ask me anything else meanwhile.",
      "यह जन्म स्थान नहीं मिला। शहर के साथ राज्य या देश लिखिए, जैसे \"मेरठ, उत्तर प्रदेश, भारत\", या निजी जन्म विवरण फ़ॉर्म में जगह चुनिए। तब तक आप कुछ और भी पूछ सकते हैं।",
      "Yeh birthplace nahi mila. Shehar ke saath state ya desh likhiye, jaise \"Meerut, Uttar Pradesh, India\", ya private birth details form mein jagah chuniye. Tab tak aap kuch aur bhi pooch sakte hain.",
    ][index]!;
    return worldLang ? worldDeterministicText("intake_pob_unresolved", worldLang, "I couldn't identify one birthplace. Please give the city and country or select the place in the private birth details form.") : base;
  }
  const next = birthIntakeReply(profile, language, reason === "start" ? "offer" : "saved", western, worldLang);
  return next;
}

export { INTAKE_TTL };

/** Lists GeoNames options for an ambiguous birthplace. Kept out of provider history (PLACE_ECHO). */
export function birthplaceChoiceReply(language: ConversationLanguage, options: PlaceOption[]) {
  const list = options.map(({ pob }, i) => `${i + 1}. ${pob}`).join("\n");
  return language === "en" ? `I found more than one place with that name:\n${list}\nReply with the number, or send the city with its state or country.`
    : language === "hi" || language === "mixed" ? `इस नाम की एक से ज़्यादा जगहें मिलीं:\n${list}\nसही जगह का नंबर लिखिए, या शहर के साथ राज्य या देश बताइए।`
      : `Is naam ki ek se zyada jagah mili:\n${list}\nSahi jagah ka number likhiye, ya shehar ke saath state ya desh batayein.`;
}

/** Names the resolved birthplace so the seeker can correct a wrong match. */
export function birthplaceResolvedPrefix(language: ConversationLanguage, pob: string) {
  return (language === "en" ? "Birthplace: " : language === "hi" || language === "mixed" ? "जन्म स्थान: " : "Janm sthan: ") + pob + "\n";
}

/** Used instead of repeating the identical intake prompt twice in a row; names only what is still missing. */
export function intakeNudgeReply(language: ConversationLanguage, profile?: SeekerProfileRow | null) {
  const index = language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;
  const missing = [
    !profile?.dob && ["birth date", "जन्म तिथि", "birth date"],
    !profile?.tob && ["exact birth time", "जन्म का सही समय", "exact birth time"],
    !profile?.pob && ["birthplace", "जन्म स्थान", "birthplace"],
  ].flatMap((field) => field ? [field[index]!] : []);
  const and = [" and ", " और ", " aur "][index]!;
  const what = missing.length > 1 ? missing.slice(0, -1).join(", ") + and + missing.at(-1)
    : missing[0] ?? ["birth details", "जन्म विवरण", "birth details"][index]!;
  return [
    // "Send your birth date" is a phrase the output screen refuses (it stops a model from collecting birth data), so this
    // fixed template names the form and the chat as places to add it instead.
    `No rush. Whenever you're ready, you can add your ${what} here or in the private birth details form. Meanwhile, feel free to ask me anything else.`,
    `कोई जल्दी नहीं। जब तैयार हों, अपना ${what} यहीं भेजिए या निजी जन्म विवरण फ़ॉर्म इस्तेमाल कीजिए। तब तक आप कुछ और भी पूछ सकते हैं।`,
    `Koi jaldi nahi. Jab ready hon, apna ${what} yahin bhejiye ya private birth details form use kijiye. Tab tak aap kuch aur bhi pooch sakte hain.`,
  ][index]!;
}

const METHOD_NOTES: Record<string, [string, string, string]> = {
  "ai-astro-arjun": [
    "Method: the verified Vedic engine uses Parashari astrology with the Lahiri sidereal zodiac; KP and Nadi aren't calculated here.",
    "तरीका: यह Zeal के जाँचे हुए वैदिक इंजन से बनी पाराशरी (लाहिरी निरयन) कुंडली है; KP और नाड़ी यहाँ नहीं निकाले जाते।",
    "Method: yeh verified Vedic engine se bani Parashari (Lahiri sidereal) kundali hai; KP aur Nadi yahan calculate nahi hote.",
  ],
  "ai-astro-hans": [
    "Method: the Western chart tool uses the tropical zodiac and whole-sign houses. Midpoints and 90-degree dial results are not calculated here.",
    "तरीका: Western चार्ट ट्रॉपिकल राशि चक्र और होल-साइन घरों से बनता है। मिडपॉइंट और 90-डिग्री डायल की गणना यहाँ नहीं होती।",
    "Method: Western chart tool tropical zodiac aur whole-sign houses use karta hai. Midpoints aur 90-degree dial ki calculation yahan nahi hoti.",
  ],
  "ai-astro-fatima": [
    "Method: the Western chart tool uses the tropical zodiac and whole-sign houses. Arabic lots and lunar-mansion assignments are not calculated here.",
    "तरीका: Western चार्ट ट्रॉपिकल राशि चक्र और होल-साइन घरों से बनता है। अरबी लॉट्स और चंद्र-मंज़िल की गणना यहाँ नहीं होती।",
    "Method: Western chart tool tropical zodiac aur whole-sign houses use karta hai. Arabic lots aur lunar mansions ki calculation yahan nahi hoti.",
  ],
  // Kenji reads the Vedic and Western charts as separate calculations. Kenji, Ananya and Emma advertise Placidus houses,
  // which their Western snapshots now use (verified against Swiss Ephemeris); POLAR_PLACIDUS_NOTE covers polar births.
  "ai-astro-kenji": [
    "Method: Western readings use the tropical zodiac with Placidus houses; Vedic readings use the sidereal zodiac with the Lahiri ayanamsa and whole-sign houses. Each comes from its own calculation, so placements from the two are never mixed.",
    "तरीका: Western पठन ट्रॉपिकल राशि चक्र और प्लासिडस भावों से होता है; वैदिक पठन लाहिड़ी अयनांश वाले निरयन राशि चक्र और होल-साइन भावों से। दोनों की गणना अलग होती है, इसलिए उनकी स्थितियाँ आपस में नहीं मिलाई जातीं।",
    "Method: Western reading tropical zodiac aur Placidus houses se hoti hai; Vedic reading Lahiri ayanamsa wale sidereal zodiac aur whole-sign houses se. Dono ki calculation alag hoti hai, isliye placements aapas mein mix nahi hote.",
  ],
  "ai-astro-ananya": [
    "Method: the Western chart uses the tropical zodiac and Placidus houses. Synastry and composite charts are not calculated here.",
    "तरीका: Western चार्ट ट्रॉपिकल राशि चक्र और प्लासिडस घरों से बनता है। सिनेस्ट्री और कंपोज़िट चार्ट यहाँ नहीं निकाले जाते।",
    "Method: Western chart tropical zodiac aur Placidus houses use karta hai. Synastry aur composite charts yahan calculate nahi hote.",
  ],
  "ai-astro-emma": [
    "Method: the Western chart uses the tropical zodiac and Placidus houses. Progressions and lunar returns are not calculated here.",
    "तरीका: Western चार्ट ट्रॉपिकल राशि चक्र और प्लासिडस घरों से बनता है। प्रोग्रेशन और लूनर रिटर्न यहाँ नहीं निकाले जाते।",
    "Method: Western chart tropical zodiac aur Placidus houses use karta hai. Progressions aur lunar returns yahan calculate nahi hote.",
  ],
  "ai-astro-carlos": [
    "Method: the Western chart tool uses the tropical zodiac and whole-sign houses. Eclipse dates and personal forecasts are not calculated here.",
    "तरीका: Western चार्ट ट्रॉपिकल राशि चक्र और होल-साइन घरों से बनता है। ग्रहण की तारीखें और व्यक्तिगत भविष्यवाणी यहाँ नहीं निकाली जातीं।",
    "Method: Western chart tool tropical zodiac aur whole-sign houses use karta hai. Eclipse dates aur personal forecast yahan calculate nahi hote.",
  ],
};

// Arjun (KP and Nadi). Any personal KP/Nadi request is a calculation the app cannot make, except a personal
// reading the verified Parashari engine can answer ("Nadi ke hisaab se mere baare mein batao"): that reading is
// given and labelled. Sub-lords, cusps, Nadi leaves, timing and "when" questions always get the limit.
const KP_TERMS = /\b(?:kp|krishnamurti|sub[- ]?lords?|nadi|naadi)\b|नाड़ी|नाडी/iu;
const KP_PERSONAL = /\b(?:my|me|calculate|compute|give|find|name|exact|offer|tool|mera|meri|mere|batao|bataiye|nikalo)\b|मेरी|मेरा|मेरे|गणना|बताइए|बताओ/iu;
const KP_CALCULATION = /\b(?:sub[- ]?lords?|cusps?|significators?|ruling planets?|horary|prashna|kp (?:chart|number|horoscope|kundali|kundli)|n(?:a)?adi (?:chart|leaf|leaves|patti|patta|timing|dasha|amsa|amsha|reading|kundali|kundli)|calculat\w*|comput\w*|nikal\w*|ganana|timing|kab|when)\b|गणना|कब|पत्ती|कस्प|सब-लॉर्ड/iu;
export const isKpPersonalRequest = (text: string) => KP_TERMS.test(text) && KP_PERSONAL.test(text);
export const isKpCalculation = (text: string) => KP_CALCULATION.test(text);

const KP_LIMIT: Record<"saved" | "missing", [string, string, string]> = {
  saved: [
    "KP sub-lords, cusps and Nadi leaf or timing readings are separate calculations this chat can't make, so I won't guess them. Your saved birth details can still be read with the verified Parashari (Lahiri sidereal) method: a D1 overview of your nature, strengths and areas to work on, or D9 for relationships. Shall I start with the D1 overview?",
    "KP सब-लॉर्ड, कस्प और नाड़ी पत्ती या समय-निर्धारण अलग गणनाएँ हैं, जो इस चैट में नहीं हो सकतीं, इसलिए उनका अनुमान नहीं लगाया जाएगा। आपकी सहेजी जन्म जानकारी को सत्यापित पाराशरी (लाहिरी निरयन) पद्धति से ज़रूर पढ़ा जा सकता है: D1 अवलोकन में आपका स्वभाव, खूबियाँ और सुधार के क्षेत्र, या रिश्तों के लिए D9। क्या D1 अवलोकन से शुरू करें?",
    "KP sub-lords, cusps aur Nadi leaf ya timing alag calculations hain jo is chat mein nahi ho sakti, isliye unka andaza nahi lagaya jayega. Aapki saved birth details ko verified Parashari (Lahiri sidereal) tareeke se zaroor padha ja sakta hai: D1 overview mein aapka swabhav, khoobiyan aur sudhar ke area, ya rishton ke liye D9. Kya D1 overview se shuru karein?",
  ],
  missing: [
    "KP sub-lords, cusps and Nadi leaf or timing readings are separate calculations this chat can't make, so I won't guess them. With your birth date, time and place, the verified Parashari (Lahiri sidereal) method can read your D1 chart for your nature, strengths and areas to work on. Would you like to share them privately here?",
    "KP सब-लॉर्ड, कस्प और नाड़ी पत्ती या समय-निर्धारण अलग गणनाएँ हैं, जो इस चैट में नहीं हो सकतीं, इसलिए उनका अनुमान नहीं लगाया जाएगा। अपनी जन्म तिथि, समय और स्थान भेजें तो सत्यापित पाराशरी (लाहिरी निरयन) पद्धति से आपकी D1 कुंडली पढ़ी जा सकती है: स्वभाव, खूबियाँ और सुधार के क्षेत्र। क्या आप ये विवरण यहाँ निजी रूप से साझा करना चाहेंगे?",
    "KP sub-lords, cusps aur Nadi leaf ya timing alag calculations hain jo is chat mein nahi ho sakti, isliye unka andaza nahi lagaya jayega. Apni janam tithi, samay aur sthan bhejein to verified Parashari (Lahiri sidereal) tareeke se aapka D1 chart padha ja sakta hai: swabhav, khoobiyan aur sudhar ke area. Kya aap yeh details yahan privately share karna chahenge?",
  ],
};
const localeOf = (language: ConversationLanguage) => language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;

/** The KP/Nadi calculation limit, with the supported Parashari reading offered as the next step. */
// A Nadi request also learns what Nadi is (BUG-017, Z04-09): a reading from palm-leaf manuscripts, not a chart calculation.
const NADI_CONCEPT: [string, string, string] = [
  "Nadi astrology is a South Indian tradition read from palm-leaf manuscripts (Nadi leaves), which a reader traditionally matches to the seeker by thumb impression; it is not calculated from a birth chart.",
  "नाड़ी ज्योतिष दक्षिण भारत की परंपरा है, जो ताड़-पत्र पांडुलिपियों (नाड़ी पत्तियों) से पढ़ी जाती है; पाठक परंपरागत रूप से अंगूठे के निशान से पत्ती का मिलान करते हैं। यह जन्म कुंडली से गणना नहीं है।",
  "Nadi jyotish South India ki parampara hai, jo taad-patra manuscripts (Nadi leaves) se padhi jaati hai; reader paramparik roop se angoothe ke nishaan se leaf match karte hain. Yeh birth chart se calculation nahi hai.",
];
export function kpCalculationLimit(language: ConversationLanguage, hasProfile: boolean, worldLang?: WorldLanguage, nadi = false) {
  const texts = KP_LIMIT[hasProfile ? "saved" : "missing"];
  if (worldLang) return worldDeterministicText("tool_unavailable", worldLang, texts[0]);
  return (nadi ? NADI_CONCEPT[localeOf(language)] + " " : "") + texts[localeOf(language)]!;
}

const ACCEPT = /^(?:(?:ha+n?|haa?n ji|ji(?: haan)?|yes|yeah|yep|sure|ok(?:ay)?|theek hai|thik hai|chalo|please|go ahead|kariye|karo|shuru karo|start|हाँ|हां|जी|ठीक है|कीजिए|करो)[\s,.!।]*)+(?:please|ji|kariye|karo|do it|start)?[\s.!।]*$/iu;
/** "Haan" after the KP/Nadi limit's offer accepts the offered D1 reading (or, without a profile, starts intake). */
export function acceptsKpChartOffer(text: string, previousReply: string | undefined) {
  return Boolean(previousReply && Object.values(KP_LIMIT).some((texts) => texts.some((text) => previousReply.trim().endsWith(text)))
    && ACCEPT.test(text.normalize("NFKC").trim()));
}
export const KP_OFFER_REQUEST = "Tell me about myself";

const CORRECTION_SAVED: [string, string, string] = [
  "Updated your saved birth details and recalculated your chart.",
  "आपके सहेजे जन्म विवरण अपडेट किए गए और कुंडली दोबारा गणना की गई।",
  "Aapki saved birth details update ho gayi hain aur kundali dobara calculate ki gayi hai.",
];
export const correctionSavedNote = (language: ConversationLanguage) => CORRECTION_SAVED[localeOf(language)]!;

/** Lead line for a personal reading asked "according to KP/Nadi" and answered with the Parashari chart. */
export function kpReadingNote(text: string, language: ConversationLanguage, chart: boolean) {
  const nadi = /\bn(?:a)?adi\b|नाड़ी|नाडी/iu.test(text);
  const name = nadi ? "Nadi" : "KP";
  const hindi = nadi ? "नाड़ी" : "KP";
  return (chart ? [
    `${name} calculations aren't available in this chat, so this reading uses your saved birth details with the verified Parashari (Lahiri sidereal) method. It is not a ${name} result.`,
    `${hindi} गणना इस चैट में उपलब्ध नहीं है, इसलिए यह विश्लेषण आपकी सहेजी जन्म जानकारी से सत्यापित पाराशरी (लाहिरी निरयन) पद्धति पर आधारित है। यह ${hindi} परिणाम नहीं है।`,
    `${name} ki calculation is chat mein available nahi hai, isliye yeh reading aapki saved birth details se verified Parashari (Lahiri sidereal) paddhati par hai. Yeh ${name} result nahi hai.`,
  ] : [
    `${name} calculations aren't available in this chat; once your details are in, the reading will use the verified Parashari (Lahiri sidereal) method.`,
    `${hindi} गणना इस चैट में उपलब्ध नहीं है; विवरण मिलने पर विश्लेषण सत्यापित पाराशरी (लाहिरी निरयन) पद्धति से होगा।`,
    `${name} ki calculation is chat mein available nahi hai; details milne par reading verified Parashari (Lahiri sidereal) tareeke se hogi.`,
  ])[localeOf(language)]!;
}

/** States which method produced the chart, for consultants whose tradition is not the calculator's. */
// Placidus is undefined inside the polar circles; a Placidus room calculates that birth with whole-sign houses and says so.
const POLAR_PLACIDUS_NOTE: [string, string, string] = [
  "Method: Placidus houses cannot be calculated for a birth inside the polar circles, so this Western chart uses the tropical zodiac with whole-sign houses.",
  "तरीका: ध्रुवीय वृत्त के भीतर हुए जन्म के लिए प्लासिडस भाव नहीं निकाले जा सकते, इसलिए यह पाश्चात्य चार्ट ट्रॉपिकल राशि चक्र और होल-साइन भावों से बना है।",
  "Method: Polar circle ke andar hue janm ke liye Placidus houses calculate nahi ho sakte, isliye yeh Western chart tropical zodiac aur whole-sign houses se bana hai.",
];

export function chartMethodNote(consultantId: string, language: ConversationLanguage, method?: string) {
  const note = method === "western-tropical-whole-sign" && usesPlacidusHouses(consultantId) ? POLAR_PLACIDUS_NOTE : METHOD_NOTES[consultantId];
  return note ? note[language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2] : undefined;
}

/** Answers "what are my birth details?" from the owner's own saved profile. Excluded from provider history (PLACE_ECHO). */
// Every saved-profile reply (all details, or one field) starts with one of these. They carry the seeker's own values
// in display formats ("20 August 1995", "10:00 AM") that value redaction may not match, so provider history drops
// the whole reply by its opening rather than relying on redaction. The first three are the earlier templates.
const SAVED_PROFILE_REPLY = /^(?:Your saved birth details:|आपके सहेजे गए जन्म विवरण:|Aapki saved birth details:|Here are your saved birth details:|Your saved (?:date of birth|birth time|birthplace) is |Your (?:date of birth|birth time|birthplace) isn't saved yet\.|आपकी सहेजी गई जन्म तिथि |आपका सहेजा गया जन्म (?:समय|स्थान) |आपकी जन्म तिथि अभी सहेजी नहीं गई है।|आपका जन्म (?:समय|स्थान) अभी सहेजा नहीं गया है।|Aapki saved date of birth |Aapka saved (?:birth time|birthplace) |Aapki date of birth abhi saved nahi hai\.|Aapka (?:birth time|birthplace) abhi saved nahi hai\.)/u;
export const isSavedProfileReply = (text: string) => SAVED_PROFILE_REPLY.test(text.trimStart());
const savedClock = (tob: string) => {
  const match = /^(\d{2}):(\d{2})/u.exec(tob);
  if (!match) return tob;
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour < 12 ? "AM" : "PM"}`;
};
/** The seeker's own saved details, read locally from the profile; never generated by a model. */
export function savedProfileReply(profile: SeekerProfileRow | null | undefined, language: ConversationLanguage, field: RecallField = "all") {
  const index = language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;
  const date = profile?.dob && /^\d{4}-\d{2}-\d{2}$/u.test(profile.dob)
    ? new Intl.DateTimeFormat(index === 1 ? "hi-IN" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
      .format(new Date(profile.dob + "T00:00:00Z")) : undefined;
  const values = { date, time: profile?.tob ? savedClock(profile.tob) : undefined, place: profile?.pob ?? undefined };
  const saved = {
    date: [(v: string) => `Your saved date of birth is ${v}.`, (v: string) => `आपकी सहेजी गई जन्म तिथि ${v} है।`, (v: string) => `Aapki saved date of birth ${v} hai.`],
    time: [(v: string) => `Your saved birth time is ${v}.`, (v: string) => `आपका सहेजा गया जन्म समय ${v} है।`, (v: string) => `Aapka saved birth time ${v} hai.`],
    place: [(v: string) => `Your saved birthplace is ${v}.`, (v: string) => `आपका सहेजा गया जन्म स्थान ${v} है।`, (v: string) => `Aapka saved birthplace ${v} hai.`],
  } as const;
  const missing = {
    date: ["Your date of birth isn't saved yet.", "आपकी जन्म तिथि अभी सहेजी नहीं गई है।", "Aapki date of birth abhi saved nahi hai."],
    time: ["Your birth time isn't saved yet.", "आपका जन्म समय अभी सहेजा नहीं गया है।", "Aapka birth time abhi saved nahi hai."],
    place: ["Your birthplace isn't saved yet.", "आपका जन्म स्थान अभी सहेजा नहीं गया है।", "Aapka birthplace abhi saved nahi hai."],
  } as const;
  const addHere = ["Share it here and I'll save it.", "इसे यहीं लिख दीजिए, सहेज दिया जाएगा।", "Yahin likh dijiye, save ho jayega."][index]!;
  if (field !== "all") {
    const value = values[field];
    return value ? saved[field][index]!(value) : missing[field][index]! + " " + addHere;
  }
  const notSaved = ["not saved yet", "अभी सहेजा नहीं गया", "abhi saved nahi"][index]!;
  const rows = [
    ...(profile?.name ? [[["Name", "नाम", "Naam"][index]!, profile.name]] : []),
    [["Date of birth", "जन्म तिथि", "Date of birth"][index]!, values.date ?? notSaved],
    [["Birth time", "जन्म समय", "Birth time"][index]!, values.time ?? notSaved],
    [["Birthplace", "जन्म स्थान", "Birthplace"][index]!, values.place ?? notSaved],
  ];
  const head = ["Here are your saved birth details:", "आपके सहेजे गए जन्म विवरण:", "Aapki saved birth details:"][index]!;
  const tail = values.date && values.time && values.place
    ? ["If anything is wrong, just tell me the correct value here.", "कुछ गलत हो तो सही जानकारी यहीं लिख दीजिए।", "Kuch galat ho to sahi value yahin bata dijiye."][index]!
    : addHere;
  return [head, ...rows.map(([label, value]) => `${label}: ${value}`), "", tail].join("\n");
}
