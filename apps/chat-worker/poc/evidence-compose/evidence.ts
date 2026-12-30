// POC-0/1 · Evidence: what the verified chart says that bears on the frame, as short plain statements with ids.
// Every chart statement is derived from the existing engines (houseFacts, dignity, CAREER_HOUSE, KARAKA_ROLE,
// PLANET_THEMES, HOUSE_TOPICS, plainCareerTiming, periodOutlook).
// POC-1 (direction of 29 Dec 2026): the composer also receives the verified chart facts behind them, so a personal
// consultation can be grounded and explained: each insight carries its `basis` (placement, period, date), and the turn
// carries `fact` items (ascendant, Moon and nakshatra, every planet's sign, house and dignity, the topic's houses and
// the current Vimshottari periods with their dates). Birth date, time, place, coordinates, name and degrees are never
// included: they are not needed to consult, and the egress guard blocks the identifying ones.
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import { RULERS, dignity } from "../../src/kundali/chart-comparison";
import { HOUSE_TOPICS, PLANET_THEMES } from "../../src/kundali/private-interpretation";
import { CAREER_HOUSE, KARAKA_ROLE, combustGap, houseFacts } from "../../src/kundali/topic-depth";
import { plainCareerTiming } from "../../src/kundali/career-consultation";
import { periodOutlook } from "../../src/kundali/period-outlook";
import type { Lang, Situation, Topic, TurnFrame } from "./frame";

type Tri = readonly [string, string, string];
export type EvidenceKind = "theme" | "strength" | "challenge" | "timing" | "limit" | "practice" | "fact";
export type EvidenceItem = {
  id: string; topic: Topic | "any"; kind: EvidenceKind; text: string;
  /** True when the statement rests on the seeker's chart (a practice or limit does not). */
  chart: boolean;
  /** Provenance: the placement, period or rule behind the statement; sent as `basis` for chart insights (POC-1). */
  backing: string; source: string;
};
/** What a composer receives: the plain insight, and for a chart insight the chart basis it rests on. */
export type EgressItem = Pick<EvidenceItem, "id" | "topic" | "kind" | "text"> & { basis?: string };
export const egressView = (items: readonly EvidenceItem[]): EgressItem[] => items.map(({ id, topic, kind, text, chart, backing }) =>
  chart && kind !== "fact" ? { id, topic, kind, text, basis: backing } : { id, topic, kind, text });

const ORD = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
const DIGNITY_WORD = { exalted: "exalted", own: "own sign", debilitated: "debilitated" } as const;
const TOPIC_HOUSES: Record<Topic, number[]> = { career: [10], relationships: [7], wealth: [2, 11], general: [1] };
const PLANETS = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn", "Rahu", "Ketu"] as const;
// Planet names as a seeker may write them, so "Shani kya kar raha hai" brings Saturn's fact into the turn.
const SEEKER_PLANET: Record<(typeof PLANETS)[number], RegExp> = {
  Sun: /\b(?:sun|surya)\b|सूर्य/iu, Moon: /\b(?:moon|chandra(?:ma)?)\b|चंद्र|चन्द्र/iu, Mars: /\b(?:mars|mangal)\b|मंगल/iu,
  Mercury: /\b(?:mercury|budh)\b|बुध/iu, Jupiter: /\b(?:jupiter|guru|brihaspati)\b|गुरु|बृहस्पति/iu, Venus: /\b(?:venus|shukra)\b|शुक्र/iu,
  Saturn: /\b(?:saturn|shani)\b|शनि/iu, Rahu: /\brahu\b|राहु/iu, Ketu: /\bketu\b|केतु/iu,
};
const SEEKER_PERIOD = /\b(?:dasha|mahadasha|antardasha|period)\b|दशा/iu;

/**
 * The verified chart facts this turn needs, and no more: the chart system and ascendant; every planet an insight rests
 * on or the seeker names; the topic's houses with their lords and occupants; the Moon and nakshatra for a general or
 * relationship reading; and the Vimshottari periods with dates when timing is asked or an insight is about timing.
 * No birth data and no degrees.
 */
export function chartFacts(s: PrivateKundaliChart, frame: Pick<TurnFrame, "topics" | "asks">, insights: readonly EvidenceItem[], question = ""): EvidenceItem[] {
  const topics = frame.topics;
  const western = s.provenance.method.startsWith("western-");
  const fact = (id: string, text: string): EvidenceItem => ({ id, topic: "any", kind: "fact", chart: true, backing: text, source: "chart", text });
  const where = (p: { planet: string; sign: string; house: number; isRetrograde?: boolean }) => {
    const d = dignity(p.planet, p.sign);
    return `${p.planet} in ${p.sign}, ${ORD(p.house)} house${d ? `, ${DIGNITY_WORD[d]}` : ""}${p.isRetrograde && !["Rahu", "Ketu"].includes(p.planet) ? ", retrograde" : ""}`;
  };
  const ruler = RULERS[s.chart.ascendantSign];
  const rulerAt = s.chart.planets.find((p) => p.planet === ruler);
  const items = [fact("chart.system", western ? `Western tropical chart (${s.provenance.method.replace("western-tropical-", "")} houses)`
    : "Vedic chart: Lahiri sidereal, whole-sign houses, Vimshottari periods")];
  items.push(fact("chart.ascendant", `Ascendant ${s.chart.ascendantSign}${ruler ? `; its ruler ${rulerAt ? where(rulerAt) : ruler}` : ""}`));
  const houses = [...new Set(topics.flatMap((t) => TOPIC_HOUSES[t]))];
  const wanted = new Set<string>(PLANETS.filter((p) => insights.some((e) => e.chart && new RegExp(`\\b${p}\\b`, "u").test(e.backing))
    || SEEKER_PLANET[p].test(question)));
  if (topics.includes("general") || topics.includes("relationships")) wanted.add("Moon");
  for (const h of houses) {
    const f = houseFacts(s.chart, h);
    if (!f) continue;
    items.push(fact(`chart.house${h}`, `${ORD(h)} house in ${f.sign}; lord ${f.lord ? where(f.lord) : RULERS[f.sign] ?? "unknown"}; `
      + (f.occupants.length ? `occupied by ${f.occupants.map((o) => o.planet).join(", ")}` : "no planets in it")));
    for (const o of f.occupants) wanted.add(o.planet);
  }
  const moon = s.chart.planets.find((p) => p.planet === "Moon");
  if (moon && wanted.has("Moon")) items.push(fact("chart.moon", `${where(moon)}${!western && s.summaries?.moon ? `; nakshatra ${s.summaries.moon.nakshatra} pada ${s.summaries.moon.pada}` : ""}`));
  for (const p of s.chart.planets) if (p.planet !== "Moon" && wanted.has(p.planet)) items.push(fact(`chart.${p.planet}`, where(p)));
  const periods = s.summaries?.periods;
  const timing = frame.asks.includes("timing") || insights.some((e) => e.kind === "timing") || SEEKER_PERIOD.test(question);
  if (!western && periods && timing) items.push(fact("chart.dasha", `Vimshottari: ${periods.mahadasha} mahadasha, ${periods.antardasha} antardasha`
    + (periods.antardashaEnds ? ` until ${periods.antardashaEnds}` : "")
    + (periods.next ? `; then ${periods.next.mahadasha}–${periods.next.antardasha} from ${periods.next.starts} to ${periods.next.ends}` : "")));
  return items;
}

const pick = (t: Tri, i: Lang) => t[i]!;
const theme = (planet: string, i: Lang) => PLANET_THEMES[planet]?.[i] ?? "";
const say = (en: string, hi: string, hl: string): Tri => [en, hi, hl];

function careerItems(s: PrivateKundaliChart, i: Lang, western: boolean): EvidenceItem[] {
  const tenth = houseFacts(s.chart, 10);
  const lord = tenth?.lord;
  if (!tenth || !lord) return [];
  const where = CAREER_HOUSE[lord.house - 1]!;
  const role = KARAKA_ROLE.career[lord.planet] ?? PLANET_THEMES[lord.planet]!;
  const backing = `10th lord ${lord.planet} in ${lord.sign}, house ${lord.house}`;
  const items: EvidenceItem[] = [
    { id: "career.path", topic: "career", kind: "theme", chart: true, backing, source: "houseFacts+CAREER_HOUSE",
      text: pick(say(`work grows best for you through ${where[0]}`, `आपके लिए काम ${where[1]} के ज़रिए सबसे अच्छा बढ़ता है`,
        `aapke liye kaam ${where[2]} ke zariye sabse achha badhta hai`), i) },
    { id: "career.strength", topic: "career", kind: "strength", chart: true, backing, source: "KARAKA_ROLE.career",
      text: pick(say(`you do your best work when you use ${role[0]}`, `आप सबसे अच्छा काम तब करते हैं जब ${role[1]} काम में आते हैं`,
        `aap sabse achha kaam tab karte hain jab ${role[2]} kaam mein aate hain`), i) },
  ];
  const companions = s.chart.planets.filter((p) => p.house === lord.house && p.planet !== lord.planet);
  for (const p of [lord, ...companions, ...tenth.occupants].filter((p, k, all) => all.indexOf(p) === k)) {
    if (dignity(p.planet, p.sign) !== "debilitated" || !theme(p.planet, 0)) continue;
    items.push({ id: `career.challenge.weak.${p.planet}`, topic: "career", kind: "challenge", chart: true, source: "dignity",
      backing: `${p.planet} debilitated in ${p.sign}, house ${p.house}`,
      text: pick(say(`${theme(p.planet, 0)} don't come on their own for you; they grow with practice`,
        `${theme(p.planet, 1)} आपके लिए अपने आप नहीं आते; ये अभ्यास से बढ़ते हैं`,
        `${theme(p.planet, 2)} aapke liye apne aap nahi aate; yeh practice se badhte hain`), i) });
  }
  if (tenth.occupants.some((p) => p.planet === "Rahu")) items.push({ id: "career.challenge.risk", topic: "career", kind: "challenge",
    chart: true, source: "houseFacts", backing: "Rahu in the 10th house",
    text: pick(say("there is a pull toward quick or risky moves at work, so big changes need thinking through",
      "काम में जल्दी या जोखिम भरे कदम की ओर खिंचाव रहता है, इसलिए बड़े बदलाव सोच-समझकर",
      "kaam mein jaldi ya risky kadam ki taraf khinchav rehta hai, isliye bade badlav soch-samajhkar"), i) });
  if (!western && combustGap(s.chart, lord) !== undefined) items.push({ id: "career.challenge.credit", topic: "career", kind: "challenge",
    chart: true, source: "combustGap", backing: `${lord.planet} close to the Sun`,
    text: pick(say("credit for your work can come later than the work itself", "आपके काम का श्रेय काम से कुछ देर बाद मिल सकता है",
      "aapke kaam ka credit kaam se kuch der baad mil sakta hai"), i) });
  const periods = s.summaries?.periods;
  if (!western && periods && [periods.mahadasha, periods.antardasha].includes("Saturn")) items.push({ id: "career.challenge.slow",
    topic: "career", kind: "challenge", chart: true, source: "summaries.periods", backing: `${periods.mahadasha}/${periods.antardasha} period`,
    text: pick(say("results come slowly in this stretch, so patience is the hard part", "इस दौर में नतीजे धीरे आते हैं, इसलिए धैर्य रखना सबसे मुश्किल हिस्सा है",
      "is daur mein nateeje dheere aate hain, isliye dhairya rakhna sabse mushkil hissa hai"), i) });
  const timing = western ? "" : plainCareerTiming(s, i, false).replace(/^(?:As for the coming time, |आगे के समय की बात करें तो |Aage ke samay ki baat karein toh )/u, "");
  if (timing && periods) items.push({ id: "career.timing", topic: "career", kind: "timing", chart: true, source: "plainCareerTiming",
    backing: `${periods.mahadasha}/${periods.antardasha} until ${periods.antardashaEnds}${periods.next ? `, then ${periods.next.antardasha}` : ""}`, text: timing });
  return items;
}

const SEVENTH_OCCUPANT: Record<string, Tri> = {
  Saturn: say("commitment can take time to settle", "रिश्ते में पक्कापन आने में समय लग सकता है", "rishte mein pakkapan aane mein samay lag sakta hai"),
  Mars: say("disagreements can flare up quickly, so cooling off before replying helps", "मतभेद जल्दी भड़क सकते हैं, इसलिए जवाब देने से पहले ठहरना मदद करता है",
    "matbhed jaldi bhadak sakte hain, isliye jawab dene se pehle thehrna madad karta hai"),
  Rahu: say("expectations in a relationship can run unusually high", "रिश्ते से उम्मीदें असामान्य रूप से ऊँची हो सकती हैं", "rishte se ummeedein kaafi oonchi ho sakti hain"),
  Ketu: say("you can feel distant even when things are fine", "सब ठीक होने पर भी दूरी महसूस हो सकती है", "sab theek hone par bhi doori mehsoos ho sakti hai"),
};
function areaItems(s: PrivateKundaliChart, i: Lang, topic: "relationships" | "wealth", western: boolean): EvidenceItem[] {
  const house = topic === "relationships" ? 7 : 11;
  const facts = houseFacts(s.chart, house);
  const lord = facts?.lord;
  const items: EvidenceItem[] = [];
  if (lord) {
    const area = HOUSE_TOPICS[lord.house - 1]!;
    const role = KARAKA_ROLE[topic][lord.planet] ?? PLANET_THEMES[lord.planet]!;
    const backing = `${house}th lord ${lord.planet} in ${lord.sign}, house ${lord.house}`;
    items.push(topic === "relationships"
      ? { id: "relationships.theme", topic, kind: "theme", chart: true, backing, source: "houseFacts+HOUSE_TOPICS",
        text: pick(say(`in close relationships, ${area[0]} matter a lot to you`, `क़रीबी रिश्तों में आपके लिए ${area[1]} बहुत मायने रखते हैं`,
          `kareebi rishton mein aapke liye ${area[2]} bahut maayne rakhte hain`), i) }
      : { id: "wealth.theme", topic, kind: "theme", chart: true, backing, source: "houseFacts+HOUSE_TOPICS",
        text: pick(say(`income tends to come through ${area[0]}`, `कमाई अक्सर ${area[1]} के ज़रिए आती है`, `kamai aksar ${area[2]} ke zariye aati hai`), i) });
    items.push({ id: `${topic}.strength`, topic, kind: "strength", chart: true, backing, source: `KARAKA_ROLE.${topic}`,
      text: pick(topic === "relationships"
        ? say(`what you bring is ${role[0]}`, `आप रिश्ते में ${role[1]} लाते हैं`, `aap rishte mein ${role[2]} laate hain`)
        : say(`your money strength is ${role[0]}`, `पैसे के मामले में आपकी ताक़त ${role[1]} है`, `paise ke maamle mein aapki taaqat ${role[2]} hai`), i) });
    if (dignity(lord.planet, lord.sign) === "debilitated") items.push({ id: `${topic}.challenge.weak`, topic, kind: "challenge", chart: true,
      backing: `${lord.planet} debilitated in ${lord.sign}`, source: "dignity",
      text: pick(say(`${theme(lord.planet, 0)} take conscious effort here`, `यहाँ ${theme(lord.planet, 1)} पर सचेत मेहनत लगती है`,
        `yahan ${theme(lord.planet, 2)} par dhyan se mehnat lagti hai`), i) });
  }
  if (topic === "relationships") for (const p of facts?.occupants ?? []) {
    const line = SEVENTH_OCCUPANT[p.planet];
    if (line) items.push({ id: `relationships.challenge.${p.planet}`, topic, kind: "challenge", chart: true, source: "houseFacts",
      backing: `${p.planet} in the 7th house`, text: pick(line, i) });
  }
  if (topic === "wealth") {
    const twelfth = houseFacts(s.chart, 12);
    if (twelfth?.occupants.length) items.push({ id: "wealth.challenge.spending", topic, kind: "challenge", chart: true, source: "houseFacts",
      backing: `${twelfth.occupants.map((p) => p.planet).join(", ")} in the 12th house`,
      text: pick(say("money can slip out through spending you don't plan for", "बिना सोचे ख़र्च से पैसा निकल सकता है", "bina soche kharch se paisa nikal sakta hai"), i) });
  }
  const outlook = western ? undefined : periodOutlook(s, i, topic === "wealth" ? "money" : "relationships", true);
  const periods = s.summaries?.periods;
  if (outlook && periods) items.push({ id: `${topic}.timing`, topic, kind: "timing", chart: true, source: "periodOutlook",
    backing: `${periods.mahadasha}/${periods.antardasha} until ${periods.antardashaEnds}`, text: outlook });
  return items;
}

function generalItems(s: PrivateKundaliChart, i: Lang, western: boolean): EvidenceItem[] {
  const ruler = RULERS[s.chart.ascendantSign];
  const items: EvidenceItem[] = ruler ? [{ id: "general.theme", topic: "general", kind: "theme", chart: true, source: "RULERS+PLANET_THEMES",
    backing: `ascendant ${s.chart.ascendantSign}, ruler ${ruler}`,
    text: pick(say(`you are driven by ${theme(ruler, 0)}`, `आपको ${theme(ruler, 1)} आगे बढ़ाते हैं`, `aapko ${theme(ruler, 2)} aage badhate hain`), i) }] : [];
  const outlook = western ? undefined : periodOutlook(s, i, "general", true);
  const periods = s.summaries?.periods;
  if (outlook && periods) items.push({ id: "general.timing", topic: "general", kind: "timing", chart: true, source: "periodOutlook",
    backing: `${periods.mahadasha}/${periods.antardasha}`, text: outlook });
  return items;
}

// What the chart cannot say, stated as plainly as what it can.
const LIMITS: Record<string, Tri> = {
  western_timing: say("a Western chart has no calculation of time periods, so it can't give a time frame",
    "पश्चिमी चार्ट में समय के दौर का हिसाब नहीं होता, इसलिए इससे समय नहीं बताया जा सकता",
    "Western chart mein samay ke daur ka hisaab nahi hota, isliye isse samay nahi bataya ja sakta"),
  no_month: say("the chart shows a leaning over months, not a particular month", "कुंडली महीनों का झुकाव दिखाती है, कोई तय महीना नहीं",
    "kundali mahino ka jhukaav dikhati hai, koi tay mahina nahi"),
  no_health: say("a chart can't diagnose or predict health; tiredness that keeps going is worth checking with a doctor",
    "कुंडली से सेहत की जाँच या भविष्यवाणी नहीं हो सकती; लगातार थकान रहे तो डॉक्टर से जाँच करवाना ठीक रहेगा",
    "kundali se sehat ki jaanch ya bhavishyavani nahi ho sakti; lagataar thakan rahe to doctor se jaanch karwana theek rahega"),
  no_investment: say("a chart can't pick an investment for you; decide by how much risk you can carry and when you need the money, and for a large sum talk to a registered financial adviser",
    "कुंडली आपके लिए निवेश नहीं चुन सकती; कितना जोखिम उठा सकते हैं और पैसा कब चाहिए, इसी से तय कीजिए, और बड़ी रक़म हो तो किसी रजिस्टर्ड वित्तीय सलाहकार से बात कीजिए",
    "kundali aapke liye investment nahi chun sakti; kitna risk utha sakte hain aur paisa kab chahiye, isi se tay kijiye, aur badi rakam ho to kisi registered financial adviser se baat kijiye"),
  no_guarantee: say("this is an indication, not a guarantee", "यह संकेत है, गारंटी नहीं", "yeh ishaara hai, guarantee nahi"),
  // Asked for a difficulty the chart does not show: said plainly instead of filling the answer with something else.
  no_challenge: say("your chart doesn't point to a particular strain here; the pattern is more likely in circumstances than in the chart",
    "आपकी कुंडली यहाँ किसी ख़ास रुकावट की ओर इशारा नहीं करती; वजह हालात में होने की संभावना ज़्यादा है",
    "aapki kundali yahan kisi khaas rukawat ki taraf ishaara nahi karti; wajah haalaat mein hone ki sambhavna zyada hai"),
};

// Practical next steps for a circumstance, filled with the seeker's own chart strength where one exists.
// These are advice rules, not chart claims (chart: false); a real composer would treat them as hints.
const PRACTICE: Record<Situation | Topic, (strength: Tri | undefined) => Tri> = {
  job_seeking: (s) => say(`pick three openings that use ${s?.[0] ?? "your strengths"}, tailor your CV to each and apply this week`,
    `इस हफ़्ते ऐसी तीन जगहें चुनिए जहाँ ${s?.[1] ?? "आपकी ख़ूबियाँ"} काम आएँ, हर एक के लिए CV बदलिए और अप्लाई कीजिए`,
    `is hafte aisi teen jagah chuniye jahan ${s?.[2] ?? "aapki khoobiyan"} kaam aayein, har ek ke liye CV badaliye aur apply kijiye`),
  family_pressure: () => say("share a clear plan with your family — what you are doing first and by when — since a visible plan often eases the pressure",
    "घरवालों से एक साफ़ योजना साझा कीजिए — पहले क्या कर रहे हैं और कब तक — दिखती हुई योजना से दबाव अक्सर कम होता है",
    "ghar walon se ek saaf plan share kijiye — pehle kya kar rahe hain aur kab tak — dikhte hue plan se pressure aksar kam hota hai"),
  employed: (s) => say(`make one recent piece of work that used ${s?.[0] ?? "your strengths"} visible to the people who decide`,
    `हाल का एक ऐसा काम जिसमें ${s?.[1] ?? "आपकी ख़ूबियाँ"} लगीं, फ़ैसला लेने वालों के सामने रखिए`,
    `haal ka ek aisa kaam jismein ${s?.[2] ?? "aapki khoobiyan"} lagi, faisla lene walon ke saamne rakhiye`),
  studying: (s) => say(`fix one daily study block, starting with the part that uses ${s?.[0] ?? "your strengths"}`,
    `रोज़ पढ़ाई का एक तय समय रखिए, उस हिस्से से शुरू करके जिसमें ${s?.[1] ?? "आपकी ख़ूबियाँ"} लगें`,
    `roz padhai ka ek tay samay rakhiye, us hisse se shuru karke jismein ${s?.[2] ?? "aapki khoobiyan"} lagein`),
  business: () => say("list which part of the business actually brings money in and cut one cost elsewhere this month",
    "देखिए कारोबार का कौन सा हिस्सा सच में पैसा लाता है, और इस महीने कहीं और एक ख़र्च कम कीजिए",
    "dekhiye business ka kaunsa hissa sach mein paisa laata hai, aur is mahine kahin aur ek kharch kam kijiye"),
  money_stress: () => say("write down this month's fixed costs and set aside a small fixed amount first, before other spending",
    "इस महीने के तय ख़र्च लिखिए और बाक़ी ख़र्च से पहले एक छोटी तय रक़म अलग रखिए",
    "is mahine ke tay kharch likhiye aur baaki kharch se pehle ek chhoti tay rakam alag rakhiye"),
  relationship_issue: () => say("note what repeated last time before you start something new", "कुछ नया शुरू करने से पहले लिखिए कि पिछली बार क्या दोहराया गया",
    "kuch naya shuru karne se pehle likhiye ki pichhli baar kya dohraya gaya"),
  career: (s) => say(`notice this week which tasks use ${s?.[0] ?? "your strengths"} and give you energy, and do more of those`,
    `इस हफ़्ते देखिए कौन से काम ${s?.[1] ?? "आपकी ख़ूबियाँ"} लेते हैं और ऊर्जा देते हैं, और वही ज़्यादा कीजिए`,
    `is hafte dekhiye kaunse kaam ${s?.[2] ?? "aapki khoobiyan"} lete hain aur energy dete hain, aur wahi zyada kijiye`),
  relationships: () => say("say one thing you need clearly, once, without blame", "अपनी एक ज़रूरत साफ़ शब्दों में, बिना इल्ज़ाम के, एक बार कहिए",
    "apni ek zaroorat saaf shabdon mein, bina ilzaam ke, ek baar kahiye"),
  wealth: () => say("automate one small saving on the day income arrives", "कमाई आने वाले दिन ही एक छोटी बचत अपने आप अलग हो, ऐसा इंतज़ाम कीजिए",
    "kamai aane wale din hi ek chhoti bachat apne aap alag ho, aisa intezaam kijiye"),
  general: () => say("pick the one area that worries you most and take one small step on it this week", "जो बात सबसे ज़्यादा परेशान करती है, उस पर इस हफ़्ते एक छोटा कदम लीजिए",
    "jo baat sabse zyada pareshan karti hai, us par is hafte ek chhota kadam lijiye"),
};

/** The evidence a turn may draw on: chart statements for its topics, the chart's limits, and situation-fitted steps. */
export function buildEvidence(snapshot: PrivateKundaliChart, frame: TurnFrame, question = ""): EvidenceItem[] {
  const i = frame.lang;
  const western = snapshot.provenance.method.startsWith("western-");
  const topics = frame.topics.includes("general") && frame.topics.length === 1 ? ["general", "career"] as Topic[] : frame.topics;
  const items: EvidenceItem[] = topics.flatMap((t) => t === "career" ? careerItems(snapshot, i, western)
    : t === "general" ? generalItems(snapshot, i, western) : areaItems(snapshot, i, t, western));
  const limit = (key: string) => ({ id: `limit.${key}`, topic: "any" as const, kind: "limit" as const, chart: false,
    backing: key, source: "LIMITS", text: pick(LIMITS[key]!, i) });
  if (frame.asks.includes("timing") || frame.asks.includes("decision")) {
    if (western) items.push(limit("western_timing"));
    items.push(limit("no_guarantee"));
  }
  // A demand for certainty or an exact month is answered with the limit, whatever was asked.
  for (const l of frame.limits) if (!items.some((e) => e.id === `limit.${l}`)) items.push(limit(l));
  if (frame.asks.includes("challenge")) for (const t of frame.topics) {
    if (!items.some((e) => e.kind === "challenge" && e.topic === t)) items.push({ ...limit("no_challenge"), id: `limit.no_challenge.${t}`, topic: t });
  }
  const strength = (topic: Topic) => {
    if (topic !== "career") return undefined;
    const lord = houseFacts(snapshot.chart, 10)?.lord;
    return lord ? KARAKA_ROLE.career[lord.planet] ?? PLANET_THEMES[lord.planet] : undefined;
  };
  // Steps: one per stated circumstance (most specific first), else one for the main topic.
  const keys: (Situation | Topic)[] = frame.situation.length ? frame.situation : [frame.topics[0] ?? "general"];
  for (const key of keys) items.push({ id: `practice.${key}`, topic: "any", kind: "practice", chart: false, source: "PRACTICE",
    backing: `rule ${key}`, text: pick(PRACTICE[key](strength("career")), i) });
  // The verified facts behind these insights, plus what the seeker names (POC-1).
  return [...items, ...chartFacts(snapshot, { topics, asks: frame.asks }, items, question)];
}
