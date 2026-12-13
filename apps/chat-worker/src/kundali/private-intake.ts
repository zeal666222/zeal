import { GAZETTEER, normalizePlace } from "@zeal/astrology";
import type { Env } from "../env";
import { calendarDate } from "../domain/result";
import type { SeekerPatch, SeekerProfileRow } from "../seeker-profile";
import { extractBirthClockAndDate } from "../support/birth-data-detector";
import { birthIntakeReply, offersBirthDetails } from "../support/astrology-intake";
import { interpretationIntent, mentionsTransit, type InterpretationIntent } from "./interpretation-intent";
import type { ConversationLanguage } from "../support/multilingual";

export function privateKundaliEnabled(env: Env, consultantId: string | null) {
  return env.AI_CHAT_PRIVATE_KUNDALI === "priya-v1" && consultantId === "ai-astro-priya";
}

/** Birth-data ingestion is for astrology rooms. Vedic calculation is a separate grant. */
export function sharedAstrologyProfile(env: Env, category: string | null | undefined) {
  return env.AI_CHAT_SHARED_PROFILE === "v1" && category === "ASTROLOGER";
}
const VEDIC_PROFILE_TOOLS = new Set(["ai-astro-priya", "ai-astro-devika", "ai-astro-rohan", "ai-astro-swati"]);
export const hasVedicCalculator = (id: string) => VEDIC_PROFILE_TOOLS.has(id);
const WESTERN_PROFILE_TOOLS = new Set(["ai-astro-ananya", "ai-astro-emma", "ai-astro-isabel", "ai-astro-kenji"]);
export const privateToolkitEnabled = (env: Env) => env.AI_CHART_INTERPRETATION_MODE === "local-v1";
export const hasWesternPrivateChartTool = (env: Env, id: string) => privateToolkitEnabled(env) && WESTERN_PROFILE_TOOLS.has(id);
export function hasPrivateChartTool(env: Env, id: string, category: string | null | undefined) {
  return privateKundaliEnabled(env, id) || (sharedAstrologyProfile(env, category)
    && (hasVedicCalculator(id) || hasWesternPrivateChartTool(env, id)));
}
export function canUsePrivateChart(env: Env, id: string, category: string | null | undefined, profile: SeekerProfileRow | null) {
  if (profile?.consultant_consent === 0) return false;
  return privateKundaliEnabled(env, id)
    || (hasPrivateChartTool(env, id, category) && profile?.consultant_consent === 1);
}

export function profileOnlyReply(language: ConversationLanguage, reason: "unsupported" | "start" | "saved" | "available") {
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
  return localized[reason][language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2]!;
}

export type IntakeMode = "pending" | "ready";
export type IntakeState = { mode: IntakeMode; expiresAt: number; revision?: number; interpretation?: InterpretationIntent };
const INTAKE_TTL = 30 * 60_000;

// Private Worker-to-room binding. Room membership is checked before calling it.
export async function roomKundaliIntake(env: Env, room: string, user: string, mode?: IntakeMode | null, interpretation?: InterpretationIntent, revision?: number) {
  const stub = env.CHAT_ROOM.get(env.CHAT_ROOM.idFromName(room));
  const response = await stub.fetch(new Request("https://room/kundali-intake", {
    method: "POST",
    body: JSON.stringify({ user, ...(mode !== undefined ? { mode, interpretation, revision } : {}) }),
  }));
  if (!response.ok) throw new Error("Private intake state unavailable");
  return response.json<IntakeState | null>();
}

const CHART = /\b(?:d\s*-?\s*[19]|navam(?:sha|sa|sh)|kundal[iy]|kundli|(?:birth|natal|rashi) chart)\b|कुंडली|कुण्डली|नवांश|नवमांश/iu;
const PERSONAL = /\b(?:my|mine|meri|mera|mere)\b|मेरी|मेरा|मेरे/iu;
const ACTION = /\b(?:calculate|analyse|analyze|analysis|show|read|dekho|dekhiye|batao|bataiye)\b|देखिए|दिखाइए|बताइए|विश्लेषण/iu;
const CHART_KIND = /\b(?:d\s*-?\s*[19]|navam(?:sha|sa|sh))\b|नवांश|नवमांश/iu;
const THIRD_PARTY = /\b(?:his|her|their|someone else|another person|third.party|uski|uska|unki|unka)\b|(?:\b(?:sister|brother|mother|father|friend|child|daughter|son|wife|husband|partner|cousin|client|behen|bahen|bhai|dost|bet[ai]|pati|patni|mummy|papa)\b)|(?:उसकी|उसका|उनकी|उनका|बहन|भाई|दोस्त|बेट[ाी]|पिता|माता|पत्नी|पति)/iu;
const OTHER_SUBJECT = /(?:^|[.!?]\s+)(?!i\b|main\b|mai\b)(?:[\p{L}\p{M}]+\s+){1,4}(?:was born|ka janam|ki kundali)\b|\b[\p{L}\p{M}]+(?:'s|’s)\s+(?:dob|birth|d9|kundali)\b/iu;
const FIELD_LABEL = /\b(?:d\.?o\.?b|tob|pob|time of birth|date of birth|place of birth|birth\s*(?:date|time|place|details)|jan[am]+m?\s+(?:ka\s+samay|ki\s+(?:jagah|tarikh|tareekh|tithi))|(?:i was )?born)\b|जन्म\s*(?:तिथि|तारीख|दिनांक|समय|स्थान|स्थल|विवरण)|पैदा/iu;
const LABELS = new RegExp(FIELD_LABEL.source, "giu");
const UNKNOWN = /\b(?:don't know|do not know|not sure|unknown|pata nahi|nahi pata)\b|पता नहीं|नहीं पता/iu;
const CANCEL = /^(?:cancel|stop|skip|forget|never mind|rehne do|रहने दो|रद्द करें)[.!।\s]*$/iu;
const FOLLOW_UP = /^(?:(?:please |(?:can|could|would) you )?(?:show|open|calculate|analy[sz]e|tell me about)(?: it| that| (?:the|my|this) chart)?(?: again| now)?|continue|go ahead|yes|haan|batao|phir dikhao|दिखाइए|बताइए|हाँ)[.!?।\s]*$/iu;
const GLUE = /\b(?:my|mera|meri|mere|is|at|in|on|and|hai|hain|mein|me|hua|hui|tha|thi|baje)\b|(?:है|था|थी|बजे|में)/giu;
const SPACE = /^[\s,;:।.!?—-]+|[\s,;:।.!?—-]+$/gu;
const PLACE_SHAPE = /^[\p{L}\p{M}][\p{L}\p{M}\s,.'’-]{1,109}$/u;
const PLACE_REJECT = /\b(?:or|ya|maybe|possibly|either|tell|explain|show|career|want|need|please)\b|(?<![\p{L}\p{M}])(?:या|शायद)(?![\p{L}\p{M}])/iu;

export function resolveIntakePlace(value: string) {
  const city = value.replace(/प्रयागराज|इलाहाबाद/gu, "prayagraj").replace(/दिल्ली/gu, "delhi").replace(/भारत/gu, "India");
  const parts = city.split(",").map(normalizePlace);
  const matches = GAZETTEER.filter(({ names, country }) =>
    names.some((name) => {
      const alias = normalizePlace(name);
      return (parts.length === 1 && (parts[0] === alias || parts[0] === alias + " " + normalizePlace(country)))
        || (parts.length === 2 && parts[0] === alias && parts[1] === normalizePlace(country));
    }));
  if (matches.length !== 1) return null;
  const [place] = matches;
  const name = place!.names[0]!.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  return { pob: name, latitude: place!.lat, longitude: place!.lng, timezone: place!.tz };
}

export function classifyPrivateIntake(text: string, state: IntakeState | null, disclosed: boolean, extended = false) {
  const normalized = text.normalize("NFKC").replace(/\p{Cf}/gu, "");
  const tokens = extractBirthClockAndDate(normalized);
  const chart = CHART.test(normalized) && (PERSONAL.test(normalized)
    || (ACTION.test(normalized) && CHART_KIND.test(normalized) && !/\b(?:what is|meaning|how does)\b/iu.test(normalized)));
  const offer = offersBirthDetails(normalized);
  const thirdParty = THIRD_PARTY.test(normalized) || OTHER_SUBJECT.test(normalized);
  const pending = state?.mode === "pending";
  const labeled = FIELD_LABEL.test(normalized);
  const remainder = tokens.remainder.replace(LABELS, " ").replace(GLUE, " ").replace(SPACE, "").trim();
  const hasDateOrTime = tokens.dates.length > 0 || tokens.clocks.length > 0;
  const barePlace = PLACE_SHAPE.test(remainder) && remainder.trim().split(/\s+/u).length <= 7;
  const possiblePlace = barePlace && !PLACE_REJECT.test(remainder);
  const details = hasDateOrTime || labeled || disclosed || (pending && barePlace);
  const unknown = (pending || labeled) && UNKNOWN.test(normalized);

  if ((state && CANCEL.test(normalized)) || unknown) return { kind: "cancel", sensitive: details } as const;
  if (thirdParty && (chart || details || pending)) return { kind: "other", sensitive: true } as const;
  const asOfOnly = extended && mentionsTransit(normalized) && tokens.dates.length === 1 && tokens.clocks.length === 0 && !labeled;
  const interpretation = ((!hasDateOrTime && !disclosed) || asOfOnly) && !labeled
    ? interpretationIntent(normalized, state?.interpretation, extended) : null;
  if (interpretation?.kind === "private" || interpretation?.kind === "unsupported") {
    return { kind: interpretation.kind, sensitive: false } as const;
  }
  if (chart || offer || interpretation?.kind === "interpret") return {
    kind: "start", sensitive: (hasDateOrTime || labeled || disclosed) && !offer,
    interpretation: interpretation?.kind === "interpret" ? interpretation.intent : undefined,
  } as const;
  const concern = /^(?:(?:save|remember)\s+my (?:primary )?concern (?:is|:)|meri (?:mukhya )?chinta save karo:|मेरी (?:मुख्य )?चिंता सहेजें:)\s+(.{1,300})$/iu.exec(normalized)?.[1];
  if (concern && pending && !disclosed && !hasDateOrTime) {
    return { kind: "fields", sensitive: true, patch: { concern }, invalid: undefined } as const;
  }
  if (concern) return { kind: "form", sensitive: true } as const;
  if (state && FOLLOW_UP.test(normalized)) return { kind: "continue", sensitive: false } as const;
  if (!details) return null;
  if (!pending) return { kind: "form", sensitive: true } as const;

  const patch: SeekerPatch = {};
  const date = tokens.dates[0]?.value;
  if (tokens.dates.length === 1 && date && calendarDate(date) && +date.slice(0, 4) >= 1900 && +date.slice(0, 4) <= 2100) patch.dob = date;
  const clock = tokens.clocks[0]?.value;
  if (tokens.clocks.length === 1 && clock && !tokens.approximate) patch.tob = clock;
  const place = possiblePlace ? resolveIntakePlace(remainder) : null;
  if (place) Object.assign(patch, place);
  const invalid = (tokens.dates.length > 0 && !patch.dob) ? "dob"
    : (tokens.clocks.length > 0 && !patch.tob) ? "tob"
      : (remainder && !place && (barePlace || /birth\s*place|जन्म\s*स्थान/iu.test(normalized))) ? "pob" : undefined;
  return { kind: "fields", sensitive: true, patch, invalid } as const;
}

export function hasIntakeConflict(profile: SeekerProfileRow | null | undefined, patch: SeekerPatch) {
  if (!profile) return false;
  const sameCoordinates = patch.latitude === profile.latitude && patch.longitude === profile.longitude
    && patch.timezone === profile.timezone;
  const samePlace = sameCoordinates || normalizePlace(patch.pob ?? "") === normalizePlace(profile.pob ?? "");
  const confirmedPlace = profile.pob && profile.latitude != null && profile.longitude != null && profile.timezone;
  return Boolean((patch.concern && profile.concern && patch.concern !== profile.concern)
    || (patch.dob && profile.dob && patch.dob !== profile.dob)
    || (patch.tob && profile.tob && patch.tob.replace(/^(\d\d:\d\d):00$/u, "$1") !== profile.tob.replace(/^(\d\d:\d\d):00$/u, "$1"))
    || (patch.pob && profile.pob && (!samePlace || (confirmedPlace && !sameCoordinates))));
}

export function missingBirthFields(profile: SeekerProfileRow | null, patch: SeekerPatch): SeekerPatch {
  const fields: SeekerPatch = {};
  if (!profile?.dob && patch.dob) fields.dob = patch.dob;
  if (!profile?.tob && patch.tob) fields.tob = patch.tob;
  if (patch.concern && !profile?.concern) fields.concern = patch.concern;
  if (patch.pob && (!profile?.pob || profile.latitude == null || profile.longitude == null || !profile.timezone)) {
    Object.assign(fields, { pob: profile?.pob ?? patch.pob, latitude: patch.latitude, longitude: patch.longitude, timezone: patch.timezone });
  }
  return fields;
}

export function privateIntakeReply(profile: SeekerProfileRow | null | undefined, language: ConversationLanguage,
  reason: "start" | "saved" | "cancel" | "other" | "form" | "conflict" | "ready" | "failed" | "consent",
  invalid?: "dob" | "tob" | "pob") {
  const index = language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;
  if (reason === "consent") return [
    "You can choose whether eligible consultants may use your saved details in the private profile form.",
    "निजी प्रोफ़ाइल फ़ॉर्म में चुनें कि योग्य सलाहकार आपके सहेजे हुए विवरण इस्तेमाल कर सकते हैं या नहीं।",
    "Private profile form mein chunein ki eligible consultants aapki saved details use kar sakte hain ya nahi.",
  ][index]!;
  if (reason === "ready") return [
    "Your D1 and D9 charts are ready in your private Kundali panel. You can switch between them there.",
    "आपकी D1 और D9 कुंडली निजी कुंडली पैनल में तैयार हैं। आप वहाँ दोनों देख सकते हैं।",
    "Aapki D1 aur D9 kundali private Kundali panel mein taiyar hain. Wahan dono dekh sakte hain.",
  ][index]!;
  if (reason === "other") return [
    "This private profile is for your own birth details. Please leave the other person's details out of this room.",
    "यह निजी प्रोफ़ाइल आपके अपने जन्म विवरण के लिए है। कृपया किसी और के जन्म विवरण यहाँ साझा न करें।",
    "Yeh private profile aapke apne janm vivaran ke liye hai. Kisi aur ki details yahan share na karein.",
  ][index]!;
  if (reason === "cancel") return birthIntakeReply(profile, language, "unknown");
  if (reason === "form" || reason === "conflict" || reason === "failed") return [
    "I couldn't verify the chart input. Please check or update your own details in the private birth details form.",
    "कुंडली के लिए जानकारी की पुष्टि नहीं हुई। निजी जन्म विवरण फ़ॉर्म में अपनी जानकारी जाँचें या बदलें।",
    "Kundali ki details verify nahi hui. Private birth details form mein apni jaankari check ya update karein.",
  ][index]!;
  if (invalid === "pob" && profile?.dob && profile.tob && !profile.pob) return [
    "I couldn't identify one birthplace. Please give the city and country or select the place in the private birth details form.",
    "एक जन्म स्थान की पहचान नहीं हुई। शहर और देश बताइए या निजी जन्म विवरण फ़ॉर्म में जगह चुनिए।",
    "Ek birthplace identify nahi hua. Shehar aur desh batayein ya private birth details form mein jagah select karein.",
  ][index]!;
  const next = birthIntakeReply(profile, language, reason === "start" ? "offer" : "saved");
  if (reason !== "start") return next;
  return next + [
    " If you choose to share your own details here for this chart, they’ll be saved to your private profile for eligible Zeal consultants.",
    " इस कुंडली के लिए यहाँ अपना जन्म विवरण देने पर वह आपकी निजी प्रोफ़ाइल में सहेजा जाएगा और योग्य Zeal सलाहकार इसे इस्तेमाल कर सकेंगे।",
    " Is kundali ke liye yahan apni details denge, to woh aapki private profile mein save hongi aur eligible Zeal consultants unhe use kar sakenge.",
  ][index]!;
}

export { INTAKE_TTL };
