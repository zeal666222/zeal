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
  if (!out.length) out.push([
    "None of these planets is exalted, in its own sign or debilitated, so no single one dominates the picture.",
    "इनमें से कोई ग्रह उच्च, स्वराशि या नीच नहीं है, इसलिए कोई एक ग्रह इस तस्वीर पर हावी नहीं है।",
    "Inmein se koi grah uchch, swarashi ya neech nahi hai, isliye koi ek grah is tasveer par haavi nahi hai.",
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
  return blocks.join("\n") + "\n\n**" + ["Reading it together", "सब साथ में", "Sab saath mein"][i] + "**\n"
    + together.join(" ") + "\n\n" + CAUTION[i] + " " + practicalStep(topic, focus, i);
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
