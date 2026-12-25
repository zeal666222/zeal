import { LOCAL_MOCK_MODEL } from "../../../../packages/local-ai/mock";
import type { CallAIOptions } from "../ai-engine/types";
import { loadConversation, requireParticipant } from "../conversation-store";
import type { Env } from "../env";
import { PersonaEngine } from "../persona-engine";
import { birthProfileMatches, chartSignatureOf, profileRevision, readSeekerProfile, type SeekerProfileRow } from "../seeker-profile";
import type { ConversationLanguage } from "../support/multilingual";
import { worldDeterministicText, type WorldLanguage } from "../support/world-languages";
import type { PrivateChartFacts, PrivateKundaliChart } from "@zeal/astrology/types";
import { privateKundaliEnabled } from "./private-intake";
import type { InterpretationIntent } from "./interpretation-intent";

type Fact =
  | { id: string; kind: "ascendant"; sign: string }
  | { id: string; kind: "planet"; planet: string; sign: string; house: number; position?: { degree: number; minute: number; second: number } }
  | { id: string; kind: "shared-house"; planets: [string, string]; sign: string; house: number };

export type ChartProjection = {
  status: "verified";
  division: 1 | 9;
  topic: InterpretationIntent["topic"];
  convention: { calculatorVersion: string; zodiac: "sidereal-lahiri"; houses: "whole-sign"; node: "mean" };
  facts: Fact[];
};

export function projectVerifiedChart(chart: PrivateKundaliChart, intent: InterpretationIntent): ChartProjection | null {
  if (chart.provenance.status !== "verified" || chart.provenance.method !== "vedic-lahiri-whole-sign-vimshottari"
    || chart.provenance.node !== "mean" || (intent.division !== 1 && intent.division !== 9)) return null;
  const division = intent.division === 1 ? chart.chart : chart.divisionalCharts.find(({ division }) => division === 9);
  if (!division) return null;
  return projectChartFacts(division, intent, chart.provenance.version);
}

type Planets = PrivateChartFacts["planets"];
// A Vedic chart names the lunar nodes Rahu and Ketu; a Western chart names them North Node and South Node.
const NODE_ALIAS: Record<string, string> = { NorthNode: "Rahu", SouthNode: "Ketu", Rahu: "NorthNode", Ketu: "SouthNode" };
function topicPlanets(planets: Planets, topic: InterpretationIntent["topic"]): Planets {
  return topic === "career"
      ? planets.filter(({ planet, house }) => house === 10 || planet === "Saturn" || planet === "Sun" || planet === "Mercury")
        .sort((a, b) => Number(b.house === 10) - Number(a.house === 10)).slice(0, 3)
      : topic === "wealth"
        ? planets.filter(({ planet, house }) => house === 2 || house === 11 || planet === "Jupiter" || planet === "Venus")
          .sort((a, b) => Number(b.house === 2 || b.house === 11) - Number(a.house === 2 || a.house === 11)).slice(0, 3)
        : topic === "relationships"
          ? planets.filter(({ planet, house }) => planet === "Venus" || house === 7)
            .sort((a, b) => Number(b.planet === "Venus") - Number(a.planet === "Venus")).slice(0, 2)
          : planets.filter(({ planet }) => planet === "Moon");
}

export function projectChartFacts(division: PrivateChartFacts, intent: InterpretationIntent, version: string, planetLimit = 4): ChartProjection | null {
  const topics = intent.topics?.length ? intent.topics : [intent.topic];
  const selected = intent.planets.length
    ? division.planets.filter(({ planet }) => intent.planets.some((requested) => requested === planet || NODE_ALIAS[requested] === planet))
    : [...new Map(topics.flatMap((topic) => topicPlanets(division.planets, topic)).map((p) => [p.planet, p])).values()];
  const planets = selected.slice(0, planetLimit);
  const facts: Fact[] = [];
  if (intent.includeAscendant || (!intent.planets.length && intent.topic === "overview")) {
    facts.push({ id: crypto.randomUUID(), kind: "ascendant", sign: division.ascendantSign });
  }
  for (const { planet, sign, house, degree, minute, second } of planets) {
    if (intent.degrees && (minute === undefined || second === undefined
      || !Number.isInteger(minute) || minute < 0 || minute >= 60
      || !Number.isInteger(second) || second < 0 || second > 60)) return null;
    const seconds = Math.min(107_999, degree * 3_600 + (minute ?? 0) * 60 + (second ?? 0));
    facts.push({ id: crypto.randomUUID(), kind: "planet", planet, sign, house,
      ...(intent.degrees ? { position: {
        degree: Math.floor(seconds / 3_600), minute: Math.floor(seconds / 60) % 60, second: seconds % 60,
      } } : {}) });
  }
  const [first, second] = planets;
  if (first && second && first.sign === second.sign && first.house === second.house) {
    facts.push({ id: crypto.randomUUID(), kind: "shared-house", planets: [first.planet, second.planet],
      sign: first.sign, house: first.house });
  }
  if (!facts.length) return null;
  return {
    status: "verified",
    division: intent.division,
    topic: intent.topic,
    convention: { calculatorVersion: version, zodiac: "sidereal-lahiri", houses: "whole-sign", node: "mean" },
    facts,
  };
}

const RULERS: Record<string, string> = {
  Aries: "Mars", Taurus: "Venus", Gemini: "Mercury", Cancer: "Moon", Leo: "Sun", Virgo: "Mercury",
  Libra: "Venus", Scorpio: "Mars", Sagittarius: "Jupiter", Capricorn: "Saturn", Aquarius: "Saturn", Pisces: "Jupiter",
};
const TOPIC_HOUSES = { career: [10], relationships: [7], wealth: [2, 11] } as const;
export type TopicFocus = { topic: keyof typeof TOPIC_HOUSES; house: number; sign: string; lord?: string; lordHouse?: number; occupants: string[] };

/** Question-specific house facts, read only from the verified division (whole-sign houses). */
export function topicFocus(division: PrivateChartFacts, intent: InterpretationIntent): TopicFocus[] {
  const topics = (intent.topics?.length ? intent.topics : [intent.topic])
    .filter((topic): topic is TopicFocus["topic"] => topic in TOPIC_HOUSES);
  return topics.flatMap((topic) => TOPIC_HOUSES[topic].flatMap((house) => {
    const sign = division.houses.find((entry) => entry.house === house)?.sign;
    if (!sign) return [];
    const lord = RULERS[sign];
    const lordHouse = lord ? division.planets.find(({ planet }) => planet === lord)?.house : undefined;
    return [{ topic, house, sign, lord, lordHouse,
      occupants: division.planets.filter((planet) => planet.house === house).map(({ planet }) => planet) }];
  }));
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function validateChartSelection(candidate: string, projection: ChartProjection): Fact[] | null {
  if (candidate.length > 800) return null;
  try {
    const parsed: unknown = JSON.parse(candidate);
    if (!record(parsed) || Object.keys(parsed).length !== 2 || parsed.division !== projection.division
      || !Array.isArray(parsed.factIds) || parsed.factIds.length < 1 || parsed.factIds.length > 2
      || new Set(parsed.factIds).size !== parsed.factIds.length) return null;
    const facts = parsed.factIds.map((id) => typeof id === "string" ? projection.facts.find((fact) => fact.id === id) : undefined);
    return facts.every((fact): fact is Fact => Boolean(fact)) ? facts : null;
  } catch {
    return null;
  }
}

export const HOUSE_TOPICS = [
  ["how you approach new situations", "नई स्थितियों से जुड़ने का तरीका", "nayi sthitiyon se judne ka tareeka"],
  ["values and communication", "मूल्य और संवाद", "moolya aur baatcheet"],
  ["learning, effort and communication", "सीखना, प्रयास और संवाद", "seekhna, koshish aur baatcheet"],
  ["home and emotional support", "घर और भावनात्मक सहारा", "ghar aur bhavnaatmak sahara"],
  ["creativity and enjoyment", "रचनात्मकता और आनंद", "rachna aur anand"],
  ["routines and dealing with challenges", "दिनचर्या और चुनौतियों का सामना", "dincharya aur chunautiyon ka saamna"],
  ["partnership and reciprocity", "साझेदारी और पारस्परिकता", "saajhedaari aur ek-doosre ka saath"],
  ["trust and shared responsibilities", "विश्वास और साझा ज़िम्मेदारियाँ", "bharosa aur saajhi zimmedariyan"],
  ["beliefs and learning from others", "मान्यताएँ और दूसरों से सीखना", "maanyata aur doosron se seekhna"],
  ["work and public responsibilities", "काम और सार्वजनिक ज़िम्मेदारियाँ", "kaam aur sarvajanik zimmedariyan"],
  ["friendships and shared goals", "मित्रता और साझा लक्ष्य", "dosti aur saajhe lakshya"],
  ["rest and reflection", "विश्राम और आत्मचिंतन", "aaram aur aatmchintan"],
];

export const PLANET_THEMES: Record<string, [string, string, string]> = {
  Sun: ["purpose and confidence", "उद्देश्य और आत्मविश्वास", "uddeshya aur aatmavishwas"],
  Moon: ["emotional needs and habits", "भावनात्मक ज़रूरतें और आदतें", "jazbaati zarooratein aur aadatein"],
  Mars: ["initiative and assertiveness", "पहल और दृढ़ता", "pahal aur dridhta"],
  Mercury: ["communication and curiosity", "संवाद और जिज्ञासा", "baatcheet aur jigyasa"],
  Jupiter: ["learning and judgment", "सीखना और विवेक", "seekhna aur vivek"],
  Venus: ["connection and shared values", "जुड़ाव और साझा मूल्य", "judav aur saajhe moolya"],
  Saturn: ["patience and responsibility", "धैर्य और ज़िम्मेदारी", "dhairya aur zimmedari"],
  Rahu: ["desire and unfamiliar experiences", "इच्छा और नए अनुभव", "ichchha aur naye anubhav"],
  Ketu: ["detachment and reflection", "विरक्ति और आत्मचिंतन", "virakti aur manan"],
  // Western charts also carry the outer planets and the lunar nodes.
  Uranus: ["change and independence", "बदलाव और स्वतंत्रता", "badlav aur azaadi"],
  Neptune: ["imagination and ideals", "कल्पना और आदर्श", "kalpana aur aadarsh"],
  Pluto: ["transformation and inner strength", "रूपांतरण और आंतरिक शक्ति", "parivartan aur andaruni taqat"],
  NorthNode: ["growth and new direction", "विकास और नई दिशा", "vikas aur nayi disha"],
  SouthNode: ["familiar patterns and past habits", "परिचित ढर्रे और पुरानी आदतें", "jaane-pehchane dharre aur purani aadatein"],
};
const PLANET_LABELS: Record<string, string> = { NorthNode: "North Node", SouthNode: "South Node" };
/** The display name of a calculated body ("NorthNode" → "North Node"). */
export const planetLabel = (planet: string) => PLANET_LABELS[planet] ?? planet;

function localeIndex(language: ConversationLanguage) {
  return language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;
}

// Every rendered placement comes from a validated fact. Model text is never rendered.
export function renderChartSelection(projection: ChartProjection, facts: Fact[], language: ConversationLanguage,
  label = `D${projection.division}`, western = false, focus: TopicFocus[] = [], explained?: Set<string>, includeDisclaimer = true) {
  const index = localeIndex(language);
  const calculated = ["Calculated placements", "गणना से प्राप्त स्थितियाँ", "Ganana se mili sthitiyan"][index];
  const tradition = (western ? ["Western symbolic interpretation", "पाश्चात्य प्रतीकात्मक व्याख्या", "Western symbolic interpretation"]
    : ["Traditional Jyotish interpretation", "पारंपरिक ज्योतिष व्याख्या", "Paramparik Jyotish ki vyakhya"])[index];
  // Planets that share a house are read together in one sentence below, so a separate shared-house line would repeat
  // them ("Sun / Mercury — Leo, house 10" under three planets in house 10). A shared-house fact chosen on its own stays.
  const listed = new Set(facts.flatMap((fact) => fact.kind === "planet" ? [fact.planet] : []));
  const sameHouse = (fact: Fact) => fact.kind === "planet"
    && facts.some((other) => other !== fact && other.kind === "planet" && other.house === fact.house);
  facts = facts.filter((fact) => fact.kind !== "shared-house" || !fact.planets.every((planet) => listed.has(planet)));
  const placements = facts.map((fact) => {
    if (fact.kind === "ascendant") return (western ? ["Ascendant (Rising)", "लग्न (Rising)", "Rising / Ascendant"][index] : ["Ascendant", "लग्न", "Lagna"][index]) + " — " + fact.sign;
    const house = ["house", "भाव", "bhav"][index];
    return fact.kind === "planet"
      ? `${planetLabel(fact.planet)} — ${fact.sign}, ${house} ${fact.house}${fact.position === undefined ? "" : `, ${fact.position.degree}° ${fact.position.minute}′ ${fact.position.second}″`}`
      : `${fact.planets.map(planetLabel).join(" / ")} — ${fact.sign}, ${house} ${fact.house}`;
  });
  const grouped = new Set<Fact>();
  const reflections = facts.map((fact) => {
    if (grouped.has(fact)) return "";
    if (fact.kind === "planet" && sameHouse(fact)) {
      const group = facts.filter((other): other is Extract<Fact, { kind: "planet" }> => other.kind === "planet" && other.house === fact.house);
      group.forEach((other) => grouped.add(other));
      const and = [" and ", " और ", " aur "][index]!;
      const named = group.map(({ planet }) => {
        const theme = PLANET_THEMES[planet]?.[index];
        const name = planetLabel(planet);
        const described = theme && !explained?.has(planet) ? `${name} (${theme})` : name;
        explained?.add(planet);
        return described;
      });
      const who = named.length < 2 ? named.join("") : named.slice(0, -1).join(", ") + and + named.at(-1);
      const topic = HOUSE_TOPICS[fact.house - 1]?.[index];
      return [
        `${who} share house ${fact.house}; read together, they invite reflection on ${topic}. Sharing a house does not establish a degree-based conjunction.`,
        `${who} एक ही भाव ${fact.house} में हैं; साथ पढ़ें तो ये ${topic} पर विचार का संकेत देते हैं। एक भाव में होने से अंशों के आधार पर युति सिद्ध नहीं होती।`,
        `${who} ek hi bhav ${fact.house} mein hain; saath padhein to yeh ${topic} par sochne ka ishara dete hain. Ek bhav mein hone se anshon par aadharit yuti tay nahi hoti.`,
      ][index];
    }
    if (fact.kind === "ascendant") return western ? [
      `The ${fact.sign} Rising sign sets the starting point for reading the houses in this natal chart.`,
      `${fact.sign} राइजिंग साइन इस जन्म कुंडली के भावों को पढ़ने का शुरुआती बिंदु है।`,
      `${fact.sign} Rising sign is natal chart ke houses padhne ki shuruaat hai.`,
    ][index] : [
      `The ${fact.sign} ascendant is the starting point for reading the houses in this division.`,
      `${fact.sign} लग्न इस वर्ग के भावों को पढ़ने का शुरुआती बिंदु है।`,
      `${fact.sign} lagna se is varga ke bhav padhne ki shuruaat hoti hai.`,
    ][index];
    const topic = HOUSE_TOPICS[fact.house - 1]?.[index];
    if (fact.kind === "shared-house") return [
      `A shared house groups both planets under themes of ${topic}. This does not establish a degree-based conjunction.`,
      `एक भाव में दोनों ग्रह ${topic} के विषयों से जुड़ते हैं। इससे अंशों के आधार पर युति सिद्ध नहीं होती।`,
      `Ek bhav mein dono grah ${topic} se judte hain. Isse anshon par aadharit yuti tay nahi hoti.`,
    ][index];
    const theme = PLANET_THEMES[fact.planet]?.[index];
    const name = planetLabel(fact.planet);
    // Across several divisions, explain a planet's symbolism once and then only its placement. A body without a
    // reviewed theme gets the same placement-only sentence: nothing is invented and nothing renders as "undefined".
    if (explained?.has(fact.planet) || !theme) return [
      `Here ${name} falls in house ${fact.house}, which points to ${topic}.`,
      `यहाँ ${name} भाव ${fact.house} में है, जो ${topic} की ओर संकेत करता है।`,
      `Yahan ${name} bhav ${fact.house} mein hai, jo ${topic} ki taraf ishara karta hai.`,
    ][index];
    explained?.add(fact.planet);
    return [
      `${name} is read as a symbol of ${theme}. In this house, that invites reflection on ${topic}.`,
      `परंपरा में ${name} ${theme} का प्रतीक है। इस भाव में यह ${topic} पर विचार का संकेत देता है।`,
      `Parampara mein ${name} ${theme} ka prateek hai. Is bhav mein ${topic} par soch sakte hain.`,
    ][index];
  });
  const limit = projection.topic === "relationships" ? [
    "Use this as a prompt to reflect on how you communicate needs and share responsibilities. A chart cannot establish a relationship outcome.",
    "इससे अपनी ज़रूरतों और साझा ज़िम्मेदारियों पर विचार करें। कुंडली किसी रिश्ते का परिणाम तय नहीं करती।",
    "Apni zarooraton aur saajhi zimmedariyon par sochiye. Kundali se rishte ka nateeja tay nahi hota.",
  ][index] : [
    "This is a traditional interpretation for reflection. It does not predict events.",
    "यह चिंतन के लिए पारंपरिक व्याख्या है। इससे घटनाओं की भविष्यवाणी नहीं होती।",
    "Yeh chintan ke liye paramparik vyakhya hai. Isse ghatnaon ki bhavishyavani nahi hoti.",
  ][index];
  const topicName: Record<TopicFocus["topic"], [string, string, string]> = {
    career: ["career", "करियर", "career"], relationships: ["relationships", "रिश्ते", "rishte"], wealth: ["finances", "धन", "dhan"],
  };
  const focusLines = focus.map(({ topic, house, sign, lord, lordHouse, occupants }) => {
    const name = topicName[topic][index];
    const houseTheme = HOUSE_TOPICS[house - 1]?.[index];
    const lordTheme = lordHouse ? HOUSE_TOPICS[lordHouse - 1]?.[index] : undefined;
    const who = occupants.length ? occupants.map(planetLabel).join(", ") : ["no planets", "कोई ग्रह नहीं", "koi grah nahi"][index];
    const fact = [
      `House ${house} (${houseTheme}) — ${sign}; ruler ${lord ?? "—"}${lordHouse ? ` in house ${lordHouse}` : ""}; occupants: ${who}.`,
      `भाव ${house} (${houseTheme}) — ${sign}; स्वामी ${lord ?? "—"}${lordHouse ? `, भाव ${lordHouse} में` : ""}; स्थित ग्रह: ${who}।`,
      `Bhav ${house} (${houseTheme}) — ${sign}; swami ${lord ?? "—"}${lordHouse ? `, bhav ${lordHouse} mein` : ""}; grah: ${who}.`,
    ][index];
    const reading = lordTheme && lordHouse !== house ? [
      `For ${name}, the ruler sitting in house ${lordHouse} links this theme with ${lordTheme}; that connection is worth reflecting on.`,
      `${name} के लिए, स्वामी का भाव ${lordHouse} में होना इस विषय को ${lordTheme} से जोड़ता है; इस संबंध पर विचार करें।`,
      `${name[0]!.toUpperCase() + name.slice(1)} ke liye, swami ka bhav ${lordHouse} mein hona is vishay ko ${lordTheme} se jodta hai; is jod par sochiye.`,
    ][index] : "";
    return "- " + fact + (reading ? " " + reading : "");
  });
  const focusBlock = focusLines.length
    ? `**${["For your question", "आपके प्रश्न के लिए", "Aapke sawal ke liye"][index]}**\n${focusLines.join("\n")}\n\n` : "";
  const closing = includeDisclaimer ? ` ${limit}` : "";
  return `**${label}**\n${focusBlock}${calculated}\n${placements.map((line) => "- " + line).join("\n")}\n\n**${tradition}**\n${reflections.filter(Boolean).join(" ")}${closing}`;
}

// The first line of every private chart reply. It reads naturally to the seeker and also marks the reply so it is
// never replayed to the provider; "Private astrology" is the earlier marker, still present in stored messages.
const CHART_HEADERS = ["**Your chart**", "**आपका चार्ट**", "**Aapka chart**"] as const;
export const chartHeader = (language: ConversationLanguage, worldLang?: WorldLanguage) =>
  CHART_HEADERS[worldLang || language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2];
export const isPrivateChartReply = (text: string) => /^\*\*(?:D[19]|Private astrology|Your chart|आपका चार्ट|Aapka chart)\*\*\n/u.test(text);

/** A Vedic consultant asked for a Western tropical reading: a capability limit, not a profile problem. */
export function westernChartUnavailable(language: ConversationLanguage, worldLang?: WorldLanguage) {
  const base = [
    "This consultation uses Vedic (Lahiri sidereal) astrology, so it can't calculate Western tropical Sun, Moon or Rising signs. Your Vedic D1 or D9 chart can be explained here instead, or a Western astrologer on Zeal can read your tropical chart.",
    "यह परामर्श वैदिक (लाहिड़ी निरयन) ज्योतिष पर आधारित है, इसलिए यहाँ पाश्चात्य ट्रॉपिकल सूर्य, चंद्र या लग्न राशि की गणना नहीं हो सकती। यहाँ आपकी वैदिक D1 या D9 कुंडली समझाई जा सकती है, या Zeal पर कोई पाश्चात्य ज्योतिषी आपका ट्रॉपिकल चार्ट पढ़ सकते हैं।",
    "Yeh consultation Vedic (Lahiri sidereal) jyotish par aadharit hai, isliye yahan Western tropical Sun, Moon ya Rising sign calculate nahi ho sakte. Yahan aapki Vedic D1 ya D9 kundali samjhayi ja sakti hai, ya Zeal par koi Western astrologer aapka tropical chart padh sakte hain.",
  ];
  return worldLang ? worldDeterministicText("tool_unavailable", worldLang, base[0]!) : base[localeIndex(language)]!;
}

export function chartInterpretationUnavailable(language: ConversationLanguage, unsupported = false, western = false, worldLang?: WorldLanguage) {
  if (worldLang) return worldDeterministicText("chart_unavailable", worldLang, "I couldn’t verify a personalized interpretation for this turn. Please try again.");
  return (unsupported ? (western ? [
    "No chart can guarantee an outcome or fix an event date, and I won't promise one. For a decision, the practical factors carry the weight: your timing and readiness, the resources and people involved, and a fallback plan. I can explain your verified Western tropical natal placements as themes to reflect on alongside them.",
    "कोई भी कुंडली किसी परिणाम की गारंटी या घटना की तारीख नहीं दे सकती। किसी फ़ैसले में व्यावहारिक बातें सबसे अहम हैं: आपका समय और तैयारी, साधन और जुड़े हुए लोग, और एक वैकल्पिक योजना। इनके साथ विचार के लिए आपकी सत्यापित पाश्चात्य जन्म स्थितियाँ समझाई जा सकती हैं।",
    "Koi bhi chart kisi result ki guarantee ya event ki tareekh nahi de sakta. Kisi faisle mein practical baatein sabse zaroori hain: aapki timing aur taiyari, resources aur jude hue log, aur ek backup plan. Inke saath sochne ke liye aapke verified Western natal placements samjhaye ja sakte hain.",
  ] : [
    "No chart can guarantee an outcome, fix an event date or forecast a period with certainty, and I won't promise one. For a decision, the practical factors carry the weight: your timing and readiness, the resources and people involved, and a fallback plan. I can explain your verified D1 and D9 placements as themes to reflect on alongside them.",
    "कोई भी कुंडली किसी परिणाम की गारंटी, घटना की तारीख या दशा का पक्का पूर्वानुमान नहीं दे सकती। किसी फ़ैसले में व्यावहारिक बातें सबसे अहम हैं: आपका समय और तैयारी, साधन और जुड़े हुए लोग, और एक वैकल्पिक योजना। इनके साथ विचार के लिए आपकी सत्यापित D1 और D9 स्थितियाँ समझाई जा सकती हैं।",
    "Koi bhi kundali kisi result ki guarantee, event ki tareekh ya dasha ka pakka forecast nahi de sakti. Kisi faisle mein practical baatein sabse zaroori hain: aapki timing aur taiyari, resources aur jude hue log, aur ek backup plan. Inke saath sochne ke liye aapki verified D1 aur D9 sthitiyan samjhayi ja sakti hain.",
  ]) : [
    "I couldn’t verify a personalized interpretation for this turn. Please try again.",
    "इस बार व्यक्तिगत व्याख्या की पुष्टि नहीं हो सकी। कृपया फिर कोशिश करें।",
    "Is baar vyaktigat vyakhya ki pushti nahi hui. Phir koshish karein.",
  ])[localeIndex(language)]!;
}

// The seeker has a verified, consented chart, but the model's reply stated placements of its own and was withheld.
// "No verified personal result" would be untrue here, so the reply names the request that reads the verified chart,
// for the topic the seeker asked about (production, 24 Dec: Arjun's career question). The example routes to the chart.
const POINTER_TOPICS = [
  [/\b(?:careers?|carrers?|jobs?|professions?|work|business|promotions?|naukri|vyapar)\b|करियर|नौकरी|व्यापार/iu, ["my career", "करियर", "career"]],
  [/\b(?:relationships?|marriage|love|partner|shaadi|vivah|rishte?)\b|रिश्त|विवाह|शादी/iu, ["my relationships", "रिश्ते", "relationships"]],
  [/\b(?:wealth|money|finance|income|paisa|dhan)\b|धन|पैसा/iu, ["money", "धन", "paisa"]],
] as const;
export function chartReadingPointer(language: ConversationLanguage, seekerText: string, western = false, worldLang?: WorldLanguage,
  readInRoom = false) {
  // A reading is already in this conversation: point back to it rather than asking for it again.
  if (readInRoom) {
    const back = "The verified reading above is the answer from your saved birth details, and I won’t add placements beyond it. Pick one point from it to go deeper, or name another area such as relationships or money.";
    if (worldLang) return worldDeterministicText("chart_unavailable", worldLang, back);
    return [back,
      "ऊपर दी गई सत्यापित रीडिंग सहेजी गई जन्म जानकारी से बनी है;" + " उससे आगे कोई स्थिति अंदाज़े से नहीं जोड़ी जाएगी। गहराई के लिए उसका कोई एक बिंदु चुनें, या रिश्ते या धन जैसा कोई दूसरा विषय बताएँ।",
      "Upar di gayi verified reading saved birth details se bani hai;" + " usse aage koi sthiti andaaze se nahi jodi jayegi. Detail ke liye usmein se ek point chunein, ya relationships ya paisa jaisa koi doosra vishay batayein.",
    ][localeIndex(language)]!;
  }
  const topic = POINTER_TOPICS.find(([pattern]) => pattern.test(seekerText))?.[1];
  const chart = western ? ["chart", "चार्ट", "chart"] : ["chart", "कुंडली", "kundali"];
  const en = `I won’t state chart placements from guesswork, but your verified ${chart[0]} can answer this. Ask “${topic
    ? `What does my ${chart[0]} say about ${topic[0]}?` : "Tell me about myself"}” and it will be read from your saved birth details.`;
  if (worldLang) return worldDeterministicText("chart_unavailable", worldLang, en);
  return [
    en,
    `${western ? "चार्ट" : "कुंडली"} की स्थितियाँ अंदाज़े से नहीं बताई जातीं। सहेजी गई जन्म जानकारी से सत्यापित रीडिंग के लिए लिखें “${topic
      ? `मेरी ${chart[1]} से ${topic[1]} बताइए` : "मेरे बारे में बताइए"}”।`,
    `${western ? "Chart" : "Kundali"} ki sthitiyan andaaze se nahi batayi jaatin. Saved birth details se verified reading ke liye likhein “${topic
      ? `${western ? "Mere chart" : "Meri kundali"} se ${topic[2]} batao` : "Mere baare mein batao"}”.`,
  ][localeIndex(language)]!;
}

// This release deliberately has no live chart transport or live consent source.
export function offlineChartInterpretationEnabled(env: Env) {
  return env.ENVIRONMENT === "development" && env.AI_PROVIDER_MODE === "mock"
    && env.AI_CHART_INTERPRETATION_MODE === "offline-v1"
    && env.AI_CHART_INTERPRETATION_POLICY === "synthetic-only-v1"
    && env.AI_CHART_INTERPRETATION_APPROVED_MODEL === `mock:${LOCAL_MOCK_MODEL}`;
}

export async function privateChartRevision(profile: SeekerProfileRow, turnId: string) {
  const value = new TextEncoder().encode(JSON.stringify([turnId, profileRevision(profile), chartSignatureOf(profile)]));
  const digest = await crypto.subtle.digest("SHA-256", value);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function prepareChartInterpretation(input: {
  env: Env; userId: string; conversationId: string; consultantId: string; category: string;
  profile: SeekerProfileRow; chart: PrivateKundaliChart; intent: InterpretationIntent; language: ConversationLanguage;
  graphContext?: string;
}) {
  const { env, userId, conversationId, consultantId, category, profile, chart, intent, language } = input;
  if (!offlineChartInterpretationEnabled(env) || !privateKundaliEnabled(env, consultantId)
    || category !== "ASTROLOGER" || profile.user_id !== userId || profile.consultant_consent !== 1) return null;
  const projection = projectVerifiedChart(chart, intent);
  if (!projection) return null;
  const minimized = JSON.stringify(projection);
  if (new TextEncoder().encode(minimized).length > 1_200) return null;
  const stillAuthorized = async () => {
    if (!offlineChartInterpretationEnabled(env) || !privateKundaliEnabled(env, consultantId)) return false;
    if (!(await requireParticipant(env, conversationId, userId))) return false;
    const room = await loadConversation(env, conversationId);
    if (room?.user_id !== userId || room.ai_consultant_id !== consultantId) return false;
    const latest = await readSeekerProfile(env, userId);
    return Boolean(latest?.user_id === userId && latest.consultant_consent === 1 && birthProfileMatches(latest, profile));
  };
  const authorizeAttempt: NonNullable<CallAIOptions["authorizeAttempt"]> = async (provider, model) => {
    if (provider !== "mock" || model !== LOCAL_MOCK_MODEL) return false;
    return stillAuthorized().catch(() => false);
  };
  return {
    projection,
    messages: PersonaEngine.buildPrivateChartSelection(minimized, language, input.graphContext),
    authorizeAttempt,
    stillAuthorized,
    offlineMockContent: JSON.stringify({ division: projection.division, factIds: projection.facts.slice(0, 2).map(({ id }) => id) }),
  };
}
