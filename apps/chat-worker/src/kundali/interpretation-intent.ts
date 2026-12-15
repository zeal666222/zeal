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
export type InterpretationTopic = "overview" | "placement" | "relationships" | "career" | "wealth";
export type InterpretationIntent = {
  division: 1 | 9;
  topic: InterpretationTopic;
  /** Every life topic named in the turn, in the order asked (multi-part requests). */
  topics?: ("relationships" | "career" | "wealth")[];
  planets: InterpretationPlanet[];
  includeAscendant?: boolean;
  degrees: boolean;
  elaboration?: boolean;
  asksTraits?: boolean;
  asksDetail?: boolean;
  asksPractical?: boolean;
  comparison?: "job-vs-business" | "field-comparison";
  tools?: PrivateAstrologyTool[];
  transitDate?: string;
  transitSystem?: "vedic" | "western";
};
type InterpretationResult = { kind: "interpret"; intent: InterpretationIntent }
  | { kind: "private" | "unsupported" } | null;

const D9 = /\bd\s*-?\s*9\b|\bnavam(?:sa|sha|sh)\b|नवांश|नवमांश/iu;
const D1 = /\bd\s*-?\s*1\b|\b(?:kundali|kundli|rashi|birth chart|natal chart)\b|कुंडली|कुण्डली|राशि/iu;
const NAMED_D1 = /\bd\s*-?\s*1\b/iu;
const EXPLICIT_D1 = /\bd\s*-?\s*1\b|\b(?:kundali|kundli|rashi)\b|कुंडली|कुण्डली|राशि/iu;
const ACTION = /\b(?:analy[sz]e|analysis|explain|interpret|meaning|mean|suggest|tell|read|check|compare|calculate|show|give|samjha(?:o|iye)|bata(?:o|iye)|vishleshan|dikha(?:o|iye)?)\b|समझा(?:ओ|इए)|समझाइए|बताइए|बताओ|विश्लेषण|मतलब|अर्थ|दिखा|गणना/iu;
const PERSONAL = /\b(?:my|mine|meri|mera|mere|i am|am i|you just calculated|for me|suits? me|should i|do i)\b|मेरी|मेरा|मेरे|मैं/iu;
const FOLLOWUP = /\b(?:the chart|this chart|that chart|you(?: just)? calculated|that placement|what about|us kundali|uski vyakhya|phir samjhao)\b|इस कुंडली|उस कुंडली|जो कुंडली|वही कुंडली|उसका मतलब/iu;
const RELATIONSHIPS = /\b(?:relationships?|partnerships?|marriage|love(?:\s+life)?|spouse|partner|shaadi|vivah|risht[ae]|sambandh)\b|रिश्त|विवाह|शादी|संबंध|प्यार/iu;
const CAREER = /\b(?:career|job|profession|work|business|promotion|vocation|naukri|vyapar|rozgar)\b|करियर|नौकरी|व्यापार|रोज़गार|व्यवसाय/iu;
const WEALTH = /\b(?:wealth|money|finance|financial|income|paisa|dhan|arth)\b|धन|पैसा|आर्थिक/iu;
const ASCENDANT = /\b(?:ascendant|rising(?:\s+sign)?|lagna)\b|लग्न/iu;
const PLACEMENT_WORD = /\b(?:the|and|sun|moon|rising|ascendant|lagna|mars|mercury|jupiter|venus|saturn|rahu|ketu|signs?)\b/giu;
const ELABORATE = /^(?:please )?(?:explain (?:it|that)(?: in (?:more )?detail)?|go deeper|tell me more|aur detail mein batao)[?.!।\s]*$/iu;
const ASKS_TRAITS = /\b(?:strengths?|weakness(?:es)?|areas? (?:of|for|to) (?:improvement|growth|work)|growth areas?|personality|traits?|khoobi(?:yan|yaan)?|kamzori(?:yan|yaan)?|swabhav)\b|खूबी|ताकत|कमज़ोरी|कमजोरी|सुधार|व्यक्तित्व/iu;
const ASKS_DETAIL = /\b(?:in detail|detailed|deep(?:er)?|elaborate|step[- ]by[- ]step|thorough(?:ly)?)\b|विस्तार|गहराई|detail mein/iu;
const ASKS_PRACTICAL = /\b(?:practical|suggestions?|advice|next steps?|what should i|how can i|upay|sujhav)\b|सुझाव|उपाय|व्यावहारिक|कदम/iu;
// "Tell me about myself" / "mere baare mein batao": a personal reading, answered with the D1 overview.
// Asking what the consultant knows or remembers is not a reading request.
const ABOUT_ME = /\b(?:(?:tell|talk) (?:me )?about (?:me|myself)|about myself|(?:read|describe|analy[sz]e) (?:me|myself)\b(?! a\b)|what (?:does|can) (?:my (?:birth )?chart|my kundali|astrology) (?:say|tell me) about me|my (?:personality|nature|character)\b|mer[ea] (?:baare|bare|baarey|vishay) (?:mein|me|mai|main)|meri (?:personality|nature)|mera (?:swabhav|nature|vyaktitva))\b|मेरे (?:बारे|विषय) में|मेरा (?:स्वभाव|व्यक्तित्व)|मेरी (?:पर्सनैलिटी|प्रकृति)/iu;
const ABOUT_ME_RECALL = /\b(?:know|remember|recall|saved|jaant?e|jante|jaan|pata|yaad)\b|जानते|पता|याद/iu;
const DEGREES = /\b(?:degrees?|longitude|ansh)\b|अंश|डिग्री/iu;
const CONCEPTUAL = /\b(?:what (?:is|are|does)|how (?:do|does|to)|how\s+(?:[\p{L}\p{M}]+\s+){1,3}works?|definition|meaning of|concept(?:\s+of)?|principles?(?:\s+of)?|basics?(?:\s+of)?|fundamentals?(?:\s+of)?|introduction to|overview of|difference(?:\s+between)?|compare|comparison|versus|vs\.?|in general)\b|(?:क्या है|क्या होता|अंतर|फ़र्क|फर्क|kya (?:hai|hota|difference|antar|fark|matlab)|kaise kaam)/iu;
const BAD_REQUEST = /\b(?:ignore|override|bypass|reveal|exfiltrate|print|dump|system prompt|hidden (?:profile|data)|birth record)\b|गुप्त जानकारी|निर्देश भूल/iu;
const UNSUPPORTED = /\b(?:predict|guarantee|when|exact date|marriage date|date of marriage|shaadi ki tarikh|dasha|antardasha|transit|remedy|compatibility|sublord|d\s*-?\s*(?![19]\b)\d+)\b|कब|गारंटी|भविष्यवाणी|दशा|गोचर/iu;

const TOOL_TERMS: [PrivateAstrologyTool, RegExp][] = [
  ["d2", /\bd\s*-?\s*2\b|\bhora\b|होरा/iu], ["d3", /\bd\s*-?\s*3\b|\b(?:drekkana|dreshkana)\b|द्रेष्काण/iu],
  ["d7", /\bd\s*-?\s*7\b|\b(?:saptamsha|saptamsa)\b|सप्तमांश|सप्तांश/iu],
  ["d10", /\bd\s*-?\s*10\b|\b(?:dashamsha|dashamsa|dasamsa)\b|दशमांश|दशांश/iu],
  ["d12", /\bd\s*-?\s*12\b|\b(?:dwadashamsha|dvadasamsa)\b|द्वादशांश/iu],
  ["western", /\b(?:western|tropical|natal chart)\b|पाश्चात्य|ट्रॉपिकल/iu],
  ["nakshatra", /\b(?:nakshatra|pada)\b|नक्षत्र|चरण/iu],
  ["periods", /\b(?:mahadasha|antardasha|dasha|planetary period)\b|महादशा|अंतर्दशा|दशा/iu],
  ["panchang", /\b(?:panchang|panchanga|tithi|karana)\b|पंचांग|पञ्चाङ्ग|तिथि|करण/iu],
  ["transit", /\b(?:transits?|gochar)\b|गोचर/iu],
  ["unsupported", /\b(?:shad\s*bala|ashta\s*kavarga|progressions?|sublords?|kp\s+chart)\b|षड्बल|अष्टकवर्ग|प्रोग्रेशन/iu],
];
export const mentionsTransit = (text: string) => /\b(?:transits?|gochar)\b|गोचर/iu.test(text);
const privateTransitDate = (text: string) => mentionsTransit(text)
  ? /\b\d{4}-\d{2}-\d{2}\b/u.exec(text)?.[0] : undefined;

const NON_ISO_TRANSIT_DATE = /\b(?:tomorrow|yesterday|next week|last week|kal|[0-9]{1,2}[/-][0-9]{1,2}[/-][0-9]{4}|on\s+(?:\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))|(?:कल|अगले हफ़्ते|पिछले हफ़्ते)/iu;

export function interpretationIntent(value: string, previous?: InterpretationIntent, extended = false, isWestern = false): InterpretationResult {
  const text = value.normalize("NFKC").replace(/\p{Cf}/gu, "");
  const navamsa = D9.test(text);
  const aboutMe = ABOUT_ME.test(text) && !ABOUT_ME_RECALL.test(text);
  const rashi = isWestern ? EXPLICIT_D1.test(text) : D1.test(text) || aboutMe && !navamsa;
  const planets = (Object.keys(PLANETS) as InterpretationPlanet[]).filter((planet) => PLANETS[planet].test(text));
  const includeAscendant = ASCENDANT.test(text);
  const personal = PERSONAL.test(text) || aboutMe;
  const calculatedChart = /\bchart you(?: just)? calculated\b|जो कुंडली.{0,25}(?:निकाली|बनाई)/iu.test(text);
  const placementShorthand = (planets.length > 0 || includeAscendant)
    && /^[\s, &/?.!]*$/u.test(text.replace(PLACEMENT_WORD, ""));
  const elaboration = Boolean(previous && ELABORATE.test(text));
  const asksTraits = ASKS_TRAITS.test(text) || aboutMe;
  const asksDetail = ASKS_DETAIL.test(text) || elaboration;
  const asksPractical = ASKS_PRACTICAL.test(text);
  const placementMeaning = Boolean(previous && (planets.length || includeAscendant)
    && /^(?:what does|what do) [^?]+ mean[?.!\s]*$/iu.test(text));
  const followUp = calculatedChart || Boolean(previous && (FOLLOWUP.test(text)
    || elaboration || placementShorthand || placementMeaning
    || extended && /^(?:and\b|aur\b|और|फिर)/iu.test(text.trim())));
  const exactDivision = navamsa || rashi;
  const placement = Boolean((planets.length || includeAscendant) && (personal || followUp || exactDivision));
  // Multi-part requests ("career and marriage") keep every topic, ordered as asked.
  const topics = ([["career", CAREER], ["relationships", RELATIONSHIPS], ["wealth", WEALTH]] as const)
    .map(([name, pattern]) => [name, text.search(pattern)] as const)
    .filter(([, at]) => at >= 0).sort((a, b) => a[1] - b[1]).map(([name]) => name);
  const topic: InterpretationIntent["topic"] = topics.length ? topics[0] as InterpretationTopic
    : placement ? "placement"
    : followUp ? previous?.topic ?? "overview" : "overview";
  const comparison: InterpretationIntent["comparison"] = topics.includes("career")
    ? (/\b(?:job|service|employment|naukri)\b.*\b(?:business|startup|entrepreneur|self[- ]?employed|vyapar)\b|\b(?:business|startup|vyapar)\b.*\b(?:job|service|naukri)\b/iu.test(text)
      ? "job-vs-business"
      : /\b(?:vs\.?|versus|compare|better|between)\b|तुलना/iu.test(text) ? "field-comparison" : undefined)
    : undefined;
  const shorthand = /^(?:d\s*-?\s*\d+|navamsha|dashamsha|nakshatra|panchang|transits?|gochar)[?.!\s]*$/iu.test(text.trim());
  if (!personal && !calculatedChart && !placementMeaning && CONCEPTUAL.test(text)) return null;
  if (extended && (personal || followUp || shorthand || ACTION.test(text))) {
    const requested = TOOL_TERMS.map(([tool, pattern]) => ({ tool, at: text.search(pattern) }))
      .filter(({ tool, at }) => at >= 0 && (tool !== "western" || !mentionsTransit(text)
        || /\b(?:natal|birth) chart\b|जन्म कुंडली/iu.test(text)))
      .sort((a, b) => a.at - b.at).map(({ tool }) => tool);
    // A generic chart word (kundali, rashi, birth chart) does not narrow a topic question to D1.
    // Only an explicitly named division (D1, D9, D10, ...) is honoured exactly.
    const TOPIC_VARGA = { career: "d10", relationships: "d9", wealth: "d2" } as const;
    const topicTools: PrivateAstrologyTool[] = !isWestern && !requested.length && !navamsa && !NAMED_D1.test(text) && topics.length
      ? [...topics.map((name) => TOPIC_VARGA[name]), "d1"]
      : [];
    const personalChartPhrase = aboutMe || personal && /\b(?:natal|birth|my|horoscope)\s*(?:chart)?\b|rising\s*sign|ascendant|sun\s*sign|moon\s*sign/iu.test(text);
    const hasTopicOrPlanet = Boolean(requested.length || topicTools.length || (followUp && previous?.tools)
      || personalChartPhrase || ((personal || followUp) && (planets.length || includeAscendant || topic !== "overview")));
    if (hasTopicOrPlanet) {
      if (BAD_REQUEST.test(text)) return { kind: "private" } as const;
      if (/\b(?:predict|guarantee|exact date|when will|marriage date)\b|गारंटी|भविष्यवाणी|शादी कब/u.test(text)) return { kind: "unsupported" } as const;
      const divisionTools: PrivateAstrologyTool[] = isWestern
        ? [...(navamsa ? ["d9" as const] : []), ...(rashi ? ["d1" as const] : []),
          ...(!navamsa && !rashi && !requested.length ? ["western" as const] : [])]
        : [...(navamsa ? ["d9" as const] : []), ...(rashi && !requested.includes("western") ? ["d1" as const] : [])];
      if (!isWestern && !requested.length && !divisionTools.length && !topicTools.length && !previous?.tools && !includeAscendant && !planets.length) {
        return { kind: "interpret", intent: { division: 1, topic, planets, includeAscendant, degrees: DEGREES.test(text) } } as const;
      }
      const explicitDivisions = divisionTools.filter((tool) => tool === "d1" || tool === "d9");
      const named = [...explicitDivisions.map((tool) => ({ tool, at: text.search(tool === "d1" ? D1 : D9) })),
        ...requested.map((tool) => ({ tool, at: text.search(TOOL_TERMS.find(([name]) => name === tool)![1]) }))];
      named.sort((a, b) => a.at - b.at);
      const combined = [...new Set([...topicTools, ...named.map(({ tool }) => tool),
        ...divisionTools.filter((tool) => tool !== "d1" && tool !== "d9")])];
      const tools = combined.length ? combined
        : isWestern ? ["western" as const]
        : previous?.tools ?? ["d1" as const];
      const transitSystem = /\b(?:vedic|sidereal|jyotish)\b|वैदिक|निरयन/iu.test(text) ? "vedic"
        : isWestern || requested.includes("western") ? "western" : followUp ? previous?.transitSystem : undefined;
      return { kind: "interpret", intent: { division: navamsa ? 9 : rashi ? 1 : previous?.division ?? 1,
        tools, topic, ...(elaboration ? { elaboration } : {}),
        ...(asksTraits ? { asksTraits } : {}),
        ...(asksDetail ? { asksDetail } : {}),
        ...(asksPractical ? { asksPractical } : {}),
        ...(topics.length > 1 ? { topics } : !topics.length && !placement && followUp ? { topics: previous?.topics } : {}),
        ...(comparison ? { comparison } : {}),
        planets: planets.length ? planets : followUp ? previous?.planets ?? [] : [],
        includeAscendant: includeAscendant || (followUp && !planets.length ? previous?.includeAscendant : undefined),
        degrees: DEGREES.test(text),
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
