import { GAZETTEER, normalizePlace } from "@zeal/astrology";
import type { Env } from "../env";
import { calendarDate } from "../domain/result";
import type { SeekerPatch, SeekerProfileRow } from "../seeker-profile";
import { extractBirthClockAndDate, extractBirthFields, extractBirthName, extractPlacePhrase } from "../support/birth-data-detector";
import { birthIntakeReply, offersBirthDetails } from "../support/astrology-intake";
import { ianaZoneFor } from "./geo-timezone";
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
type PendingPlaceLookup = { id: string; query: string; allowCorrection: boolean };
export type IntakeState = {
  mode: IntakeMode;
  expiresAt: number;
  revision?: number;
  interpretation?: InterpretationIntent;
  placeLookup?: PendingPlaceLookup;
};
const INTAKE_TTL = 30 * 60_000;

// Private Worker-to-room binding. Room membership is checked before calling it.
export async function roomKundaliIntake(env: Env, room: string, user: string, mode?: IntakeMode | null,
  interpretation?: InterpretationIntent, revision?: number,
  lookup?: { placeLookup?: PendingPlaceLookup; consumeLookup?: string; expectedLookup?: string }) {
  const stub = env.CHAT_ROOM.get(env.CHAT_ROOM.idFromName(room));
  const response = await stub.fetch(new Request("https://room/kundali-intake", {
    method: "POST",
    body: JSON.stringify({ user, mode, interpretation, revision, ...lookup }),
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
const GLUE = /\b(?:my|mera|meri|mere|is|at|in|on|to|and|ko|ka|ki|ke|se|par|pe|main|mai|hum|actually|update|change|correct|edit|fix|replace|jan[am]+m?|paida|hai|hain|mein|me|hua|hui|tha|thi|baje|subah|suvah|savere|bhor|morning|dopahar|shaam|sham|evening|raa?t|night|city|shehar|shahar|place|jagah|time|samay|date|tarikh|tareekh|tithi|please|pls)\b|(?:को|का|की|के|से|पर|मैं|जन्म|पैदा|है|था|थी|बजे|में|हुआ|हुई|सुबह|सवेरे|भोर|दोपहर|शाम|रात|शहर|जगह|समय|तारीख)/giu;
const SPACE = /^[\s,;:।.!?—-]+|[\s,;:।.!?—-]+$/gu;
const PLACE_SHAPE = /^[\p{L}\p{M}][\p{L}\p{M}\s,.'’-]{1,109}$/u;
const AMBIGUOUS_PLACE = /\b(?:or|ya|maybe|possibly|either)\b|(?<![\p{L}\p{M}])(?:या|शायद)(?![\p{L}\p{M}])/iu;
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
    "Kya jagah dhoondhne ke liye main sirf aapka janm shehar ek external map service ko bhej sakti hoon? Haan ya nahi keh sakte hain.",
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

export function isBirthplaceLookupReply(text: string) {
  return Object.values(LOOKUP_REPLIES).some((replies) => replies.includes(text));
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

export function classifyPrivateIntake(text: string, state: IntakeState | null, disclosed: boolean, extended = false, isWestern = false) {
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
  const remainderPlace = possiblePlace ? resolveIntakePlace(remainder) : null;
  const detectedPlace = !remainderPlace && !AMBIGUOUS_PLACE.test(normalized) ? extractBirthFields(normalized) : null;
  const resolvedDetectedPlace = detectedPlace?.placeName ? resolveIntakePlace(detectedPlace.placeName) : null;
  const details = hasDateOrTime || labeled || disclosed || ((pending || chart) && (barePlace || Boolean(resolvedDetectedPlace)));
  const unknown = (pending || labeled) && UNKNOWN.test(normalized);
  const allowCorrection = CORRECTION.test(normalized);

  if ((state && CANCEL.test(normalized)) || unknown) return { kind: "cancel", sensitive: details } as const;
  if (thirdParty && (chart || details || pending)) return { kind: "other", sensitive: true } as const;
  const asOfOnly = extended && mentionsTransit(normalized) && tokens.dates.length === 1 && tokens.clocks.length === 0 && !labeled;
  const interpretation = ((!hasDateOrTime && !disclosed) || asOfOnly || chart) && !labeled
    ? interpretationIntent(normalized, state?.interpretation, extended, isWestern) : null;
  if (interpretation?.kind === "private" || interpretation?.kind === "unsupported") {
    return { kind: interpretation.kind, sensitive: false } as const;
  }

  const extractedName = extractBirthName(normalized);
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
  if (!combinedChartAndFields && (chart || offer || interpretation?.kind === "interpret")) return {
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
  const completeDetails = tokens.dates.length > 0 && tokens.clocks.length > 0 && hasPlaceInput;
  if (!pending && !combinedChartAndFields && !allowCorrection && !completeDetails) {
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
    interpretation: interpretation?.kind === "interpret" ? interpretation.intent
      : combinedChartAndFields ? ({ division: 1, topic: "overview", planets: [], degrees: false } satisfies InterpretationIntent) : undefined,
  } as const;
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
  if (!profile?.name && patch.name) fields.name = patch.name;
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
  invalid?: "dob" | "tob" | "pob", western = false) {
  const index = language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;
  if (reason === "consent") return [
    "You can choose whether eligible consultants may use your saved details in the private profile form.",
    "निजी प्रोफ़ाइल फ़ॉर्म में चुनें कि योग्य सलाहकार आपके सहेजे हुए विवरण इस्तेमाल कर सकते हैं या नहीं।",
    "Private profile form mein chunein ki eligible consultants aapki saved details use kar sakte hain ya nahi.",
  ][index]!;
  if (reason === "ready") return (western ? [
    "Your Western tropical natal chart is ready in your private chart panel.",
    "आपकी पाश्चात्य जन्म कुंडली निजी चार्ट पैनल में तैयार है।",
    "Aapka Western tropical natal chart private chart panel mein taiyar hai.",
  ] : [
    "Your D1 and D9 charts are ready in your private Kundali panel. You can switch between them there.",
    "आपकी D1 और D9 कुंडली निजी कुंडली पैनल में तैयार हैं। आप वहाँ दोनों देख सकते हैं।",
    "Aapki D1 aur D9 kundali private Kundali panel mein taiyar hain. Wahan dono dekh sakte hain.",
  ])[index]!;
  if (reason === "other") return [
    "This private profile is for your own birth details. Please leave the other person's details out of this room.",
    "यह निजी प्रोफ़ाइल आपके अपने जन्म विवरण के लिए है। कृपया किसी और के जन्म विवरण यहाँ साझा न करें।",
    "Yeh private profile aapke apne janm vivaran ke liye hai. Kisi aur ki details yahan share na karein.",
  ][index]!;
  if (reason === "cancel") return birthIntakeReply(profile, language, "unknown", western);
  if (reason === "form" || reason === "conflict" || reason === "failed") return (western ? [
    "I couldn't verify the natal chart input. Please check or update your own details in the private birth details form.",
    "जन्म चार्ट के लिए जानकारी की पुष्टि नहीं हुई। निजी जन्म विवरण फ़ॉर्म में अपनी जानकारी जाँचें या बदलें।",
    "Natal chart ki details verify nahi hui. Private birth details form mein apni jaankari check ya update karein.",
  ] : [
    "I couldn't verify the chart input. Please check or update your own details in the private birth details form.",
    "कुंडली के लिए जानकारी की पुष्टि नहीं हुई। निजी जन्म विवरण फ़ॉर्म में अपनी जानकारी जाँचें या बदलें।",
    "Kundali ki details verify nahi hui. Private birth details form mein apni jaankari check ya update karein.",
  ])[index]!;
  if (invalid === "pob" && profile?.dob && profile.tob && !profile.pob) return [
    "I couldn't identify one birthplace. Please give the city and country or select the place in the private birth details form.",
    "एक जन्म स्थान की पहचान नहीं हुई। शहर और देश बताइए या निजी जन्म विवरण फ़ॉर्म में जगह चुनिए।",
    "Ek birthplace identify nahi hua. Shehar aur desh batayein ya private birth details form mein jagah select karein.",
  ][index]!;
  const next = birthIntakeReply(profile, language, reason === "start" ? "offer" : "saved", western);
  return next;
}

export { INTAKE_TTL };
