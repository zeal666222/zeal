// ============================================================================
// Birth Data Detector — Parses natural language messages for birth data
// ============================================================================
// Detects patterns like:
//   "I was born on 2 October 1969 at 7pm in Porbandar, India"
//   "Birth: 1969-10-02, 19:00, Porbandar"
//   "1869-10-02 19:00 Porbandar India"
// ============================================================================

import { GAZETTEER } from "@zeal/astrology";

export interface DetectedBirthData {
  birthDate: string; // YYYY-MM-DD
  birthTime?: string; // HH:MM[:SS] (24h), absent when unknown
  birthPlace: { lat: number; lng: number };
  placeName: string;
  timezone?: string;
  timePrecision?: "approximate";
  confidence: "high" | "medium" | "low";
}

// ─── Date patterns ────────────────────────────────────────────────────────────

const DATE_PATTERNS: Array<{ regex: RegExp; extract: (m: RegExpMatchArray) => string }> = [
  // ISO: 1969-10-02 or 1969/10/02
  {
    regex: /\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/,
    extract: (m) => {
      const y = m[1] ?? "2000";
      const mo = (m[2] ?? "01").padStart(2, "0");
      const d = (m[3] ?? "01").padStart(2, "0");
      return `${y}-${mo}-${d}`;
    },
  },
  // DD-MM-YYYY or DD/MM/YYYY
  {
    regex: /\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/,
    extract: (m) => {
      const d = (m[1] ?? "01").padStart(2, "0");
      const mo = (m[2] ?? "01").padStart(2, "0");
      const y = m[3] ?? "2000";
      return `${y}-${mo}-${d}`;
    },
  },
  // "2 October 1969", "Oct 2, 1969", "2nd Oct, 1969"
  {
    regex: /\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?),?\s+(\d{4})\b/i,
    extract: (m) => {
      const months: Record<string, string> = {
        jan: "01", january: "01", feb: "02", february: "02", mar: "03", march: "03",
        apr: "04", april: "04", may: "05", jun: "06", june: "06", jul: "07", july: "07",
        aug: "08", august: "08", sep: "09", september: "09", oct: "10", october: "10",
        nov: "11", november: "11", dec: "12", december: "12",
      };
      const d = (m[1] ?? "01").padStart(2, "0");
      const mo = months[m[2]?.toLowerCase() ?? "jan"] ?? "01";
      const y = m[3] ?? "2000";
      return `${y}-${mo}-${d}`;
    },
  },
  // "October 2, 1969"
  {
    regex: /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i,
    extract: (m) => {
      const months: Record<string, string> = {
        jan: "01", january: "01", feb: "02", february: "02", mar: "03", march: "03",
        apr: "04", april: "04", may: "05", jun: "06", june: "06", jul: "07", july: "07",
        aug: "08", august: "08", sep: "09", september: "09", oct: "10", october: "10",
        nov: "11", november: "11", dec: "12", december: "12",
      };
      const mo = months[m[1]?.toLowerCase() ?? "jan"] ?? "01";
      const d = (m[2] ?? "01").padStart(2, "0");
      const y = m[3] ?? "2000";
      return `${y}-${mo}-${d}`;
    },
  },
];

// ─── Time patterns ────────────────────────────────────────────────────────────

const TIME_PATTERNS: Array<{ regex: RegExp; extract: (m: RegExpMatchArray) => string | null }> = [
  // 12h WITH marker FIRST — otherwise "7:00 pm" is matched by the bare 24h
  // pattern and silently becomes 07:00 (a PM birth read as AM).
  {
    regex: /(?<![\p{L}\p{N}.:])(\d{1,2})(?:[:.](\d{2}))?\s*(?:a\.?m\.?|p\.?m\.?)(?![\p{L}\p{N}])/iu,
    extract: (m) => {
      const h12 = parseInt(m[1] ?? "0", 10);
      const min = m[2] ?? "00";
      if (h12 < 1 || h12 > 12) return null;
      const isPm = /p/i.test(m[0]);
      const h = isPm ? (h12 === 12 ? 12 : h12 + 12) : (h12 === 12 ? 0 : h12);
      const mm = parseInt(min, 10);
      if (mm < 0 || mm > 59) return null;
      return `${String(h).padStart(2, "0")}:${min}`;
    },
  },
  // 24h: 19:00 or 19:00:00
  {
    regex: /(?<![\d.:])(\d{1,2}):(\d{2})(?::(\d{2}))?(?![\d:]|\s*[ap]\.?m\b)/iu,
    extract: (m) => {
      const h = parseInt(m[1] ?? "0", 10);
      const min = parseInt(m[2] ?? "0", 10);
      const seconds = m[3];
      if (h > 23 || min > 59 || (seconds !== undefined && Number(seconds) > 59)) return null;
      return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}${seconds ? ":" + seconds : ""}`;
    },
  },
];

// ─── Known cities (lat/lng) ──────────────────────────────────────────────────

const KNOWN_CITIES: Record<string, { lat: number; lng: number; timezone: string }> = {};
for (const place of GAZETTEER) {
  for (const alias of place.names) {
    KNOWN_CITIES[alias.toLowerCase()] ??= { lat: place.lat, lng: place.lng, timezone: place.tz };
  }
}
Object.assign(KNOWN_CITIES, {
  "new delhi": { lat: 28.6139, lng: 77.209, timezone: "Asia/Kolkata" },
  "calcutta": { lat: 22.5726, lng: 88.3639, timezone: "Asia/Kolkata" },
  "madras": { lat: 13.0827, lng: 80.2707, timezone: "Asia/Kolkata" },
  "benares": { lat: 25.3176, lng: 82.9739, timezone: "Asia/Kolkata" },
  "los angeles": { lat: 34.0522, lng: -118.2437, timezone: "America/Los_Angeles" },
  "chicago": { lat: 41.8781, lng: -87.6298, timezone: "America/Chicago" },
  "toronto": { lat: 43.6532, lng: -79.3832, timezone: "America/Toronto" },
  "melbourne": { lat: -37.8136, lng: 144.9631, timezone: "Australia/Melbourne" },
  "berlin": { lat: 52.52, lng: 13.405, timezone: "Europe/Berlin" },
  "moscow": { lat: 55.7558, lng: 37.6173, timezone: "Europe/Moscow" },
  "kathmandu": { lat: 27.7172, lng: 85.324, timezone: "Asia/Kathmandu" },
  "colombo": { lat: 6.9271, lng: 79.8612, timezone: "Asia/Colombo" },
  "dhaka": { lat: 23.8103, lng: 90.4125, timezone: "Asia/Dhaka" },
  "karachi": { lat: 24.8607, lng: 67.0011, timezone: "Asia/Karachi" },
  "lahore": { lat: 31.5204, lng: 74.3587, timezone: "Asia/Karachi" },
});

// ─── Main detection function ──────────────────────────────────────────────────

const cityMatchers = Object.entries(KNOWN_CITIES).sort(([a], [b]) => b.length - a.length)
  .map(([city, data]) => ({
    city, data,
    pattern: new RegExp(`(?:^|[^\\p{L}])${city.replace(/[.*+?^$${}()|[\]\\]/g, "\\$&")}(?:$|[^\\p{L}])`, "u"),
  }));
const hindiMonths = ["जनवरी", "फरवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"];
const englishMonths = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const hindiMonth = new RegExp(hindiMonths.join("|"), "gu");

const romanMonths = ["janvari", "farvari", "march", "aprail", "mai", "joon", "julai", "agast", "sitambar", "aktubar", "navambar", "disambar"];

export function extractBirthClockAndDate(message: string) {
  const text = message.normalize("NFKC").replace(/\p{Cf}/gu, "").toLowerCase()
    .replace(/[०-९]/gu, (digit) => String(digit.charCodeAt(0) - 0x966))
    .replace(/फ़रवरी|सितम्बर|नवम्बर/gu, (month) => ({ "फ़रवरी": "फरवरी", "सितम्बर": "सितंबर", "नवम्बर": "नवंबर" })[month]!)
    .replace(hindiMonth, (month) => englishMonths[hindiMonths.indexOf(month)]!.toLowerCase())
    .replace(/(?<=\d\s)(janvari|farvari|fervari|march|aprail|mai|joon|julai|agast|sitambar|aktubar|navambar|disambar)(?=,?\s+\d{4}\b)/gu,
      (month) => englishMonths[romanMonths.indexOf(month === "fervari" ? "farvari" : month)]!.toLowerCase())
    .replace(/(?<![\p{L}\p{N}])(?:su[bv]ah|savere|bhor|morning|सुबह|सवेरे|भोर|shaam|sham|evening|शाम|dopahar|दोपहर|raa?t|night|रात)\s+(\d{1,2}(?:[.:]\d{2})?)(?:\s*(?:baje|बजे))?/gu,
      (phrase, time: string) => time + (/^(?:su[bv]ah|savere|bhor|morning|सुबह|सवेरे|भोर)/u.test(phrase) ? " am" : " pm"));

  const dates = DATE_PATTERNS.flatMap(({ regex, extract }) =>
    Array.from(text.matchAll(new RegExp(regex.source, regex.flags + "g")), (match) => ({ raw: match[0], value: extract(match) })));
  const dateFree = dates.reduce((value, date) => value.replace(date.raw, " "), text);
  const clocks = TIME_PATTERNS.flatMap(({ regex, extract }) =>
    Array.from(dateFree.matchAll(new RegExp(regex.source, regex.flags + "g")), (match) => ({ raw: match[0], value: extract(match) })));
  if (!clocks.length && (dates.length || /^(?:\s*\d{1,2}\.\d{2}\s*(?:baje|बजे)?\s*$)|(?:birth\s*time|tob|janam ka samay|जन्म\s*समय|\b\d{1,2}\.\d{2}\s*(?:baje|बजे))/iu.test(dateFree))) {
    const match = /(?<![\d.:])(\d{1,2})\.(\d{2})(?:\s*(?:baje|बजे))?(?![\d.:])/iu.exec(dateFree);
    if (match) {
      const [, hours, minutes] = match;
      clocks.push({ raw: match[0], value: Number(hours) < 24 && Number(minutes) < 60
        ? hours!.padStart(2, "0") + ":" + minutes : null });
    }
  }
  const remainder = clocks.reduce((value, clock) => value.replace(clock.raw, " "), dateFree);
  const approximate = /(?:\b(?:about|around|approx(?:imately)?|roughly)\s+\d|लगभग\s*[०-९0-9]|karib\s+\d)/iu.test(message);
  return { text, dates, clocks, remainder, approximate };
}

export function extractBirthFields(message: string, placeOnly = false) {
  const { text: lower, dates, clocks, approximate } = extractBirthClockAndDate(message);
  const birthDate = dates[0]?.value ?? null;
  const birthTime = clocks[0]?.value ?? null;
  const astrologyKeywords = [
    "born", "birth", "janam", "janma", "jatak",
    "ascendant", "rising sign", "moon sign", "sun sign",
    "horoscope", "kundli", "kundali", "chart",
    "rashi", "navamsa", "dasha", "mahadasha",
    "nakshatra", "lagna", "astrology", "vedic",
    "birth date", "birth time", "birth place",
    "date of birth", "time of birth", "place of birth",
    "i was born", "my birth",
  ];

  const hasAstrologyContext = astrologyKeywords.some((kw) => lower.includes(kw));

  // Extract place
  let placeName: string | null = null;
  let placeCoords: { lat: number; lng: number } | null = null;
  let timezone: string | undefined;

  for (const { city, data, pattern } of cityMatchers) {
    const match = placeOnly ? lower.trim().replace(/[.!?।]+$/u, "") === city
      : pattern.test(lower);
    if (match) {
      placeName = city;
      placeCoords = { lat: data.lat, lng: data.lng };
      timezone = data.timezone;
      break;
    }
  }

  return { birthDate, birthTime, placeName, placeCoords, timezone, approximate, hasAstrologyContext };
}

const NON_NAME = /\b(?:born|paida|janam|janm|from|in|at|on|trying|looking|asking|not|here|ready|confused|worried|stressed|career|marriage|love|kundali|chart|horoscope)\b/iu;

/** Extract seeker's self-stated name from natural English, Hindi, or Hinglish sentences. */
export function extractBirthName(message: string): string | null {
  const normalized = message.normalize("NFKC").replace(/\p{Cf}/gu, "").trim();
  const patterns = [
    /(?:^|[.!?,;\n]\s*)(?:my\s+name\s+is|i\s+am|i['’]m|name\s*[:=-])\s+([\p{L}\p{M}][\p{L}\p{M} .'-]{1,50}?)(?=\s*(?:,|।|\.|!|\?|\n|;|\b(?:and|aur|born|paida|janam|janm|dob|d\.?o\.?b|date|from|in|at|on|hai|hoon|hu)\b|$))/iu,
    /(?:^|[.!?,;\n]\s*)(?:mera\s+naam|main|mai|मेरा\s+नाम|मैं)\s+([\p{L}\p{M}][\p{L}\p{M} .'-]{1,50}?)(?=\s*(?:,|।|\.|!|\?|\n|;|\b(?:hai|hoon|hu|born|paida|janam|janm|ka|ki|ke|ko|se)\b|है|हूँ|हूं|$))/iu,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(normalized);
    const candidate = match?.[1]?.trim();
    if (!candidate || candidate.length < 2 || candidate.length > 50) continue;
    if (NON_NAME.test(candidate)) continue;
    if (candidate.split(/\s+/u).length > 4) continue;
    return candidate;
  }
  return null;
}

const NON_PLACE_WORD = /\b(?:astrology|jyotish|tarot|numerology|palmistry|vastu|horoscope|kundal[iy]|kundli|chart|career|marriage|love|life|work|general|traditional|hindi|english|hinglish)\b/iu;

/** Extract a candidate birthplace phrase from natural sentences (supports multi-part Town, State, Country). */
export function extractPlacePhrase(message: string, remainder?: string, allowPreposition = false): string | null {
  const normalized = message.normalize("NFKC").replace(/\p{Cf}/gu, "");
  const explicitPatterns = [
    /(?:\b(?:birth\s*place|place\s+of\s+birth|pob|jan[am]+m?\s+(?:ki\s+jagah|ka\s+sthan|sthan)|जन्म\s*(?:स्थान|स्थल))\s*[:=-]?\s*)([\p{L}\p{M}][\p{L}\p{M}\s,.'’-]{1,80}?)(?=\s*(?:[।.!?\n;]|\b(?:and|aur|born|on|at|dob|time|samay|date|tarikh|tareekh|hai|tha|thi|mein|me|hua|hui|please|pls|tell|show|explain|analyze|analyse|career|marriage|love|d\s*-?\s*\d+|kundal[iy]|kundli|chart|batao|bataiye|dekho|samjhao)\b|में|हुआ|हुई|था|थी|है|$))/iu,
    /(?:\b(?:born\s+(?:in|at)|paida\s+(?:in|at)?)\s+)([\p{L}\p{M}][\p{L}\p{M}\s,.'’-]{1,80}?)(?=\s*(?:[।.!?\n;]|\b(?:and|aur|on|at|dob|time|samay|date|tarikh|tareekh|hai|tha|thi|mein|me|hua|hui|please|pls|tell|show|explain|analyze|analyse|career|marriage|love|d\s*-?\s*\d+|kundal[iy]|kundli|chart|batao|bataiye|dekho|samjhao)\b|में|हुआ|हुई|था|थी|है|$))/iu,
    ...(allowPreposition ? [
      /(?:\b(?:in|at|from)\s+)([\p{L}\p{M}][\p{L}\p{M}\s,.'’-]{1,80}?)(?=\s*(?:[।.!?\n;]|\b(?:and|aur|on|at|dob|time|samay|date|tarikh|tareekh|hai|tha|thi|mein|me|hua|hui|please|pls|tell|show|explain|analyze|analyse|career|marriage|love|d\s*-?\s*\d+|kundal[iy]|kundli|chart|batao|bataiye|dekho|samjhao)\b|में|हुआ|हुई|था|थी|है|$))/iu,
    ] : []),
    /(?:^|[\s,])([\p{L}\p{M}][\p{L}\p{M}\s,.'’-]{1,80}?)(?=\s+(?:mein|me|में)\s+(?:paida|hua|hui|jan[am]+m?|हुआ|हुई))/iu,
  ];
  const LEADING_PLACE_GLUE = /^(?:baje|am|pm|ko|at|on|in|from|subah|shaam|raat|dopahar|morning|evening|night|noon|mera|meri|my|jan[am]+m?|born|paida|on)\b[\s,:-]*/iu;
  for (const pattern of explicitPatterns) {
    const m = pattern.exec(normalized);
    let raw = m?.[1]?.replace(/^[\s,:-]+|[\s,:-]+$/gu, "").trim();
    while (raw && LEADING_PLACE_GLUE.test(raw)) {
      raw = raw.replace(LEADING_PLACE_GLUE, "").replace(/^[\s,:-]+|[\s,:-]+$/gu, "").trim();
    }
    if (raw && raw.length >= 2 && raw.split(/\s+/u).length <= 8 && !/\p{Nd}/u.test(raw) && !NON_PLACE_WORD.test(raw)) {
      return raw;
    }
  }
  if (remainder) {
    const cleaned = remainder.replace(/^[\s,;:.।!?—-]+|[\s,;:.।!?—-]+$/gu, "").trim();
    if (cleaned && cleaned.length >= 2 && /^[\p{L}\p{M}][\p{L}\p{M}\s,.'’-]{1,80}$/u.test(cleaned)
      && cleaned.split(/\s+/u).length <= 7 && !NON_PLACE_WORD.test(cleaned)) {
      return cleaned;
    }
  }
  return null;
}

export function detectBirthData(message: string): DetectedBirthData | null {
  const { birthDate, birthTime, placeName, placeCoords, timezone, approximate, hasAstrologyContext } = extractBirthFields(message);
  const hasDate = birthDate !== null;
  const hasTime = birthTime !== null;
  const hasPlace = placeName !== null && placeCoords !== null;

  if (!hasDate || !hasTime || !hasPlace) {
    // Need at least date + time, or date + place with astrology context
    if (!hasDate) return null;
    if (!hasTime && !hasPlace) return null;
    if (!hasTime && !hasAstrologyContext) return null;
  }

  // If we have date + time but no place, we can't compute a chart
  if (!placeCoords) return null;

  // Bound parsing to the local chart interface date range.
  const year = parseInt((birthDate ?? "").slice(0, 4), 10);
  if (year < 1900 || year > 2100) return null;

  const confidence = hasDate && hasTime && hasPlace && hasAstrologyContext
    ? "high"
    : hasDate && hasTime && hasPlace
      ? "medium"
      : "low";

  return {
    birthDate: birthDate!,
    birthTime: birthTime ?? undefined,
    birthPlace: placeCoords!,
    placeName: placeName!,
    timezone,
    ...(approximate ? { timePrecision: "approximate" as const } : {}),
    confidence,
  };
}
