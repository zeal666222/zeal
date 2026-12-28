// A second, deeper reading of a life topic the room has already read ("mujhe career ke related dhek ke batao" after the
// career reading, "aur batao" right after it), and a career decision ("naukri badalni chahiye?") answered against it.
// Live (25 Dec, Arjun) these went to the model, which never sees chart values and so could only say "agar dasham bhav
// mein shubh grah ho…". Everything here is read from the verified snapshot: the topic house and its occupants, its lord's
// house and dignity, the topic's traditional significators, full Parashari aspects on the house (Vedic only) and the
// topic varga (D10 for career, D9 for relationships). It names tendencies the tradition describes; it predicts no
// outcome, date or period.
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import { DIGNITY_LABEL, RULERS, dignity } from "./chart-comparison";
import { HOUSE_TOPICS, PLANET_THEMES, planetLabel } from "./private-interpretation";

type Chart = PrivateKundaliChart["chart"];
type Placement = Chart["planets"][number];
export type Tri = readonly [string, string, string];
export type DepthTopic = "career" | "relationships" | "wealth";

const TOPICS: Record<DepthTopic, { houses: number[]; karakas: string[]; varga?: 9 | 10; name: Tri; title: Tri }> = {
  career: { houses: [10], karakas: ["Sun", "Saturn", "Mercury"], varga: 10, name: ["career", "करियर", "career"],
    title: ["Your career in more detail", "आपका करियर — विस्तार से", "Aapka career — detail mein"] },
  relationships: { houses: [7], karakas: ["Venus", "Jupiter"], varga: 9, name: ["relationships", "रिश्तों", "rishton"],
    title: ["Your relationships in more detail", "आपके रिश्ते — विस्तार से", "Aapke rishte — detail mein"] },
  wealth: { houses: [2, 11], karakas: ["Jupiter", "Venus"], name: ["finances", "पैसे", "paise"],
    title: ["Your finances in more detail", "आपका पैसा — विस्तार से", "Aapka paisa — detail mein"] },
};
export const KARAKA_ROLE: Record<DepthTopic, Record<string, Tri>> = {
  career: {
    Sun: ["authority and being seen for your work", "ज़िम्मेदारी वाला पद और काम से पहचान", "zimmedari wala pad aur kaam se pehchaan"],
    Saturn: ["discipline and long-term service", "अनुशासन और लंबे समय तक टिककर काम", "discipline aur lambe samay tak tikkar kaam"],
    Mercury: ["communication, analysis and trade", "बातचीत, चीज़ों को परखना और व्यापार", "baatcheet, analysis aur business"],
  },
  relationships: {
    Venus: ["affection and partnership", "प्यार और साथ", "pyaar aur saath"],
    Jupiter: ["commitment and good counsel", "रिश्ता निभाना और सही सलाह", "commitment aur sahi salah"],
  },
  wealth: {
    Jupiter: ["growth and judgement with money", "पैसे की बढ़त और समझदारी", "paise ki badhat aur samajhdaari"],
    Venus: ["comfort and resources", "आराम और सुविधाएँ", "aaraam aur suvidhaayein"],
  },
};
const VEDIC_CLASS: readonly [number[], Tri][] = [
  [[1, 4, 7, 10], ["a strong, prominent house (kendra)", "मज़बूत, सामने वाला घर (केंद्र)", "mazboot, saamne wala house (kendra)"]],
  [[5, 9], ["a supportive house (trikona)", "साथ देने वाला घर (त्रिकोण)", "saath dene wala house (trikona)"]],
  [[3, 6, 11], ["a house that gets better with effort (upachaya)", "मेहनत से बेहतर होने वाला घर (उपचय)", "mehnat se behtar hone wala house (upachaya)"]],
  [[2], ["the house of money and speech", "पैसे और बोलचाल का घर", "paise aur bol-chaal ka house"]],
  [[8, 12], ["a harder house (dusthana) that works quietly or through change", "मुश्किल वाला घर (दुःस्थान), जो चुपचाप या बदलाव के ज़रिए काम करता है", "mushkil wala house (dusthana), jo chupchaap ya badlav ke zariye kaam karta hai"]],
];
const WESTERN_CLASS: readonly [number[], Tri][] = [
  [[1, 4, 7, 10], ["a strong, prominent house (angular)", "मज़बूत, सामने वाला घर (angular)", "mazboot, saamne wala house (angular)"]],
  [[2, 5, 8, 11], ["a steadying house (succedent)", "टिकाव देने वाला घर (succedent)", "tikaav dene wala house (succedent)"]],
  [[3, 6, 9, 12], ["an adaptable house (cadent)", "बदलाव के साथ ढलने वाला घर (cadent)", "badlav ke saath dhalne wala house (cadent)"]],
];
const houseClass = (house: number, i: number, western: boolean) =>
  (western ? WESTERN_CLASS : VEDIC_CLASS).find(([houses]) => houses.includes(house))?.[1][i] ?? "";
const theme = (house: number, i: number) => HOUSE_TOPICS[house - 1]?.[i] ?? "";
export const AND: Tri = [" and ", " और ", " aur "];
export const list = (items: string[], i: number) => items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + AND[i] + items.at(-1);
// "1st", "2nd", "3rd", "11th"; Hindi "10वीं"; Hinglish uses the English form ("10th house").
const enOrdinal = (n: number) => n % 100 >= 11 && n % 100 <= 13 ? `${n}th` : `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
// Hindi uses the feminine ordinal here: every Hindi use is a नज़र (aspect).
const HI_FEMININE = ["पहली", "दूसरी", "तीसरी", "चौथी", "पाँचवीं", "छठी", "सातवीं", "आठवीं", "नौवीं", "दसवीं", "ग्यारहवीं", "बारहवीं"];
const ordinal = (n: number, i: number) => [enOrdinal(n), HI_FEMININE[n - 1] ?? `${n}वीं`, enOrdinal(n)][i]!;
const withDignity = (p: Placement, i: number) => {
  const value = dignity(p.planet, p.sign);
  return value ? `${p.sign}, ${DIGNITY_LABEL[value][i]}` : p.sign;
};
const at = (p: Placement, i: number) => `${planetLabel(p.planet)} — ${withDignity(p, i)}, ${["house", "घर", "house"][i]} ${p.house}`;

// Full Parashari aspects (whole-sign): every planet the 7th; Mars also the 4th and 8th, Jupiter the 5th and 9th,
// Saturn the 3rd and 10th. The nodes' aspects differ between schools and are left out.
const SPECIAL: Record<string, number[]> = { Mars: [4, 8], Jupiter: [5, 9], Saturn: [3, 10] };
const CLASSICAL = new Set(["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"]);
export function aspectsOn(chart: Chart, target: number) {
  return chart.planets.flatMap((p) => {
    if (!CLASSICAL.has(p.planet) || p.house === target) return [];
    const nth = ((target - p.house + 12) % 12) + 1;
    return nth === 7 || SPECIAL[p.planet]?.includes(nth) ? [{ planet: p.planet, from: p.house, nth }] : [];
  });
}

type HouseFacts = { house: number; sign: string; lord?: Placement; occupants: Placement[] };
export function houseFacts(chart: Chart, house: number): HouseFacts | undefined {
  const sign = chart.houses.find((entry) => entry.house === house)?.sign;
  if (!sign) return undefined;
  const lordName = RULERS[sign];
  return { house, sign, lord: chart.planets.find(({ planet }) => planet === lordName),
    occupants: chart.planets.filter((planet) => planet.house === house) };
}

function factLines(chart: Chart, facts: HouseFacts, i: number, western: boolean) {
  const { house, sign, lord, occupants } = facts;
  const lines = [[
    `- House ${house} (${theme(house, i)}): ${sign}; ${occupants.length ? `in it: ${occupants.map((p) => `${planetLabel(p.planet)} (${withDignity(p, i)})`).join(", ")}` : "no planet in it"}.`,
    `- घर ${house} (${theme(house, i)}): ${sign}; ${occupants.length ? `इसमें: ${occupants.map((p) => `${planetLabel(p.planet)} (${withDignity(p, i)})`).join(", ")}` : "इसमें कोई ग्रह नहीं"}।`,
    `- House ${house} (${theme(house, i)}): ${sign}; ${occupants.length ? `ismein: ${occupants.map((p) => `${planetLabel(p.planet)} (${withDignity(p, i)})`).join(", ")}` : "ismein koi grah nahi"}.`,
  ][i]!];
  if (lord) lines.push([
    `- Its ruler ${planetLabel(lord.planet)}: ${withDignity(lord, i)}, house ${lord.house} — ${lord.house === house ? "in its own house" : houseClass(lord.house, i, western)}.`,
    `- इसका मालिक ${planetLabel(lord.planet)}: ${withDignity(lord, i)}, घर ${lord.house} — ${lord.house === house ? "अपने ही घर में" : houseClass(lord.house, i, western)}।`,
    `- Iska malik ${planetLabel(lord.planet)}: ${withDignity(lord, i)}, house ${lord.house} — ${lord.house === house ? "apne hi house mein" : houseClass(lord.house, i, western)}.`,
  ][i]!);
  if (!western) {
    const aspects = aspectsOn(chart, house).map(({ planet, from, nth }) =>
      [`${planetLabel(planet)} from house ${from} (${ordinal(nth, 0)} aspect)`, `घर ${from} से ${planetLabel(planet)} (${ordinal(nth, 1)} नज़र)`,
        `house ${from} se ${planetLabel(planet)} (${ordinal(nth, 2)} nazar)`][i]!);
    lines.push(aspects.length ? [
      `- Planets that look at house ${house} (full Parashari aspects): ${aspects.join("; ")}.`,
      `- घर ${house} पर पूरी नज़र (पाराशरी दृष्टि): ${aspects.join("; ")}।`,
      `- House ${house} par poori nazar (Parashari drishti): ${aspects.join("; ")}.`,
    ][i]! : [
      `- No planet looks at house ${house} with a full Parashari aspect.`,
      `- घर ${house} पर किसी ग्रह की पूरी नज़र (दृष्टि) नहीं है।`,
      `- House ${house} par kisi grah ki poori nazar (drishti) nahi hai.`,
    ][i]!);
  }
  return lines;
}

function lordSentence(facts: HouseFacts, topicName: string, i: number) {
  const { house, lord } = facts;
  if (!lord) return "";
  const name = planetLabel(lord.planet);
  if (lord.house === house) return [
    `${name}, the ruler of your ${ordinal(house, 0)} house, sits in that same house, which astrology reads as this part of life standing on its own feet.`,
    `${house}वें घर का मालिक ${name} अपने ही घर में है; ज्योतिष में इसका मतलब है कि ज़िंदगी का यह हिस्सा अपने दम पर चलता है।`,
    `${ordinal(house, 2)} house ka malik ${name} apne hi house mein hai; astrology mein iska matlab hai ki zindagi ka yeh hissa apne dum par chalta hai.`,
  ][i]!;
  return [
    `${name}, the ruler of your ${ordinal(house, 0)} house, sits in house ${lord.house}, so astrology links your ${topicName} with ${theme(lord.house, i)}.`,
    `${house}वें घर का मालिक ${name} घर ${lord.house} में है, इसलिए ज्योतिष आपके ${topicName} को ${theme(lord.house, i)} से जोड़ता है।`,
    `${ordinal(house, 2)} house ka malik ${name} house ${lord.house} mein hai, isliye astrology aapke ${topicName} ko ${theme(lord.house, i)} se jodta hai.`,
  ][i]!;
}

function strengthSentences(chart: Chart, topic: DepthTopic, lords: Placement[], i: number) {
  const names = [...new Set([...TOPICS[topic].karakas, ...lords.map(({ planet }) => planet)])];
  const placed = names.flatMap((name) => chart.planets.find(({ planet }) => planet === name) ?? []);
  const role = (p: Placement) => KARAKA_ROLE[topic][p.planet]?.[i] ?? PLANET_THEMES[p.planet]?.[i] ?? "";
  const strong = placed.filter((p) => { const d = dignity(p.planet, p.sign); return d === "exalted" || d === "own"; });
  const weak = placed.filter((p) => dignity(p.planet, p.sign) === "debilitated");
  const out = strong.slice(0, 2).map((p) => {
    const label = DIGNITY_LABEL[dignity(p.planet, p.sign)!][i];
    return [
      `${planetLabel(p.planet)} is ${dignity(p.planet, p.sign) === "own" ? `in its own sign, ${p.sign}` : `${label} in ${p.sign}`}, so astrology reads ${role(p)} as a steady strength for you.`,
      `${planetLabel(p.planet)} ${p.sign} में ${label} है, इसलिए ${role(p)} आपकी एक मज़बूत बात मानी जाती है।`,
      `${planetLabel(p.planet)} ${p.sign} mein ${label} hai, isliye ${role(p)} aapki ek mazboot baat maani jaati hai.`,
    ][i]!;
  });
  out.push(...weak.slice(0, 1).map((p) => [
    `${planetLabel(p.planet)} is in ${p.sign}, its weakest sign (debilitated), so astrology reads ${role(p)} as something you build with effort rather than something that comes easily.`,
    `${planetLabel(p.planet)} ${p.sign} में है, जो उसकी सबसे कमज़ोर राशि (नीच) है; इसका मतलब है कि ${role(p)} आसानी से नहीं, मेहनत से बनता है।`,
    `${planetLabel(p.planet)} ${p.sign} mein hai, jo uski sabse kamzor rashi (neech) hai; iska matlab hai ki ${role(p)} aasaani se nahi, mehnat se banta hai.`,
  ][i]!));
  // Only the lord and significators listed above are weighed here, so the sentence says so.
  if (!out.length) out.push([
    `Neither the house ruler nor the related planets listed above (${list(placed.map((p) => planetLabel(p.planet)), 0)}) is in its strongest sign, its own sign or its weakest sign.`,
    `ऊपर बताए ग्रहों (${list(placed.map((p) => planetLabel(p.planet)), 1)}) में से कोई भी अपनी सबसे मज़बूत, अपनी ख़ुद की या सबसे कमज़ोर राशि में नहीं है।`,
    `Upar bataye grahon (${list(placed.map((p) => planetLabel(p.planet)), 2)}) mein se koi bhi apni sabse mazboot, apni khud ki ya sabse kamzor rashi mein nahi hai.`,
  ][i]!);
  return out;
}

const CAUTION: Tri = [
  "These are tendencies astrology points to, not a forecast: they don't fix an outcome or a date.",
  "ये ज्योतिष के इशारे हैं, आख़िरी फ़ैसला नहीं: इनसे कोई नतीजा या तारीख तय नहीं होती।",
  "Yeh astrology ke ishare hain, aakhri faisla nahi: inse koi nateeja ya tareekh tay nahi hoti.",
];
function practicalStep(topic: DepthTopic, focus: string, i: number) {
  return ({
    career: [
      `One practical step: note two kinds of work where ${focus} already play a part for you, and try one of them in a small project this month.`,
      `एक व्यावहारिक कदम: ऐसे दो काम लिखिए जिनमें ${focus} पहले से आपके काम का हिस्सा हैं, और इस महीने उनमें से एक को किसी छोटे प्रोजेक्ट में आज़माइए।`,
      `Ek practical kadam: do aise kaam likhiye jahan ${focus} pehle se aapke kaam ka hissa hain, aur is mahine unmein se ek ko kisi chhote project mein aazmaiye.`,
    ],
    relationships: [
      `One practical step: name one expectation about ${focus} that you have not said out loud yet, and find a calm moment to talk about it.`,
      `एक व्यावहारिक कदम: ${focus} से जुड़ी एक ऐसी अपेक्षा पहचानिए जो आपने अब तक कही नहीं है, और शांत समय में उस पर बात कीजिए।`,
      `Ek practical kadam: ${focus} se judi ek aisi ummeed pehchaaniye jo aapne ab tak kahi nahi hai, aur shaant waqt mein us par baat kijiye.`,
    ],
    wealth: [
      `One practical step: for one month, write down where money comes from and where it goes, and notice how much of it connects to ${focus}.`,
      `एक व्यावहारिक कदम: एक महीने तक लिखिए कि पैसा कहाँ से आता है और कहाँ जाता है, और देखिए कि उसका कितना हिस्सा ${focus} से जुड़ा है।`,
      `Ek practical kadam: ek mahine tak likhiye ki paisa kahan se aata hai aur kahan jaata hai, aur dekhiye ki uska kitna hissa ${focus} se juda hai.`,
    ],
  } as const)[topic][i]!;
}

// ---- Career, read the way a consultant explains it (Vedic rooms). Every sentence names a verified value: the 10th
// lord and its house and companions, combustion measured from the verified degrees, dignities, the D10's 10th lord and
// Sun, and the current Vimshottari periods with the dates of the same calculation. No outcome is predicted.

/** What the tradition reads into the house the 10th lord (or a career planet) occupies, in a career context. */
export const CAREER_HOUSE: Tri[] = [
  ["self-directed work and personal initiative", "अपने दम पर किया काम और अपनी पहल", "apni pahal aur khud ki disha wala kaam"],
  ["earning, resources and speech", "कमाई, पैसा और बोलचाल", "kamai, paisa aur bol-chaal"],
  ["skills, initiative and communication", "हुनर, पहल और बातचीत", "hunar, pahal aur baatcheet"],
  ["a stable base, property and home", "पक्की नींव, प्रॉपर्टी और घर", "pakki neev, property aur ghar"],
  ["advising, creative work and teaching", "सलाह, क्रिएटिव काम और पढ़ाना", "salah, creative kaam aur padhana"],
  ["service, competition and problem-solving", "सेवा, मुक़ाबला और समस्याएँ सुलझाना", "seva, competition aur problems solve karna"],
  ["partners and clients", "साझेदार और क्लाइंट", "partners aur clients"],
  ["research, hidden work and change", "रिसर्च, पर्दे के पीछे का काम और बदलाव", "research, parde ke peeche ka kaam aur badlav"],
  ["teaching, guidance and higher learning", "पढ़ाना, सलाह देना और ऊँची पढ़ाई", "padhana, salah dena aur oonchi padhai"],
  ["the career itself, in a prominent way", "सीधे करियर, सबसे सामने", "seedhe career, sabse saamne"],
  ["networks, teams and gains", "नेटवर्क, टीम और फ़ायदा", "network, team aur fayda"],
  ["institutions, work abroad or behind the scenes", "बड़ी संस्थाएँ, विदेश या पर्दे के पीछे का काम", "badi companies, videsh ya parde ke peeche ka kaam"],
];
// Classical combustion orbs (degrees from the Sun); the second value applies when the planet is retrograde.
const COMBUST_ORB: Record<string, readonly [number, number]> = {
  Moon: [12, 12], Mars: [17, 17], Mercury: [14, 12], Jupiter: [11, 11], Venus: [10, 8], Saturn: [15, 15],
};
const longitude = (p: Placement) => p.signIndex * 30 + p.degree + (p.minute ?? 0) / 60;
/** Whole degrees between a planet and the Sun when it is within its combustion orb; undefined otherwise. */
export function combustGap(chart: Chart, p: Placement) {
  const sun = chart.planets.find(({ planet }) => planet === "Sun");
  const orb = COMBUST_ORB[p.planet];
  if (!sun || !orb) return undefined;
  const apart = Math.abs(longitude(p) - longitude(sun));
  const gap = Math.min(apart, 360 - apart);
  return gap <= orb[p.isRetrograde ? 1 : 0] ? Math.max(1, Math.round(gap)) : undefined;
}
const MONTHS: readonly [string[], string[]] = [
  ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"],
];
/** Roughly how long from the chart's own date to the end of a period, in everyday words (no dates). */
export function plainSpan(from: string, to: string, i: number): string {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  const months = (ty! - fy!) * 12 + (tm! - fm!);
  return months <= 6 ? ["the next few months", "अगले कुछ महीने", "agle kuch mahine"][i]!
    : months <= 15 ? ["roughly the next year", "लगभग अगला एक साल", "lagbhag agla ek saal"][i]!
    : months <= 30 ? ["roughly the next year or two", "लगभग अगले एक-दो साल", "lagbhag agle ek-do saal"][i]!
    : ["the next few years", "अगले कुछ साल", "agle kuch saal"][i]!;
}

export const day = (iso: string, i: number) => {
  const [year, month, date] = iso.split("-").map(Number);
  return `${date} ${MONTHS[i === 1 ? 1 : 0][month! - 1]} ${year}`;
};

function careerCore(snapshot: PrivateKundaliChart) {
  const chart = snapshot.chart;
  const lord = houseFacts(chart, 10)?.lord;
  return lord ? { chart, lord, name: planetLabel(lord.planet) } : undefined;
}

/** The current Vimshottari periods with their dates, and what each period lord means for career in this chart. */
export function careerTimingLine(snapshot: PrivateKundaliChart, i: number, short: boolean) {
  const periods = snapshot.summaries?.periods;
  if (!periods?.antardashaEnds) return "";
  const chart = snapshot.chart;
  const tenthLord = houseFacts(chart, 10)?.lord?.planet;
  const d10 = snapshot.divisionalCharts.find(({ division }) => division === 10);
  const d10Lord = d10 && houseFacts(d10, 10)?.lord?.planet;
  const roleOf = (planet: string): Tri | undefined => planet === tenthLord
    ? ["the ruler of your 10th house", "आपके 10वें घर का मालिक", "aapke 10th house ka malik"]
    : planet === d10Lord ? ["the ruler of the 10th house in your career chart (D10)", "करियर चार्ट (D10) में 10वें घर का मालिक", "career chart (D10) mein 10th house ka malik"]
    : chart.planets.some((p) => p.planet === planet && p.house === 10) ? ["placed in your 10th house", "आपके 10वें घर में बैठा", "aapke 10th house mein baitha"]
    : planet === "Sun" || planet === "Saturn" ? ["a planet linked with work", "काम से जुड़ा ग्रह", "kaam se juda grah"]
    : undefined;
  const { mahadasha, antardasha, antardashaEnds, next } = periods;
  const now = [
    `The period you're in (Vimshottari dasha, from the same chart): ${planetLabel(mahadasha)}'s main period, with ${planetLabel(antardasha)}'s sub-period until ${day(antardashaEnds, 0)}`,
    `अभी का दौर (विंशोत्तरी दशा, इसी चार्ट से): ${planetLabel(mahadasha)} का बड़ा दौर, और उसमें ${planetLabel(antardasha)} का छोटा दौर ${day(antardashaEnds, 1)} तक`,
    `Abhi ka daur (Vimshottari dasha, isi chart se): ${planetLabel(mahadasha)} ka bada daur, aur usmein ${planetLabel(antardasha)} ka chhota daur ${day(antardashaEnds, 2)} tak`,
  ][i]! + (next ? [
    `, then ${planetLabel(next.mahadasha)}–${planetLabel(next.antardasha)} until ${day(next.ends, 0)}.`,
    `, फिर ${planetLabel(next.mahadasha)}–${planetLabel(next.antardasha)} ${day(next.ends, 1)} तक।`,
    `, phir ${planetLabel(next.mahadasha)}–${planetLabel(next.antardasha)} ${day(next.ends, 2)} tak.`,
  ][i]! : [".", "।", "."][i]!);
  const lords = [...new Set([mahadasha, antardasha, ...(next ? [next.antardasha] : [])])];
  const roles = lords.flatMap((planet) => { const value = roleOf(planet); return value ? [[planet, value[i]!] as const] : []; });
  const parts = roles.map(([planet, value]) => [`${planetLabel(planet)} is ${value}`, `${planetLabel(planet)} ${value} है`,
    `${planetLabel(planet)} ${value} hai`][i]!);
  const careerLord = (planet?: string) => planet === tenthLord || planet === d10Lord;
  const focus = careerLord(antardasha) ? ["the current sub-period", "अभी के छोटे दौर", "abhi ke chhote daur"][i]
    : next && careerLord(next.antardasha) ? [`the ${planetLabel(next.antardasha)} sub-period`, `${planetLabel(next.antardasha)} के छोटे दौर`, `${planetLabel(next.antardasha)} ke chhote daur`][i]
    : undefined;
  const meaning = parts.length ? [
    ` ${parts.join("; ")}${focus ? `, so astrology reads ${focus} as a time when career matters come to the front` : ""}.`,
    ` ${parts.join("; ")}${focus ? `, इसलिए ज्योतिष में ${focus} को ऐसा समय माना जाता है जब करियर की बातें आगे आती हैं` : ""}।`,
    ` ${parts.join("; ")}${focus ? `, isliye jyotish mein ${focus} ko aisa samay maana jata hai jab career ki baatein aage aati hain` : ""}.`,
  ][i]! : "";
  const limit = short ? "" : [
    " These dates come from the chart calculation; they aren't a promise of any result.",
    " ये तारीख़ें चार्ट से निकली हैं, किसी नतीजे का वादा नहीं।",
    " Yeh tareekhein chart ke calculation se hain, kisi nateeje ka vaada nahi.",
  ][i]!;
  return now + meaning + limit;
}

/** A birth-time caution when the ascendant sits within a degree of a sign boundary. */
export function cuspLine(chart: Chart, i: number) {
  const degree = chart.ascendantDegree;
  if (degree === undefined || (degree >= 1 && degree < 29)) return "";
  const side = degree >= 29 ? ["the next sign", "अगली राशि", "agli rashi"][i] : ["the previous sign", "पिछली राशि", "pichhli rashi"][i];
  const shown = Math.floor(degree);
  return [
    `Your ascendant is at ${shown}° ${chart.ascendantSign}, within a degree of ${side}. If the recorded birth time is off by a few minutes, the ascendant and every house above would change, so it is worth checking the time on your birth record.`,
    `आपका लग्न ${chart.ascendantSign} के ${shown}° पर है, ${side} से एक डिग्री से भी कम दूर। जन्म समय में कुछ मिनट का फ़र्क हो तो लग्न और सारे घर बदल जाएँगे, इसलिए जन्म प्रमाण-पत्र पर समय एक बार देख लीजिए।`,
    `Aapka lagna ${chart.ascendantSign} ke ${shown}° par hai, ${side} se ek degree se bhi kam door. Janm samay mein kuch minute ka fark ho to lagna aur saare houses badal jayenge, isliye birth certificate par samay ek baar dekh lijiye.`,
  ][i]!;
}

/**
 * The detailed career reading ("tell me more", "jo bhi hai, detail mein"), after the first consultation has given the
 * 10th lord, its companions, combustion, dignity, the D10 10th lord and the periods. It goes a layer deeper instead of
 * repeating them: the career significators outside the 10th lord's house, full aspects on that house, where the D1 10th
 * lord and the significators sit in the D10, and the house each period lord occupies. Vedic rooms only.
 */
function careerConsultantReading(snapshot: PrivateKundaliChart, i: number) {
  const core = careerCore(snapshot);
  if (!core) return undefined;
  const { chart, lord, name } = core;
  const where = (house: number) => CAREER_HOUSE[house - 1]![i]!;
  const significators = TOPICS.career.karakas.flatMap((planet) => {
    const p = chart.planets.find((entry) => entry.planet === planet);
    return p && planet !== lord.planet && p.house !== lord.house ? [p] : [];
  });
  const karakaLines = significators.map((p) => [
    `${planetLabel(p.planet)}, a planet linked with ${KARAKA_ROLE.career[p.planet]![0]}, sits in house ${p.house}, so your career can also grow through ${where(p.house)}.`,
    `${planetLabel(p.planet)}, जो ${KARAKA_ROLE.career[p.planet]![1]} से जुड़ा ग्रह है, घर ${p.house} में है, इसलिए आपका करियर ${where(p.house)} के ज़रिए भी बढ़ सकता है।`,
    `${planetLabel(p.planet)}, jo ${KARAKA_ROLE.career[p.planet]![2]} se juda grah hai, house ${p.house} mein hai, isliye aapka career ${where(p.house)} ke zariye bhi badh sakta hai.`,
  ][i]!);
  const aspects = aspectsOn(chart, lord.house).map(({ planet, nth }) => [
    `${planetLabel(planet)} looks at house ${lord.house}, where ${name} sits (its ${ordinal(nth, 0)}-house aspect), which adds ${PLANET_THEMES[planet]?.[0] ?? "its themes"} to that work.`,
    `${planetLabel(planet)} की ${ordinal(nth, 1)} नज़र (दृष्टि) घर ${lord.house} पर पड़ती है, जहाँ ${name} बैठा है; इससे उस काम में ${PLANET_THEMES[planet]?.[1] ?? "उसकी बातें"} भी जुड़ती हैं।`,
    `${planetLabel(planet)} ki ${ordinal(nth, 2)} nazar (drishti) house ${lord.house} par padti hai, jahan ${name} baitha hai; isse us kaam mein ${PLANET_THEMES[planet]?.[2] ?? "uski baatein"} bhi judti hain.`,
  ][i]!);
  const tenthAspects = aspectsOn(chart, 10);
  if (!tenthAspects.length) aspects.push([
    "No planet looks at the 10th house itself with a full aspect, so most of the reading comes from where its ruler sits.",
    "10वें घर पर किसी ग्रह की पूरी नज़र (दृष्टि) नहीं पड़ती, इसलिए ज़्यादातर बात उसके मालिक ग्रह की जगह से समझ आती है।",
    "10th house par kisi grah ki poori nazar (drishti) nahi padti, isliye zyadatar baat uske malik grah ki jagah se samajh aati hai.",
  ][i]!);
  const d10 = snapshot.divisionalCharts.find(({ division }) => division === 10);
  const inD10 = d10 ? [lord, ...significators].flatMap((p) => {
    const there = d10.planets.find((entry) => entry.planet === p.planet);
    if (!there) return [];
    const mates = d10.planets.filter((entry) => entry.house === there.house && entry.planet !== p.planet).map((entry) => planetLabel(entry.planet));
    const who = p === lord ? [`${name}, the ruler of your D1 10th house,`, `${name} (D1 में 10वें घर का मालिक)`, `${name} (D1 mein 10th house ka malik)`][i]! : planetLabel(p.planet);
    return [[
      `In your career chart (D10), ${who} sits in house ${there.house} (${where(there.house)})${mates.length ? ` with ${list(mates, 0)}` : ""}.`,
      `करियर चार्ट (D10) में ${who} घर ${there.house} (${where(there.house)}) में है${mates.length ? `, साथ में ${list(mates, 1)}` : ""}।`,
      `Career chart (D10) mein ${who} house ${there.house} (${where(there.house)}) mein hai${mates.length ? `, saath mein ${list(mates, 2)}` : ""}.`,
    ][i]!];
  }) : [];
  const periods = snapshot.summaries?.periods;
  const periodLord = (planet: string) => chart.planets.find((p) => p.planet === planet);
  const now = periods?.antardashaEnds ? periodLord(periods.antardasha) : undefined;
  const next = periods?.next ? periodLord(periods.next.antardasha) : undefined;
  const periodLine = now ? [
    `Astrology reads a sub-period (antardasha) through the house its planet sits in: ${planetLabel(now.planet)}'s, running now, through house ${now.house} (${where(now.house)})${next ? `, and ${planetLabel(next.planet)}'s, from ${day(periods!.next!.starts, 0)}, through house ${next.house} (${where(next.house)})` : ""}. That is an emphasis to notice, not an event to wait for.`,
    `ज्योतिष में अंतर्दशा (छोटा दौर) उस ग्रह के घर से पढ़ी जाती है: अभी चल रही ${planetLabel(now.planet)} की अंतर्दशा घर ${now.house} (${where(now.house)}) से${next ? `, और ${day(periods!.next!.starts, 1)} से ${planetLabel(next.planet)} की घर ${next.house} (${where(next.house)}) से` : ""}। यह ध्यान देने वाला ज़ोर है, किसी घटना का इंतज़ार नहीं।`,
    `Jyotish mein antardasha (chhota daur) us grah ke house se padhi jaati hai: abhi chal rahi ${planetLabel(now.planet)} ki antardasha house ${now.house} (${where(now.house)}) se${next ? `, aur ${day(periods!.next!.starts, 2)} se ${planetLabel(next.planet)} ki house ${next.house} (${where(next.house)}) se` : ""}. Yeh dhyan dene wali baat hai, kisi ghatna ka intezaar nahi.`,
  ][i]! : "";
  const step = [
    "One small step from this: list the three kinds of work you've done that drew the most positive response, and note which of the themes above each one used.",
    "इससे एक छोटा कदम: ऐसे तीन तरह के काम लिखिए जिन पर आपको सबसे अच्छी प्रतिक्रिया मिली, और देखिए कि हर एक में ऊपर के किस विषय का उपयोग हुआ।",
    "Isse ek chhota kadam: aise teen tarah ke kaam likhiye jin par aapko sabse achha response mila, aur dekhiye ki har ek mein upar ke kis vishay ka upyog hua.",
  ][i]!;
  const question = [
    "Which of these feels closest to the work you do now?",
    "इनमें से कौन-सी बात आपके अभी के काम के सबसे क़रीब लगती है?",
    "Inmein se kaunsi baat aapke abhi ke kaam ke sabse kareeb lagti hai?",
  ][i]!;
  return [
    karakaLines.join(" "),
    aspects.join(" "),
    inD10.join(" "),
    periodLine,
    CAUTION[i] + " " + step,
    question,
  ].filter(Boolean).join("\n\n");
}

/** The detailed reading of one life topic, from the verified D1 (or Western natal chart) and the topic varga. */
export function topicDeepReading(snapshot: PrivateKundaliChart, topic: DepthTopic, i: number,
  names: { d1: string; d9: string; d10: string; western: string }) {
  const western = snapshot.provenance.method.startsWith("western-");
  const config = TOPICS[topic];
  const chart = snapshot.chart;
  const all = config.houses.flatMap((house) => houseFacts(chart, house) ?? []);
  if (!all.length) return undefined;
  const topicName = config.name[i]!;
  const blocks = [`**${config.title[i]} · ${western ? names.western : names.d1}**`, ...all.flatMap((facts) => factLines(chart, facts, i, western))];
  blocks.push(["- Planets linked with this: ", "- इस विषय से जुड़े ग्रह: ", "- Is vishay se jude grah: "][i]! + config.karakas
    .flatMap((name) => chart.planets.find(({ planet }) => planet === name) ?? []).map((p) => at(p, i)).join("; "));

  const notes = topicNotes(snapshot, topic, i, names);
  const together = notes.map(({ text }) => text);
  const varga = !western && config.varga ? snapshot.divisionalCharts.find(({ division }) => division === config.varga) : undefined;
  const vargaFacts = varga && houseFacts(varga, config.houses[0]!);
  if (varga && vargaFacts) {
    const vargaName = config.varga === 10 ? names.d10 : names.d9;
    blocks.push("", `**${vargaName}**`, [
      `- ${["Lagna", "लग्न", "Lagna"][i]}: ${varga.ascendantSign}`,
      ...factLines(varga, vargaFacts, i, false).filter((line) => !/Parashari|पाराशरी/u.test(line)),
    ].join("\n"));
  }
  const focus = all[0]!.lord ? theme(all[0]!.lord.house, i) : theme(all[0]!.house, i);
  const consultant = topic === "career" && !western ? careerConsultantReading(snapshot, i) : undefined;
  return blocks.join("\n") + "\n\n**" + ["Putting it together", "सब साथ में देखें तो", "Sab saath mein dekhein to"][i] + "**\n"
    + (consultant ?? together.join(" ") + "\n\n" + CAUTION[i] + " " + practicalStep(topic, focus, i));
}

/** The verified sentences behind a topic's detailed reading, each tagged with what it rests on: the house ruler
 *  ("lord", the link the short readings already give), planets in the house, a planet's strength ("none" when no
 *  listed planet is strong or weak), an aspect, or the divisional chart. Shared by the detailed reading and by a
 *  follow-up that must add something new to a short reading already given (28 Dec 2026). */
export type TopicNoteKind = "lord" | "occupants" | "strength" | "strength-none" | "aspect" | "varga";
export function topicNotes(snapshot: PrivateKundaliChart, topic: DepthTopic, i: number,
  names: { d1: string; d9: string; d10: string; western: string }): { kind: TopicNoteKind; text: string }[] {
  const western = snapshot.provenance.method.startsWith("western-");
  const config = TOPICS[topic];
  const chart = snapshot.chart;
  const all = config.houses.flatMap((house) => houseFacts(chart, house) ?? []);
  if (!all.length) return [];
  const topicName = config.name[i]!;
  const notes: { kind: TopicNoteKind; text: string }[] = all.flatMap((facts) => {
    const text = lordSentence(facts, topicName, i);
    return text ? [{ kind: "lord" as const, text }] : [];
  });
  let pending: TopicNoteKind = "occupants";
  const together = { push: (...texts: string[]) => { for (const text of texts) notes.push({ kind: pending, text }); } };
  for (const facts of all) {
    const named = facts.occupants.slice(0, 3).flatMap((p) => {
      const planetTheme = PLANET_THEMES[p.planet]?.[i];
      return planetTheme ? [`${planetLabel(p.planet)} (${planetTheme})`] : [];
    });
    if (named.length) together.push([
      `${named.length > 1 ? "The planets" : "The planet"} in house ${facts.house} itself ${named.length > 1 ? "add their" : "adds its"} own themes: ${list(named, 0)}.`,
      `घर ${facts.house} में ${named.length > 1 ? "बैठे ग्रह अपनी बातें जोड़ते हैं" : "बैठा ग्रह अपनी बात जोड़ता है"}: ${list(named, 1)}।`,
      `House ${facts.house} mein ${named.length > 1 ? "baithe grah apni baatein jodte hain" : "baitha grah apni baat jodta hai"}: ${list(named, 2)}.`,
    ][i]!);
  }
  const strength = strengthSentences(chart, topic, all.flatMap(({ lord }) => lord ?? []), i);
  pending = strength.length === 1 && /^(?:Neither the house ruler|Upar bataye grahon|ऊपर बताए ग्रहों)/u.test(strength[0]!) ? "strength-none" : "strength";
  together.push(...strength);
  pending = "aspect";
  if (!western) for (const { planet } of aspectsOn(chart, all[0]!.house).slice(0, 2)) {
    const planetTheme = PLANET_THEMES[planet]?.[i];
    if (planetTheme) together.push([
      `${planetLabel(planet)} also looks at house ${all[0]!.house} (an aspect), bringing ${planetTheme} into this area as well.`,
      `घर ${all[0]!.house} पर ${planetLabel(planet)} की नज़र (दृष्टि) इस हिस्से में ${planetTheme} भी लाती है।`,
      `House ${all[0]!.house} par ${planetLabel(planet)} ki nazar (drishti) is hisse mein ${planetTheme} bhi laati hai.`,
    ][i]!);
  }

  pending = "varga";
  const varga = !western && config.varga ? snapshot.divisionalCharts.find(({ division }) => division === config.varga) : undefined;
  const vargaFacts = varga && houseFacts(varga, config.houses[0]!);
  if (varga && vargaFacts) {
    void names;
    const lord = vargaFacts.lord;
    const d1Lord = all[0]!.lord;
    if (lord && lord.house !== vargaFacts.house) together.push(d1Lord && theme(d1Lord.house, i) === theme(lord.house, i) ? [
      `In the D${config.varga} the same ruler-to-house link repeats (house ${lord.house}), so the emphasis on ${theme(lord.house, i)} repeats.`,
      `D${config.varga} में भी मालिक ग्रह घर ${lord.house} में है, इसलिए ${theme(lord.house, i)} पर ज़ोर दोहराया जाता है।`,
      `D${config.varga} mein bhi malik grah house ${lord.house} mein hai, isliye ${theme(lord.house, i)} par zor dohraya jata hai.`,
    ][i]! : [
      `In the D${config.varga}, the ${ordinal(vargaFacts.house, 0)}-house ruler ${planetLabel(lord.planet)} in house ${lord.house} adds a second angle: ${theme(lord.house, i)}.`,
      `D${config.varga} में ${vargaFacts.house}वें घर का मालिक ${planetLabel(lord.planet)} घर ${lord.house} में है, जो एक और पहलू जोड़ता है: ${theme(lord.house, i)}।`,
      `D${config.varga} mein ${ordinal(vargaFacts.house, 2)} house ka malik ${planetLabel(lord.planet)} house ${lord.house} mein hai, jo ek aur pehlu jodta hai: ${theme(lord.house, i)}.`,
    ][i]!);
  }
  return notes;
}

/** "Mujhe naukri badalni chahiye?" after the career reading: the reading's main link, no verdict, and what to weigh. */
export function careerDecisionReading(snapshot: PrivateKundaliChart, i: number) {
  const western = snapshot.provenance.method.startsWith("western-");
  const chart = snapshot.chart;
  const tenth = houseFacts(chart, 10);
  const lord = tenth?.lord;
  if (!tenth || !lord) return undefined;
  const focus = lord.house === 10 ? theme(10, i) : theme(lord.house, i);
  const strong = TOPICS.career.karakas.flatMap((name) => chart.planets.find(({ planet }) => planet === name) ?? [])
    .find((p) => { const d = dignity(p.planet, p.sign); return d === "exalted" || d === "own"; });
  const chartWord = western ? ["chart", "चार्ट", "chart"][i]! : ["chart", "कुंडली", "kundali"][i]!;
  const link = [
    `On changing jobs: your ${chartWord} links work with ${focus}. The ruler of your 10th house (the house of career), ${planetLabel(lord.planet)}, is in house ${lord.house} (${withDignity(lord, i)}).`,
    `नौकरी बदलने के फ़ैसले पर: ${western ? "आपका चार्ट" : "आपकी कुंडली"} काम को ${focus} से ${western ? "जोड़ता" : "जोड़ती"} है। 10वें घर (करियर का घर) का मालिक ${planetLabel(lord.planet)} घर ${lord.house} (${withDignity(lord, i)}) में है।`,
    `Naukri badalne ke faisle par: ${western ? "Aapka chart" : "Aapki kundali"} kaam ko ${focus} se ${western ? "jodta" : "jodti"} hai. 10th house (career ka ghar) ka malik ${planetLabel(lord.planet)} house ${lord.house} (${withDignity(lord, i)}) mein hai.`,
  ][i]! + (strong ? " " + [
    `${planetLabel(strong.planet)} is ${dignity(strong.planet, strong.sign) === "own" ? "in its own sign" : "exalted"}, so ${KARAKA_ROLE.career[strong.planet]![0]} is a strength to carry into any role.`,
    `${planetLabel(strong.planet)} ${DIGNITY_LABEL[dignity(strong.planet, strong.sign)!][1]} में है, इसलिए ${KARAKA_ROLE.career[strong.planet]![1]} ऐसी ताक़त है जो किसी भी भूमिका में साथ रहेगी।`,
    `${planetLabel(strong.planet)} ${DIGNITY_LABEL[dignity(strong.planet, strong.sign)!][2]} mein hai, isliye ${KARAKA_ROLE.career[strong.planet]![2]} aisi taaqat hai jo kisi bhi role mein saath rahegi.`,
  ][i]! : "");
  const limit = [
    `A ${chartWord} cannot make this decision for you, and I won't predict how a switch turns out or when to make it. It does give you one more question for any new role: does it leave more room for ${focus}?`,
    `${chartWord} यह फ़ैसला आपके लिए नहीं ले ${western ? "सकता" : "सकती"}, और बदलाव का नतीजा क्या होगा या कब करना चाहिए, यह यहाँ नहीं बताया जाएगा। हाँ, किसी भी नई भूमिका के लिए एक सवाल और मिलता है: क्या उसमें ${focus} के लिए ज़्यादा जगह है?`,
    `${western ? "Chart" : "Kundali"} yeh faisla aapke liye nahi le ${western ? "sakta" : "sakti"}, aur badlav ka nateeja kya hoga ya kab karna chahiye, yeh yahan nahi bataya jayega. Haan, kisi bhi naye role ke liye ek sawal aur milta hai: kya usmein ${focus} ke liye zyada jagah hai?`,
  ][i]!;
  const weigh = [
    "Before deciding, weigh three things:\n1. Name what isn't working now: the role, the people, the pay or the room to learn. A move fixes only some of these.\n2. Make sure any new offer is clear in writing (role, pay, joining date), and keep three to six months of expenses saved.\n3. Talk to someone who does that work now and ask what a normal week looks like.",
    "फ़ैसले से पहले तीन बातें तौलिए:\n1. लिखिए कि अभी क्या ठीक नहीं चल रहा: भूमिका, लोग, वेतन या सीखने की गुंजाइश। नौकरी बदलने से इनमें से कुछ ही बदलते हैं।\n2. नया ऑफ़र लिखित में साफ़ हो (भूमिका, वेतन, जॉइनिंग), और तीन से छह महीने के खर्च की बचत रखिए।\n3. उस काम को अभी कर रहे किसी व्यक्ति से पूछिए कि एक आम हफ़्ता कैसा होता है।",
    "Faisle se pehle teen baatein toliye:\n1. Likhiye ki abhi kya theek nahi chal raha: role, log, salary ya seekhne ki gunjaish. Naukri badalne se inmein se kuch hi badalte hain.\n2. Naya offer likhit mein saaf ho (role, salary, joining), aur teen se chhe mahine ke kharche ki bachat rakhiye.\n3. Us kaam ko abhi kar rahe kisi insaan se poochiye ki ek normal hafta kaisa hota hai.",
  ][i]!;
  // No bold title of its own: the plain-language replies carry only the chart header (owner review, 28 Dec 2026).
  return [link, limit, weigh].join("\n\n");
}
