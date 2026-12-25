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
type Tri = readonly [string, string, string];
export type DepthTopic = "career" | "relationships" | "wealth";

const TOPICS: Record<DepthTopic, { houses: number[]; karakas: string[]; varga?: 9 | 10; name: Tri; title: Tri }> = {
  career: { houses: [10], karakas: ["Sun", "Saturn", "Mercury"], varga: 10, name: ["career", "करियर", "career"],
    title: ["Your career in more detail", "आपका करियर — विस्तार से", "Aapka career — detail mein"] },
  relationships: { houses: [7], karakas: ["Venus", "Jupiter"], varga: 9, name: ["relationships", "रिश्तों", "rishton"],
    title: ["Your relationships in more detail", "आपके रिश्ते — विस्तार से", "Aapke rishte — detail mein"] },
  wealth: { houses: [2, 11], karakas: ["Jupiter", "Venus"], name: ["finances", "धन", "dhan"],
    title: ["Your finances in more detail", "आपका धन — विस्तार से", "Aapka dhan — detail mein"] },
};
const KARAKA_ROLE: Record<DepthTopic, Record<string, Tri>> = {
  career: {
    Sun: ["authority and being seen for your work", "अधिकार और काम से पहचान", "adhikar aur kaam se pehchaan"],
    Saturn: ["discipline and long-term service", "अनुशासन और लंबे समय की सेवा", "anushasan aur lambe samay ki seva"],
    Mercury: ["communication, analysis and trade", "संवाद, विश्लेषण और व्यापार", "baatcheet, analysis aur vyapar"],
  },
  relationships: {
    Venus: ["affection and partnership", "स्नेह और साझेदारी", "sneh aur saajhedaari"],
    Jupiter: ["commitment and good counsel", "प्रतिबद्धता और सही सलाह", "commitment aur sahi salah"],
  },
  wealth: {
    Jupiter: ["growth and judgement with money", "धन की बढ़त और विवेक", "dhan ki badhat aur vivek"],
    Venus: ["comfort and resources", "सुख-सुविधा और साधन", "sukh-suvidha aur saadhan"],
  },
};
const VEDIC_CLASS: readonly [number[], Tri][] = [
  [[1, 4, 7, 10], ["an angular (kendra) house, which the tradition reads as prominent", "केंद्र भाव, जिसे परंपरा में प्रमुख माना जाता है", "kendra bhav, jise parampara mein prominent mana jata hai"]],
  [[5, 9], ["a trine (trikona) house, which the tradition reads as supportive", "त्रिकोण भाव, जिसे परंपरा में सहायक माना जाता है", "trikona bhav, jise parampara mein sahayak mana jata hai"]],
  [[3, 6, 11], ["a growth (upachaya) house, which the tradition reads as improving with effort", "उपचय भाव, जिसे मेहनत से बेहतर होता माना जाता है", "upachaya bhav, jise mehnat se behtar hota mana jata hai"]],
  [[2], ["the house of resources and speech", "धन और वाणी का भाव", "dhan aur vaani ka bhav"]],
  [[8, 12], ["a hidden (dusthana) house, which the tradition reads as working quietly or through change", "दुःस्थान भाव, जिसे परंपरा में शांत रूप से या बदलाव के ज़रिए काम करने वाला माना जाता है", "dusthana bhav, jise parampara mein chupchaap ya badlav ke zariye kaam karne wala mana jata hai"]],
];
const WESTERN_CLASS: readonly [number[], Tri][] = [
  [[1, 4, 7, 10], ["an angular house, traditionally read as prominent", "कोणीय (angular) भाव, जिसे परंपरा में प्रमुख माना जाता है", "angular house, jise parampara mein prominent mana jata hai"]],
  [[2, 5, 8, 11], ["a succedent house, traditionally read as steadying", "अनुवर्ती (succedent) भाव, जिसे परंपरा में स्थिरता देने वाला माना जाता है", "succedent house, jise parampara mein sthirta dene wala mana jata hai"]],
  [[3, 6, 9, 12], ["a cadent house, traditionally read as adaptable", "अपोक्लिम (cadent) भाव, जिसे परंपरा में लचीला माना जाता है", "cadent house, jise parampara mein lachila mana jata hai"]],
];
const houseClass = (house: number, i: number, western: boolean) =>
  (western ? WESTERN_CLASS : VEDIC_CLASS).find(([houses]) => houses.includes(house))?.[1][i] ?? "";
const theme = (house: number, i: number) => HOUSE_TOPICS[house - 1]?.[i] ?? "";
const AND: Tri = [" and ", " और ", " aur "];
const list = (items: string[], i: number) => items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + AND[i] + items.at(-1);
const ordinal = (n: number, i: number) => [n === 3 ? "3rd" : `${n}th`, `${n}वीं`, `${n}vi`][i]!;
const withDignity = (p: Placement, i: number) => {
  const value = dignity(p.planet, p.sign);
  return value ? `${p.sign}, ${DIGNITY_LABEL[value][i]}` : p.sign;
};
const at = (p: Placement, i: number) => `${planetLabel(p.planet)} — ${withDignity(p, i)}, ${["house", "भाव", "bhav"][i]} ${p.house}`;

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
function houseFacts(chart: Chart, house: number): HouseFacts | undefined {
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
    `- भाव ${house} (${theme(house, i)}): ${sign}; ${occupants.length ? `इसमें: ${occupants.map((p) => `${planetLabel(p.planet)} (${withDignity(p, i)})`).join(", ")}` : "इसमें कोई ग्रह नहीं"}।`,
    `- Bhav ${house} (${theme(house, i)}): ${sign}; ${occupants.length ? `ismein: ${occupants.map((p) => `${planetLabel(p.planet)} (${withDignity(p, i)})`).join(", ")}` : "ismein koi grah nahi"}.`,
  ][i]!];
  if (lord) lines.push([
    `- Its lord ${planetLabel(lord.planet)}: ${withDignity(lord, i)}, house ${lord.house} — ${lord.house === house ? "in its own house" : houseClass(lord.house, i, western)}.`,
    `- इसके स्वामी ${planetLabel(lord.planet)}: ${withDignity(lord, i)}, भाव ${lord.house} — ${lord.house === house ? "अपने ही भाव में" : houseClass(lord.house, i, western)}।`,
    `- Iske swami ${planetLabel(lord.planet)}: ${withDignity(lord, i)}, bhav ${lord.house} — ${lord.house === house ? "apne hi bhav mein" : houseClass(lord.house, i, western)}.`,
  ][i]!);
  if (!western) {
    const aspects = aspectsOn(chart, house).map(({ planet, from, nth }) =>
      [`${planetLabel(planet)} from house ${from} (${ordinal(nth, 0)} aspect)`, `भाव ${from} से ${planetLabel(planet)} (${ordinal(nth, 1)} दृष्टि)`,
        `bhav ${from} se ${planetLabel(planet)} (${ordinal(nth, 2)} drishti)`][i]!);
    lines.push(aspects.length ? [
      `- Full Parashari aspects on house ${house}: ${aspects.join("; ")}.`,
      `- भाव ${house} पर पूर्ण पाराशरी दृष्टि: ${aspects.join("; ")}।`,
      `- Bhav ${house} par poori Parashari drishti: ${aspects.join("; ")}.`,
    ][i]! : [
      `- No planet casts a full Parashari aspect on house ${house}.`,
      `- भाव ${house} पर किसी ग्रह की पूर्ण पाराशरी दृष्टि नहीं है।`,
      `- Bhav ${house} par kisi grah ki poori Parashari drishti nahi hai.`,
    ][i]!);
  }
  return lines;
}

function lordSentence(facts: HouseFacts, topicName: string, i: number) {
  const { house, lord } = facts;
  if (!lord) return "";
  const name = planetLabel(lord.planet);
  if (lord.house === house) return [
    `The ${ordinal(house, 0)}-house lord ${name} sits in its own house, which the tradition reads as this area of life standing on its own footing.`,
    `${house}वें भाव के स्वामी ${name} अपने ही भाव में हैं; परंपरा इसे जीवन के इस हिस्से का अपने पैरों पर खड़ा होना मानती है।`,
    `${house}ve bhav ke swami ${name} apne hi bhav mein hain; parampara ise zindagi ke is hisse ka apne pairon par khada hona maanti hai.`,
  ][i]!;
  return [
    `With the ${ordinal(house, 0)}-house lord ${name} in house ${lord.house}, the tradition links your ${topicName} with ${theme(lord.house, i)}.`,
    `${house}वें भाव के स्वामी ${name} भाव ${lord.house} में हैं, इसलिए परंपरा आपके ${topicName} को ${theme(lord.house, i)} से जोड़ती है।`,
    `${house}ve bhav ke swami ${name} bhav ${lord.house} mein hain, isliye parampara aapke ${topicName} ko ${theme(lord.house, i)} se jodti hai.`,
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
      `${planetLabel(p.planet)} is ${dignity(p.planet, p.sign) === "own" ? `in its own sign, ${p.sign}` : `${label} in ${p.sign}`}, so the tradition reads ${role(p)} as a steady strength here.`,
      `${planetLabel(p.planet)} ${p.sign} में ${label} हैं, इसलिए परंपरा ${role(p)} को यहाँ एक मज़बूत पक्ष मानती है।`,
      `${planetLabel(p.planet)} ${p.sign} mein ${label} hain, isliye parampara ${role(p)} ko yahan ek mazboot pehlu maanti hai.`,
    ][i]!;
  });
  out.push(...weak.slice(0, 1).map((p) => [
    `${planetLabel(p.planet)} is debilitated in ${p.sign}; the tradition reads ${role(p)} as something built through deliberate effort rather than coming easily.`,
    `${planetLabel(p.planet)} ${p.sign} में नीच हैं; परंपरा के अनुसार ${role(p)} आसानी से नहीं, सोची-समझी मेहनत से बनता है।`,
    `${planetLabel(p.planet)} ${p.sign} mein neech hain; parampara ke hisaab se ${role(p)} aasaani se nahi, soch-samajhkar ki gayi mehnat se banta hai.`,
  ][i]!));
  // Only the lord and significators listed above are weighed here, so the sentence says so.
  if (!out.length) out.push([
    `Neither the house lord nor the significators listed above (${list(placed.map((p) => planetLabel(p.planet)), 0)}) is exalted, in its own sign or debilitated.`,
    `ऊपर बताए स्वामी और कारक ग्रहों (${list(placed.map((p) => planetLabel(p.planet)), 1)}) में से कोई उच्च, स्वराशि या नीच नहीं है।`,
    `Upar bataye swami aur karak grahon (${list(placed.map((p) => planetLabel(p.planet)), 2)}) mein se koi uchch, swarashi ya neech nahi hai.`,
  ][i]!);
  return out;
}

const CAUTION: Tri = [
  "These are tendencies the tradition describes, not a forecast: they do not fix an outcome or a date.",
  "ये परंपरा में बताए गए झुकाव हैं, भविष्यवाणी नहीं: इनसे कोई परिणाम या तारीख तय नहीं होती।",
  "Yeh parampara ke bataye jhukav hain, bhavishyavani nahi: inse koi nateeja ya tareekh tay nahi hoti.",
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
const CAREER_HOUSE: Tri[] = [
  ["self-directed work and personal initiative", "स्व-निर्देशित काम और अपनी पहल", "apni pahal aur khud ki disha wala kaam"],
  ["earning, resources and speech", "कमाई, साधन और वाणी", "kamai, saadhan aur vaani"],
  ["skills, initiative and communication", "हुनर, पहल और संवाद", "hunar, pahal aur baatcheet"],
  ["a stable base, property and home", "स्थिर आधार, संपत्ति और घर", "sthir aadhar, property aur ghar"],
  ["advising, creative work and teaching", "सलाह, रचनात्मक काम और शिक्षण", "salah, creative kaam aur padhana"],
  ["service, competition and problem-solving", "सेवा, प्रतिस्पर्धा और समस्याएँ सुलझाना", "seva, competition aur problems solve karna"],
  ["partners and clients", "साझेदार और क्लाइंट", "partners aur clients"],
  ["research, hidden work and change", "शोध, पर्दे के पीछे का काम और बदलाव", "research, parde ke peeche ka kaam aur badlav"],
  ["teaching, guidance and higher learning", "शिक्षण, मार्गदर्शन और उच्च शिक्षा", "padhana, margdarshan aur oonchi padhai"],
  ["the career itself, in a prominent way", "स्वयं करियर, प्रमुख रूप से", "khud career, prominent roop se"],
  ["networks, teams and gains", "नेटवर्क, टीम और लाभ", "network, team aur labh"],
  ["institutions, work abroad or behind the scenes", "संस्थाएँ, विदेश या पर्दे के पीछे का काम", "sansthayein, videsh ya parde ke peeche ka kaam"],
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
const day = (iso: string, i: number) => {
  const [year, month, date] = iso.split("-").map(Number);
  return `${date} ${MONTHS[i === 1 ? 1 : 0][month! - 1]} ${year}`;
};
const ascendantLord = (chart: Chart) => RULERS[chart.ascendantSign];

function careerCore(snapshot: PrivateKundaliChart, i: number) {
  const chart = snapshot.chart;
  const tenth = houseFacts(chart, 10);
  const lord = tenth?.lord;
  if (!tenth || !lord) return undefined;
  const name = planetLabel(lord.planet);
  const alsoLagna = ascendantLord(chart) === lord.planet;
  const companions = chart.planets.filter((p) => p.house === lord.house && p.planet !== lord.planet).map((p) => planetLabel(p.planet));
  const lordDignity = dignity(lord.planet, lord.sign);
  const where = `${lord.house === 10 ? ["the 10th itself", "दशम भाव में ही", "dasve bhav mein hi"][i] : [`house ${lord.house}`, `भाव ${lord.house}`, `bhav ${lord.house}`][i]} (${lordDignity ? `${lord.sign}, ${DIGNITY_LABEL[lordDignity][i]}` : lord.sign})`;
  const lead = [
    `Your 10th-house lord is ${name}${alsoLagna ? ", which also rules your ascendant," : ""} and it sits in ${where}${companions.length ? ` with ${list(companions, 0)}` : ""}.`,
    `आपके दशम भाव के स्वामी ${name} हैं${alsoLagna ? " — यही आपके लग्न के भी स्वामी हैं —" : ""} और वे ${where} में${companions.length ? ` ${list(companions, 1)} के साथ` : ""} बैठे हैं।`,
    `Aapke dasve bhav ke swami ${name} hain${alsoLagna ? " — yahi aapke lagna ke bhi swami hain —" : ""} aur woh ${where} mein${companions.length ? ` ${list(companions, 2)} ke saath` : ""} baithe hain.`,
  ][i]!;
  const role = KARAKA_ROLE.career[lord.planet]?.[i] ?? PLANET_THEMES[lord.planet]?.[i];
  const meaning = [
    `The tradition reads this as a career that grows through ${CAREER_HOUSE[lord.house - 1]![0]}${role ? `, with ${name}'s ${role} at the centre of the work` : ""}.`,
    `परंपरा इसे ऐसा करियर मानती है जो ${CAREER_HOUSE[lord.house - 1]![1]} के ज़रिए बढ़ता है${role ? `, और काम के केंद्र में ${name} के विषय हैं: ${role}` : ""}।`,
    `Parampara ise aisa career maanti hai jo ${CAREER_HOUSE[lord.house - 1]![2]} ke zariye badhta hai${role ? `, aur kaam ke beech mein ${name} ke vishay hain: ${role}` : ""}.`,
  ][i]!;
  const nuances: string[] = [];
  const gap = combustGap(chart, lord);
  if (gap !== undefined) nuances.push([
    `${name} is ${gap}° from the Sun, close enough to be called combust: the tradition reads its work as showing first through a senior or the wider team, and only then under your own name.`,
    `${name} सूर्य से ${gap}° पर हैं, इतने पास कि उन्हें अस्त कहा जाता है: परंपरा के अनुसार इनका काम पहले किसी वरिष्ठ या पूरी टीम के ज़रिए दिखता है, फिर आपके नाम से।`,
    `${name} Sun se ${gap}° par hain, itne paas ki unhe asta (combust) kaha jata hai: parampara ke hisaab se inka kaam pehle kisi senior ya poori team ke zariye dikhta hai, phir aapke naam se.`,
  ][i]!);
  if (lordDignity === "debilitated") nuances.push([
    `${name} is debilitated in ${lord.sign}, which the tradition reads as career strength built through deliberate effort rather than given.`,
    `${name} ${lord.sign} में नीच हैं; परंपरा इसे ऐसी करियर ताक़त मानती है जो मिलती नहीं, सोची-समझी मेहनत से बनती है।`,
    `${name} ${lord.sign} mein neech hain; parampara ise aisi career taaqat maanti hai jo milti nahi, soch-samajhkar ki gayi mehnat se banti hai.`,
  ][i]!);
  for (const p of chart.planets.filter((p) => (p.house === lord.house || p.house === 10) && p.planet !== lord.planet
    && dignity(p.planet, p.sign) === "debilitated")) nuances.push([
    `${planetLabel(p.planet)} is in ${p.sign}, its debilitation sign, in ${p.house === 10 ? "the 10th" : "the same house"}; the tradition reads ${PLANET_THEMES[p.planet]?.[0] ?? "its themes"} there as built through deliberate effort.`,
    `${p.house === 10 ? "दशम भाव" : "उसी भाव"} में ${planetLabel(p.planet)} ${p.sign} में हैं, जो उनकी नीच राशि है; परंपरा वहाँ ${PLANET_THEMES[p.planet]?.[1] ?? "उनके विषयों"} को सोची-समझी मेहनत से बनने वाला मानती है।`,
    `${p.house === 10 ? "Dasve bhav" : "Usi bhav"} mein ${planetLabel(p.planet)} ${p.sign} mein hain, jo unki neech rashi hai; parampara wahan ${PLANET_THEMES[p.planet]?.[2] ?? "unke vishay"} ko soch-samajhkar ki gayi mehnat se banne wala maanti hai.`,
  ][i]!);
  for (const p of chart.planets.filter((p) => p.house === lord.house && p.planet !== lord.planet
    && (dignity(p.planet, p.sign) === "exalted" || dignity(p.planet, p.sign) === "own"))) nuances.push([
    `${planetLabel(p.planet)} shares that house in ${p.sign} (${DIGNITY_LABEL[dignity(p.planet, p.sign)!][0]}), which the tradition reads as a strong ally for this work.`,
    `उसी भाव में ${planetLabel(p.planet)} ${p.sign} (${DIGNITY_LABEL[dignity(p.planet, p.sign)!][1]}) में हैं, जिसे परंपरा इस काम का मज़बूत सहारा मानती है।`,
    `Usi bhav mein ${planetLabel(p.planet)} ${p.sign} (${DIGNITY_LABEL[dignity(p.planet, p.sign)!][2]}) mein hain, jise parampara is kaam ka mazboot sahara maanti hai.`,
  ][i]!);
  const occupants = tenth.occupants.filter((p) => p.planet !== lord.planet).map((p) => ({ p, theme: PLANET_THEMES[p.planet]?.[i] }))
    .filter(({ theme: value }) => value);
  const tenthLine = occupants.length ? [
    `${list(occupants.map(({ p }) => planetLabel(p.planet)), 0)} ${occupants.length > 1 ? "sit" : "sits"} in the 10th house itself, adding ${list(occupants.map(({ theme: value }) => value!), 0)} to how you approach work.`,
    `दशम भाव में स्वयं ${list(occupants.map(({ p }) => planetLabel(p.planet)), 1)} हैं, जो काम के तरीके में ${list(occupants.map(({ theme: value }) => value!), 1)} जोड़ते हैं।`,
    `Dasve bhav mein khud ${list(occupants.map(({ p }) => planetLabel(p.planet)), 2)} baithe hain, jo kaam ke tareeke mein ${list(occupants.map(({ theme: value }) => value!), 2)} jodte hain.`,
  ][i]! : "";
  return { chart, tenth, lord, name, lead, meaning, nuances, tenthLine };
}

function careerD10Line(snapshot: PrivateKundaliChart, i: number) {
  const d10 = snapshot.divisionalCharts.find(({ division }) => division === 10);
  const facts = d10 && houseFacts(d10, 10);
  if (!d10 || !facts?.lord) return "";
  const sun = d10.planets.find(({ planet }) => planet === "Sun");
  const sunPart = sun && facts.lord.planet !== "Sun" ? [
    `, and the Sun is in house ${sun.house} (${CAREER_HOUSE[sun.house - 1]![0]})`,
    `, और सूर्य भाव ${sun.house} (${CAREER_HOUSE[sun.house - 1]![1]}) में`,
    `, aur Sun bhav ${sun.house} (${CAREER_HOUSE[sun.house - 1]![2]}) mein`,
  ][i]! : "";
  return [
    `In the D10 (${d10.ascendantSign} lagna), the 10th lord ${planetLabel(facts.lord.planet)} is in house ${facts.lord.house} (${CAREER_HOUSE[facts.lord.house - 1]![0]})${sunPart}.`,
    `D10 (${d10.ascendantSign} लग्न) में दशम भाव के स्वामी ${planetLabel(facts.lord.planet)} भाव ${facts.lord.house} (${CAREER_HOUSE[facts.lord.house - 1]![1]}) में हैं${sunPart}।`,
    `D10 (${d10.ascendantSign} lagna) mein dasve bhav ke swami ${planetLabel(facts.lord.planet)} bhav ${facts.lord.house} (${CAREER_HOUSE[facts.lord.house - 1]![2]}) mein hain${sunPart}.`,
  ][i]!;
}

/** The current Vimshottari periods with their dates, and what each period lord means for career in this chart. */
function careerTimingLine(snapshot: PrivateKundaliChart, i: number, short: boolean) {
  const periods = snapshot.summaries?.periods;
  if (!periods?.antardashaEnds) return "";
  const chart = snapshot.chart;
  const tenthLord = houseFacts(chart, 10)?.lord?.planet;
  const d10 = snapshot.divisionalCharts.find(({ division }) => division === 10);
  const d10Lord = d10 && houseFacts(d10, 10)?.lord?.planet;
  const roleOf = (planet: string): Tri | undefined => planet === tenthLord
    ? ["your 10th-house lord", "आपके दशम भाव के स्वामी", "aapke dasve bhav ke swami"]
    : planet === d10Lord ? ["the D10's 10th lord", "D10 के दशम भाव के स्वामी", "D10 ke dasve bhav ke swami"]
    : chart.planets.some((p) => p.planet === planet && p.house === 10) ? ["placed in your 10th house", "आपके दशम भाव में बैठे", "aapke dasve bhav mein baithe"]
    : planet === "Sun" || planet === "Saturn" ? ["a traditional significator of work", "काम के पारंपरिक कारक", "kaam ke paramparik karak"]
    : undefined;
  const { mahadasha, antardasha, antardashaEnds, next } = periods;
  const now = [
    `Current period (Vimshottari, same calculation): ${planetLabel(mahadasha)} mahadasha, ${planetLabel(antardasha)} antardasha until ${day(antardashaEnds, 0)}`,
    `अभी की दशा (विंशोत्तरी, इसी गणना से): ${planetLabel(mahadasha)} महादशा में ${planetLabel(antardasha)} अंतर्दशा ${day(antardashaEnds, 1)} तक`,
    `Abhi ki dasha (Vimshottari, isi ganana se): ${planetLabel(mahadasha)} mahadasha mein ${planetLabel(antardasha)} antardasha ${day(antardashaEnds, 2)} tak`,
  ][i]! + (next ? [
    `, then ${planetLabel(next.mahadasha)}–${planetLabel(next.antardasha)} until ${day(next.ends, 0)}.`,
    `, फिर ${planetLabel(next.mahadasha)}–${planetLabel(next.antardasha)} ${day(next.ends, 1)} तक।`,
    `, phir ${planetLabel(next.mahadasha)}–${planetLabel(next.antardasha)} ${day(next.ends, 2)} tak.`,
  ][i]! : [".", "।", "."][i]!);
  const lords = [...new Set([mahadasha, antardasha, ...(next ? [next.antardasha] : [])])];
  const roles = lords.flatMap((planet) => { const value = roleOf(planet); return value ? [[planet, value[i]!] as const] : []; });
  const parts = roles.map(([planet, value]) => [`${planetLabel(planet)} is ${value}`, `${planetLabel(planet)} ${value} हैं`,
    `${planetLabel(planet)} ${value} hain`][i]!);
  const careerLord = (planet?: string) => planet === tenthLord || planet === d10Lord;
  const focus = careerLord(antardasha) ? ["the current antardasha", "वर्तमान अंतर्दशा", "abhi ki antardasha"][i]
    : next && careerLord(next.antardasha) ? [`the ${planetLabel(next.antardasha)} antardasha`, `${planetLabel(next.antardasha)} अंतर्दशा`, `${planetLabel(next.antardasha)} antardasha`][i]
    : undefined;
  const meaning = parts.length ? [
    ` ${parts.join("; ")}${focus ? `, so the tradition reads ${focus} as a time when career matters come to the front` : ""}.`,
    ` ${parts.join("; ")}${focus ? `, इसलिए परंपरा ${focus} को ऐसा समय मानती है जब करियर के विषय सामने आते हैं` : ""}।`,
    ` ${parts.join("; ")}${focus ? `, isliye parampara ${focus} ko aisa samay maanti hai jab career ke mudde saamne aate hain` : ""}.`,
  ][i]! : "";
  const limit = short ? "" : [
    " These are calculated periods, not a promise of any result.",
    " ये गणना की अवधियाँ हैं, किसी परिणाम का वादा नहीं।",
    " Yeh ganana ke samay hain, kisi nateeje ka vaada nahi.",
  ][i]!;
  return now + meaning + limit;
}

/** A birth-time caution when the ascendant sits within a degree of a sign boundary. */
function cuspLine(chart: Chart, i: number) {
  const degree = chart.ascendantDegree;
  if (degree === undefined || (degree >= 1 && degree < 29)) return "";
  const side = degree >= 29 ? ["the next sign", "अगली राशि", "agli rashi"][i] : ["the previous sign", "पिछली राशि", "pichhli rashi"][i];
  const shown = Math.floor(degree);
  return [
    `Your ascendant is at ${shown}° ${chart.ascendantSign}, within a degree of ${side}. If the recorded birth time is off by a few minutes, the ascendant and every house above would change, so it is worth checking the time on your birth record.`,
    `आपका लग्न ${chart.ascendantSign} के ${shown}° पर है, ${side} से एक अंश से भी कम दूर। जन्म समय में कुछ मिनट का फ़र्क हो तो लग्न और ऊपर के सारे भाव बदल जाएँगे, इसलिए जन्म प्रमाण-पत्र पर समय एक बार देख लीजिए।`,
    `Aapka lagna ${chart.ascendantSign} ke ${shown}° par hai, ${side} se ek degree se bhi kam door. Janm samay mein kuch minute ka fark ho to lagna aur upar ke saare bhav badal jayenge, isliye birth certificate par samay ek baar dekh lijiye.`,
  ][i]!;
}

/** "In short": the opening of a first career reading, before the chart sections. Vedic rooms only. */
export function careerSummary(snapshot: PrivateKundaliChart, i: number) {
  if (snapshot.provenance.method.startsWith("western-")) return undefined;
  const core = careerCore(snapshot, i);
  if (!core) return undefined;
  const body = [core.lead, core.meaning, ...core.nuances.slice(0, 2), careerTimingLine(snapshot, i, true)].filter(Boolean).join(" ");
  const cusp = cuspLine(core.chart, i);
  return `**${["In short", "संक्षेप में", "Saar mein"][i]}**\n${body}${cusp ? "\n\n" + cusp : ""}`;
}

/** The detailed career reading, as one consultant's explanation. Vedic rooms only. */
function careerConsultantReading(snapshot: PrivateKundaliChart, i: number) {
  const core = careerCore(snapshot, i);
  if (!core) return undefined;
  const role = KARAKA_ROLE.career[core.lord.planet]?.[i] ?? CAREER_HOUSE[core.lord.house - 1]![i];
  const step = [
    `One practical step this month: pick one piece of work that relies on ${role} and share the result with the people you work with in a short update, so the work is seen as yours.`,
    `इस महीने एक व्यावहारिक कदम: ऐसा एक काम चुनिए जिसमें ${role} लगता हो, और उसका नतीजा साथ काम करने वालों को एक छोटे अपडेट में बताइए, ताकि वह काम आपके नाम से दिखे।`,
    `Ek practical kadam, is mahine: ek aisa kaam chuniye jismein ${role} lagta ho, aur uska result saath kaam karne walon ko ek chhote update mein bataiye, taaki woh kaam aapke naam se dikhe.`,
  ][i]!;
  const question = [
    "What does your work involve right now? That tells me which part of this to go into next.",
    "अभी आपके काम में क्या-क्या शामिल है? उससे पता चलेगा कि आगे इसका कौन-सा हिस्सा खोलकर देखें।",
    "Abhi aapke kaam mein kya-kya shaamil hai? Usse pata chalega ki aage iska kaunsa hissa khol kar dekhein.",
  ][i]!;
  return [
    [core.lead, core.meaning].join(" "),
    core.nuances.join(" "),
    [core.tenthLine, careerD10Line(snapshot, i)].filter(Boolean).join(" "),
    careerTimingLine(snapshot, i, false),
    cuspLine(core.chart, i),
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
  blocks.push(["- Significators: ", "- कारक ग्रह: ", "- Karak grah: "][i]! + config.karakas
    .flatMap((name) => chart.planets.find(({ planet }) => planet === name) ?? []).map((p) => at(p, i)).join("; "));

  const together = all.map((facts) => lordSentence(facts, topicName, i)).filter(Boolean);
  for (const facts of all) {
    const named = facts.occupants.slice(0, 3).flatMap((p) => {
      const planetTheme = PLANET_THEMES[p.planet]?.[i];
      return planetTheme ? [`${planetLabel(p.planet)} (${planetTheme})`] : [];
    });
    if (named.length) together.push([
      `${named.length > 1 ? "The planets" : "The planet"} in house ${facts.house} itself ${named.length > 1 ? "add their" : "adds its"} own themes: ${list(named, 0)}.`,
      `भाव ${facts.house} में ${named.length > 1 ? "बैठे ग्रह अपने विषय जोड़ते हैं" : "बैठा ग्रह अपना विषय जोड़ता है"}: ${list(named, 1)}।`,
      `Bhav ${facts.house} mein ${named.length > 1 ? "baithe grah apne themes jodte hain" : "baitha grah apna theme jodta hai"}: ${list(named, 2)}.`,
    ][i]!);
  }
  together.push(...strengthSentences(chart, topic, all.flatMap(({ lord }) => lord ?? []), i));
  if (!western) for (const { planet } of aspectsOn(chart, all[0]!.house).slice(0, 2)) {
    const planetTheme = PLANET_THEMES[planet]?.[i];
    if (planetTheme) together.push([
      `${planetLabel(planet)}'s aspect on house ${all[0]!.house} brings ${planetTheme} into this area as well.`,
      `भाव ${all[0]!.house} पर ${planetLabel(planet)} की दृष्टि इस क्षेत्र में ${planetTheme} भी लाती है।`,
      `Bhav ${all[0]!.house} par ${planetLabel(planet)} ki drishti is area mein ${planetTheme} bhi laati hai.`,
    ][i]!);
  }

  const varga = !western && config.varga ? snapshot.divisionalCharts.find(({ division }) => division === config.varga) : undefined;
  const vargaFacts = varga && houseFacts(varga, config.houses[0]!);
  if (varga && vargaFacts) {
    const vargaName = config.varga === 10 ? names.d10 : names.d9;
    blocks.push("", `**${vargaName}**`, [
      `- ${["Lagna", "लग्न", "Lagna"][i]}: ${varga.ascendantSign}`,
      ...factLines(varga, vargaFacts, i, false).filter((line) => !/Parashari|पाराशरी/u.test(line)),
    ].join("\n"));
    const lord = vargaFacts.lord;
    const d1Lord = all[0]!.lord;
    if (lord && lord.house !== vargaFacts.house) together.push(d1Lord && theme(d1Lord.house, i) === theme(lord.house, i) ? [
      `In the D${config.varga} the same lord-to-house link repeats (house ${lord.house}), so the emphasis on ${theme(lord.house, i)} repeats.`,
      `D${config.varga} में भी स्वामी भाव ${lord.house} में हैं, इसलिए ${theme(lord.house, i)} पर ज़ोर दोहराया जाता है।`,
      `D${config.varga} mein bhi swami bhav ${lord.house} mein hain, isliye ${theme(lord.house, i)} par zor dohraya jata hai.`,
    ][i]! : [
      `In the D${config.varga}, the ${ordinal(vargaFacts.house, 0)} lord ${planetLabel(lord.planet)} in house ${lord.house} adds a second angle: ${theme(lord.house, i)}.`,
      `D${config.varga} में ${vargaFacts.house}वें भाव के स्वामी ${planetLabel(lord.planet)} भाव ${lord.house} में हैं, जो एक दूसरा पहलू जोड़ता है: ${theme(lord.house, i)}।`,
      `D${config.varga} mein ${vargaFacts.house}ve bhav ke swami ${planetLabel(lord.planet)} bhav ${lord.house} mein hain, jo ek doosra pehlu jodta hai: ${theme(lord.house, i)}.`,
    ][i]!);
  }
  const focus = all[0]!.lord ? theme(all[0]!.lord.house, i) : theme(all[0]!.house, i);
  const consultant = topic === "career" && !western ? careerConsultantReading(snapshot, i) : undefined;
  return blocks.join("\n") + "\n\n**" + ["Reading it together", "सब साथ में", "Sab saath mein"][i] + "**\n"
    + (consultant ?? together.join(" ") + "\n\n" + CAUTION[i] + " " + practicalStep(topic, focus, i));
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
  const title = [`**Changing jobs — read against your ${chartWord}**`, `**नौकरी बदलने का फ़ैसला — आपकी ${chartWord} के साथ**`,
    `**Naukri badalne ka faisla — aapki ${chartWord} ke saath**`][i]!;
  const link = [
    `Your reading links work with ${focus}: the 10th-house lord ${planetLabel(lord.planet)} is in house ${lord.house} (${withDignity(lord, i)}).`,
    `आपकी रीडिंग काम को ${focus} से जोड़ती है: दशम भाव के स्वामी ${planetLabel(lord.planet)} भाव ${lord.house} (${withDignity(lord, i)}) में हैं।`,
    `Aapki reading kaam ko ${focus} se jodti hai: dasve bhav ke swami ${planetLabel(lord.planet)} bhav ${lord.house} (${withDignity(lord, i)}) mein hain.`,
  ][i]! + (strong ? " " + [
    `${planetLabel(strong.planet)} is ${dignity(strong.planet, strong.sign) === "own" ? "in its own sign" : "exalted"}, so ${KARAKA_ROLE.career[strong.planet]![0]} is a strength to carry into any role.`,
    `${planetLabel(strong.planet)} ${DIGNITY_LABEL[dignity(strong.planet, strong.sign)!][1]} हैं, इसलिए ${KARAKA_ROLE.career[strong.planet]![1]} ऐसी ताक़त है जो किसी भी भूमिका में साथ रहेगी।`,
    `${planetLabel(strong.planet)} ${DIGNITY_LABEL[dignity(strong.planet, strong.sign)!][2]} hain, isliye ${KARAKA_ROLE.career[strong.planet]![2]} aisi taaqat hai jo kisi bhi role mein saath rahegi.`,
  ][i]! : "");
  const limit = [
    `A ${chartWord} cannot make this decision for you, and I won't predict how a switch turns out or when to make it. It does give you one more question for any new role: does it leave more room for ${focus}?`,
    `${chartWord} यह फ़ैसला आपके लिए नहीं ले ${western ? "सकता" : "सकती"}, और मैं नहीं बताऊँगा कि बदलाव का नतीजा क्या होगा या कब करना चाहिए। हाँ, किसी भी नई भूमिका के लिए एक सवाल और मिलता है: क्या उसमें ${focus} के लिए ज़्यादा जगह है?`,
    `${western ? "Chart" : "Kundali"} yeh faisla aapke liye nahi le ${western ? "sakta" : "sakti"}, aur main yeh nahi bataunga ki badlav ka nateeja kya hoga ya kab karna chahiye. Haan, kisi bhi naye role ke liye ek sawal aur milta hai: kya usmein ${focus} ke liye zyada jagah hai?`,
  ][i]!;
  const weigh = [
    "Before deciding, weigh three things:\n1. What isn't working now: the role, the people, the pay or the room to learn? A move fixes only some of these.\n2. Is the new offer clear in writing (role, pay, joining date), and do you have three to six months of expenses saved?\n3. Talk to someone who does that work now and ask what a normal week looks like.",
    "फ़ैसले से पहले तीन बातें तौलिए:\n1. अभी क्या ठीक नहीं चल रहा: भूमिका, लोग, वेतन या सीखने की गुंजाइश? नौकरी बदलने से इनमें से कुछ ही बदलते हैं।\n2. क्या नया ऑफ़र लिखित में साफ़ है (भूमिका, वेतन, जॉइनिंग), और क्या तीन से छह महीने के खर्च की बचत है?\n3. उस काम को अभी कर रहे किसी व्यक्ति से पूछिए कि एक आम हफ़्ता कैसा होता है।",
    "Faisle se pehle teen baatein toliye:\n1. Abhi kya theek nahi chal raha: role, log, salary ya seekhne ki gunjaish? Naukri badalne se inmein se kuch hi badalte hain.\n2. Kya naya offer likhit mein saaf hai (role, salary, joining), aur kya teen se chhe mahine ke kharche ki bachat hai?\n3. Us kaam ko abhi kar rahe kisi insaan se poochiye ki ek normal hafta kaisa hota hai.",
  ][i]!;
  return [title, link, limit, weigh].join("\n\n");
}
