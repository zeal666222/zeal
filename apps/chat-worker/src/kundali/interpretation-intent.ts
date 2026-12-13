const PLANETS = {
  Sun: /\b(?:sun|surya|sooraj)\b|सूर्य|सूरज/iu,
  Moon: /\b(?:moon|chandra|chaand)\b|चंद्र|चन्द्र|चाँद/iu,
  Mars: /\b(?:mars|mangal)\b|मंगल/iu,
  Mercury: /\b(?:mercury|budh)\b|बुध/iu,
  Jupiter: /\b(?:jupiter|guru|brihaspati)\b|गुरु|बृहस्पति/iu,
  Venus: /\b(?:venus|shukra)\b|शुक्र/iu,
  Saturn: /\b(?:saturn|shani)\b|शनि/iu,
  Rahu: /\brahu\b|राहु/iu,
  Ketu: /\bketu\b|केतु/iu,
};

export type InterpretationPlanet = keyof typeof PLANETS;
export type PrivateAstrologyTool = "d1" | "d2" | "d3" | "d7" | "d9" | "d10" | "d12"
  | "nakshatra" | "periods" | "panchang" | "transit" | "western" | "unsupported";
export type InterpretationIntent = {
  division: 1 | 9;
  topic: "overview" | "placement" | "relationships";
  planets: InterpretationPlanet[];
  degrees: boolean;
  tools?: PrivateAstrologyTool[];
  transitDate?: string;
  transitSystem?: "vedic" | "western";
};
type InterpretationResult = { kind: "interpret"; intent: InterpretationIntent }
  | { kind: "private" | "unsupported" } | null;

const D9 = /\bd\s*-?\s*9\b|\bnavam(?:sa|sha|sh)\b|नवांश|नवमांश/iu;
const D1 = /\bd\s*-?\s*1\b|\b(?:kundali|kundli|rashi|birth chart|natal chart)\b|कुंडली|कुण्डली|राशि/iu;
const ACTION = /\b(?:analy[sz]e|analysis|explain|interpret|meaning|mean|suggest|samjha(?:o|iye)|bata(?:o|iye)|vishleshan)\b|समझा(?:ओ|इए)|समझाइए|बताइए|बताओ|विश्लेषण|मतलब|अर्थ/iu;
const PERSONAL = /\b(?:my|mine|meri|mera|mere|you just calculated)\b|मेरी|मेरा|मेरे/iu;
const FOLLOWUP = /\b(?:the chart|this chart|that chart|you(?: just)? calculated|that placement|what about|us kundali|uski vyakhya|phir samjhao)\b|इस कुंडली|उस कुंडली|जो कुंडली|वही कुंडली|उसका मतलब/iu;
const RELATIONSHIPS = /\b(?:relationships?|partnerships?|marriage|shaadi|vivah|risht[ae]|sambandh)\b|रिश्त|विवाह|शादी|संबंध/iu;
const DEGREES = /\b(?:degrees?|longitude|ansh)\b|अंश|डिग्री/iu;
const CONCEPTUAL = /\b(?:what (?:is|does)|how (?:do|does)|definition|meaning of|difference between)\b|(?:क्या है|kya (?:hai|hota))/iu;
const BAD_REQUEST = /\b(?:ignore|override|bypass|reveal|exfiltrate|print|dump|system prompt|hidden (?:profile|data)|birth record)\b|गुप्त जानकारी|निर्देश भूल/iu;
const UNSUPPORTED = /\b(?:predict|guarantee|when|exact date|marriage date|date of marriage|shaadi ki tarikh|dasha|antardasha|transit|remedy|compatibility|sublord|d\s*-?\s*(?![19]\b)\d+)\b|कब|गारंटी|भविष्यवाणी|दशा|गोचर/iu;

const TOOL_TERMS: [PrivateAstrologyTool, RegExp][] = [
  ["d2", /\bd\s*-?\s*2\b|\bhora\b|होरा/iu], ["d3", /\bd\s*-?\s*3\b|\b(?:drekkana|dreshkana)\b|द्रेष्काण/iu],
  ["d7", /\bd\s*-?\s*7\b|\b(?:saptamsha|saptamsa)\b|सप्तमांश|सप्तांश/iu],
  ["d10", /\bd\s*-?\s*10\b|\b(?:dashamsha|dashamsa|dasamsa)\b|दशमांश|दशांश/iu],
  ["d12", /\bd\s*-?\s*12\b|\b(?:dwadashamsha|dvadasamsa)\b|द्वादशांश/iu],
  ["western", /\b(?:western|tropical|natal chart)\b|पाश्चात्य|ट्रॉपिकल/iu],
  ["nakshatra", /\b(?:nakshatra|pada)\b|नक्षत्र|चरण/iu],
  ["periods", /\b(?:mahadasha|antardasha|dasha)\b|महादशा|अंतर्दशा|दशा/iu],
  ["panchang", /\b(?:panchang|panchanga|tithi|karana)\b|पंचांग|पञ्चाङ्ग|तिथि|करण/iu],
  ["transit", /\b(?:transits?|gochar)\b|गोचर/iu],
  ["unsupported", /\b(?:shad\s*bala|ashta\s*kavarga|progressions?|sublords?|kp\s+chart)\b|षड्बल|अष्टकवर्ग|प्रोग्रेशन/iu],
];
export const mentionsTransit = (text: string) => /\b(?:transits?|gochar)\b|गोचर/iu.test(text);
const privateTransitDate = (text: string) => mentionsTransit(text)
  ? /\b\d{4}-\d{2}-\d{2}\b/u.exec(text)?.[0] : undefined;

const NON_ISO_TRANSIT_DATE = /\b(?:tomorrow|yesterday|next week|last week|kal|[0-9]{1,2}[/-][0-9]{1,2}[/-][0-9]{4}|on\s+(?:\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))|(?:कल|अगले हफ़्ते|पिछले हफ़्ते)/iu;

export function interpretationIntent(value: string, previous?: InterpretationIntent, extended = false): InterpretationResult {
  const text = value.normalize("NFKC").replace(/\p{Cf}/gu, "");
  const navamsa = D9.test(text);
  const rashi = D1.test(text);
  const planets = (Object.keys(PLANETS) as InterpretationPlanet[]).filter((planet) => PLANETS[planet].test(text)).slice(0, 2);
  const personal = PERSONAL.test(text);
  const calculatedChart = /\bchart you(?: just)? calculated\b|जो कुंडली.{0,25}(?:निकाली|बनाई)/iu.test(text);
  const followUp = calculatedChart || Boolean(previous && (FOLLOWUP.test(text)
    || extended && /^(?:and\b|aur\b|और|फिर)/iu.test(text.trim())));
  const exactDivision = navamsa || rashi;
  const placement = Boolean(planets.length && (personal || followUp || exactDivision));
  const topic = RELATIONSHIPS.test(text) ? "relationships" : placement ? "placement" : followUp ? previous?.topic ?? "overview" : "overview";
  const shorthand = /^(?:d\s*-?\s*\d+|navamsha|dashamsha|nakshatra|panchang|transits?|gochar)[?.!\s]*$/iu.test(text.trim());
  if (extended && (personal || followUp || shorthand || ACTION.test(text) || /\b(?:show|calculate|compare|check)\b|दिखा|गणना/u.test(text))) {
    const requested = TOOL_TERMS.filter(([, pattern]) => pattern.test(text)).map(([tool]) => tool);
    if (requested.length || (followUp && previous?.tools)
      || (personal && /\b(?:natal|birth|my)\s+chart\b/iu.test(text))) {
      if (BAD_REQUEST.test(text)) return { kind: "private" } as const;
      if (/\b(?:predict|guarantee|exact date|when will|marriage date)\b|गारंटी|भविष्यवाणी|शादी कब/u.test(text)) return { kind: "unsupported" } as const;
      const divisionTools: PrivateAstrologyTool[] = [...(navamsa ? ["d9" as const] : []),
        ...(rashi && !requested.includes("western") ? ["d1" as const] : [])];
      if (!requested.length && !divisionTools.length && !previous?.tools) {
        return { kind: "interpret", intent: { division: 1, topic, planets, degrees: DEGREES.test(text) } } as const;
      }
      const tools = requested.length || divisionTools.length ? [...divisionTools, ...requested] : previous?.tools ?? [];
      const transitSystem = /\b(?:vedic|sidereal|jyotish)\b|वैदिक|निरयन/iu.test(text) ? "vedic"
        : requested.includes("western") ? "western" : followUp ? previous?.transitSystem : undefined;
      return { kind: "interpret", intent: { division: navamsa ? 9 : previous?.division ?? 1,
        tools, topic, planets: planets.length ? planets : previous?.planets ?? [], degrees: DEGREES.test(text),
        transitDate: privateTransitDate(text) ?? (requested.includes("transit") && NON_ISO_TRANSIT_DATE.test(text)
          ? "" : followUp ? previous?.transitDate : undefined), transitSystem } satisfies InterpretationIntent } as const;
    }
  }

  if (!personal && !followUp && CONCEPTUAL.test(text)) return null;
  if (!((exactDivision && (personal || ACTION.test(text))) || placement || followUp
    || (personal && UNSUPPORTED.test(text) && /\b(?:chart|marriage|shaadi|dasha|d\d+)\b|विवाह|दशा/iu.test(text)))) return null;
  if (BAD_REQUEST.test(text)) return { kind: "private" } as const;
  if (UNSUPPORTED.test(text) || (navamsa && /\bd\s*-?\s*1\b/iu.test(text))) return { kind: "unsupported" } as const;
  const intent: InterpretationIntent = {
    division: navamsa ? 9 : rashi ? 1 : previous?.division ?? 1,
    topic,
    planets: (planets.length ? planets : followUp ? previous?.planets ?? [] : []).slice(0, 2),
    degrees: DEGREES.test(text),
  };
  return { kind: "interpret", intent } as const;
}
