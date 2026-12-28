// Question-specific readings built only from verified placements: a planet-by-planet D1 ↔ D9 comparison and a
// career-field reading for D10/D1. Everything here is local; no chart value is sent to a provider. The dignity table
// is the classical Parashari one (exaltation, own sign, debilitation); field significators are the conventional
// Jyotish associations, labelled as tradition. Nothing here predicts an outcome.
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import { HOUSE_TOPICS, planetLabel } from "./private-interpretation";

type Chart = PrivateKundaliChart["chart"];
type Placement = Chart["planets"][number];
type Tri = readonly [string, string, string];

export const RULERS: Record<string, string> = {
  Aries: "Mars", Taurus: "Venus", Gemini: "Mercury", Cancer: "Moon", Leo: "Sun", Virgo: "Mercury",
  Libra: "Venus", Scorpio: "Mars", Sagittarius: "Jupiter", Capricorn: "Saturn", Aquarius: "Saturn", Pisces: "Jupiter",
};
const EXALTED: Record<string, string> = {
  Sun: "Aries", Moon: "Taurus", Mars: "Capricorn", Mercury: "Virgo", Jupiter: "Cancer", Venus: "Pisces", Saturn: "Libra",
};
const DEBILITATED: Record<string, string> = {
  Sun: "Libra", Moon: "Scorpio", Mars: "Cancer", Mercury: "Pisces", Jupiter: "Capricorn", Venus: "Virgo", Saturn: "Aries",
};
const CLASSICAL = ["Sun", "Moon", "Mars", "Mercury", "Jupiter", "Venus", "Saturn"] as const;

type Dignity = "exalted" | "own" | "debilitated" | undefined;
export function dignity(planet: string, sign: string): Dignity {
  return EXALTED[planet] === sign ? "exalted" : DEBILITATED[planet] === sign ? "debilitated"
    : RULERS[sign] === planet ? "own" : undefined;
}
export const DIGNITY_LABEL: Record<NonNullable<Dignity>, Tri> = {
  exalted: ["exalted (its strongest sign)", "उच्च (सबसे मज़बूत राशि)", "uchch (sabse mazboot rashi)"],
  own: ["own sign", "अपनी राशि", "apni rashi"],
  debilitated: ["debilitated (its weakest sign)", "नीच (सबसे कमज़ोर राशि)", "neech (sabse kamzor rashi)"],
};
const AND: Tri = [" and ", " और ", " aur "];
const list = (items: string[], i: number) => items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + AND[i] + items.at(-1);
const rank = (value: Dignity) => value === "exalted" ? 2 : value === "own" ? 1 : value === "debilitated" ? -1 : 0;
const signWithDignity = (planet: string, sign: string, i: number) => {
  const value = dignity(planet, sign);
  return value ? `${sign}, ${DIGNITY_LABEL[value][i]}` : sign;
};

/** D1 → D9, planet by planet: same sign (vargottama), dignity gained, dignity lost. */
export function compareD1D9(d1: Chart, d9: Chart, i: number) {
  const m1 = d1.planets.find(({ planet }) => planet === "Moon");
  const m9 = d9.planets.find(({ planet }) => planet === "Moon");
  if (!m1 || !m9) return "";
  const pairs = CLASSICAL.flatMap((name) => {
    const a = d1.planets.find(({ planet }) => planet === name);
    const b = d9.planets.find(({ planet }) => planet === name);
    return a && b ? [{ name, a, b, gain: rank(dignity(name, b.sign)) - rank(dignity(name, a.sign)) }] : [];
  });
  const same = pairs.filter(({ a, b }) => a.sign === b.sign);
  const gained = pairs.filter(({ a, b, gain }) => a.sign !== b.sign && gain > 0);
  const lost = pairs.filter(({ a, b, gain }) => a.sign !== b.sign && gain < 0);
  const move = ({ name, a, b }: (typeof pairs)[number]) =>
    `${planetLabel(name)} (${signWithDignity(name, a.sign, i)} → ${signWithDignity(name, b.sign, i)})`;
  const sameAsc = d1.ascendantSign === d9.ascendantSign;
  const L = [
    {
      head: "**D1 vs D9 — Your chart comparison**",
      intro: "D1 shows the promise of the birth chart. D9 (Navamsha) is traditionally read to see how that promise holds up and matures, especially in commitments. Here they are side by side:",
      asc: `- Ascendant: D1 Ascendant: ${d1.ascendantSign} → D9 Ascendant: ${d9.ascendantSign}${sameAsc ? " (the same sign in both)" : ""}`,
      moon: `- Moon: D1 Moon: ${m1.sign}, house ${m1.house} → D9 Moon: ${m9.sign}, house ${m9.house}`,
      same: "- Same sign in both (vargottama): ",
      gained: "- Stronger by dignity in D9: ",
      lost: "- Weaker by dignity in D9: ",
      none: "- No classical planet changes dignity between the two charts.",
      read: [
        same.length ? `Vargottama planets are traditionally read as consistent: what ${list(same.map(({ name }) => planetLabel(name)), i)} ${same.length > 1 ? "show" : "shows"} in D1 is reinforced in D9.` : "",
        gained.length ? `${list(gained.map(({ name }) => planetLabel(name)), i)} ${gained.length > 1 ? "are" : "is"} read as growing stronger with time and commitment.` : "",
        lost.length ? `${list(lost.map(({ name }) => planetLabel(name)), i)} ${lost.length > 1 ? "promise" : "promises"} more in D1 than D9 supports, so it helps to put deliberate effort into ${lost.length > 1 ? "those themes" : "that theme"}.` : "",
      ],
      practical: "In practice, use the comparison to choose where to invest effort, not as a verdict about what will happen.",
      close: "These are complementary traditional readings, not contradictory predictions.",
    },
    {
      head: "**D1 और D9 — आपकी कुंडली की तुलना**",
      intro: "D1 आपकी जन्म कुंडली है, जो दिखाती है कि आपके अंदर क्या है। D9 (नवांश) से देखा जाता है कि वह समय और निभाने के साथ कितना टिकता और पकता है। दोनों को साथ देखिए:",
      asc: `- लग्न: D1 लग्न: ${d1.ascendantSign} → D9 लग्न: ${d9.ascendantSign}${sameAsc ? " (दोनों में समान राशि)" : ""}`,
      moon: `- चंद्रमा: D1 चंद्रमा: ${m1.sign}, घर ${m1.house} → D9 चंद्रमा: ${m9.sign}, घर ${m9.house}`,
      same: "- दोनों में समान राशि (वर्गोत्तम): ",
      gained: "- D9 में मज़बूती बढ़ी: ",
      lost: "- D9 में मज़बूती घटी: ",
      none: "- किसी भी मुख्य ग्रह की मज़बूती दोनों कुंडलियों में नहीं बदलती।",
      read: [
        same.length ? `जो ग्रह दोनों चार्ट में एक ही राशि में हों (वर्गोत्तम), उन्हें स्थिर माना जाता है: ${list(same.map(({ name }) => planetLabel(name)), i)} की D1 वाली बात D9 में और पक्की होती है।` : "",
        gained.length ? `${list(gained.map(({ name }) => planetLabel(name)), i)} को समय और निभाने के साथ मज़बूत होते देखा जाता है।` : "",
        lost.length ? `${list(lost.map(({ name }) => planetLabel(name)), i)} D1 में जितना वादा दिखाते हैं, D9 उतना साथ नहीं देता; इसलिए उन बातों पर सोच-समझकर मेहनत करना अच्छा रहता है।` : "",
      ],
      practical: "असल में इस तुलना से तय कीजिए कि मेहनत कहाँ लगानी है; इसे नतीजे का फ़ैसला मत मानिए।",
      close: "दोनों कुंडलियाँ एक-दूसरे को पूरा करती हैं; ये पक्की भविष्यवाणी नहीं हैं।",
    },
    {
      head: "**D1 vs D9 — Aapki Kundali ka comparison**",
      intro: "D1 birth chart ka promise dikhati hai. D9 (Navamsha) se traditionally dekha jata hai ki woh promise time aur commitment ke saath kitna tikta aur mature hota hai. Dono ko saath dekhiye:",
      asc: `- Lagna: D1 Lagna: ${d1.ascendantSign} → D9 Lagna: ${d9.ascendantSign}${sameAsc ? " (dono mein same sign)" : ""}`,
      moon: `- Moon: D1 Moon: ${m1.sign}, house ${m1.house} → D9 Moon: ${m9.sign}, house ${m9.house}`,
      same: "- Dono mein same sign (vargottama — isse ye planet aur pakke maane jaate hain): ",
      gained: "- D9 mein mazbooti badhi: ",
      lost: "- D9 mein mazbooti ghati: ",
      none: "- Kisi bhi main planet ki mazbooti dono charts mein nahi badalti.",
      read: [
        same.length ? `Jo planets dono charts mein same sign mein hon (vargottama), unhe pakka mana jata hai: ${list(same.map(({ name }) => planetLabel(name)), i)} ka D1 wala signal D9 mein aur mazboot hota hai.` : "",
        gained.length ? `${list(gained.map(({ name }) => planetLabel(name)), i)} ko time aur commitment ke saath strong hote dekha jata hai.` : "",
        lost.length ? `${list(lost.map(({ name }) => planetLabel(name)), i)} D1 mein jitna promise dikhate hain, D9 utna support nahi karti, isliye un baaton par soch-samajhkar mehnat karna achha rehta hai.` : "",
      ],
      practical: "Practically, is comparison se decide kijiye ki effort kahan lagana hai; ise outcome ka verdict mat maniye.",
      close: "Dono charts ek doosre ko complement karte hain. Yeh fixed predictions nahi hain.",
    },
  ][i]!;
  const rows = [L.asc, L.moon,
    ...(same.length ? [L.same + same.map(({ name, a }) => `${planetLabel(name)} (${signWithDignity(name, a.sign, i)})`).join(", ")] : []),
    ...(gained.length ? [L.gained + gained.map(move).join(", ")] : []),
    ...(lost.length ? [L.lost + lost.map(move).join(", ")] : []),
    ...(!gained.length && !lost.length ? [L.none] : [])];
  const reading = L.read.filter(Boolean).join(" ");
  return [L.head, L.intro, rows.join("\n"), [reading, L.practical].filter(Boolean).join(" "), L.close].join("\n\n");
}

export type CareerField = "technology" | "engineering" | "medicine" | "law" | "teaching" | "finance" | "business"
  | "creative" | "media" | "public-service";

// Ordered: the first matching field wins ("software engineering" is technology, not engineering).
const FIELDS: readonly [CareerField, RegExp][] = [
  ["technology", /\b(?:software|programming|programmer|coding|coder|developer|computer science|data science|data analy(?:st|tics)|machine learning|cyber ?security|tech(?:nology)? (?:job|field|industry|career)|IT (?:job|field|sector|industry|career))\b|सॉफ़्टवेयर|सॉफ्टवेयर|प्रोग्रामिंग/u],
  ["engineering", /\b(?:mechanical|civil|electrical|electronics|chemical|automobile|aerospace)? ?engineer(?:ing)?\b|इंजीनियर/iu],
  ["medicine", /\b(?:medicine|medical|doctor|mbbs|nursing|nurse|healthcare|pharmacy|surgeon|dentist)\b|डॉक्टर|चिकित्सा/iu],
  ["law", /\b(?:law|lawyer|legal|advocate|judiciary|llb)\b|वकील|कानून/iu],
  ["teaching", /\b(?:teaching|teacher|professor|lecturer|academia|academic|education)\b|शिक्षक|अध्यापन|पढ़ाना/iu],
  ["finance", /\b(?:finance|banking|banker|accounting|accountant|chartered accountancy|investment banking)\b|बैंकिंग|वित्त/iu],
  ["business", /\b(?:business|startup|entrepreneur(?:ship)?|vyapar)\b|व्यापार|व्यवसाय/iu],
  ["creative", /\b(?:design(?:er)?|artist|music(?:ian)?|actor|film(?:making)?|fashion|photography|animation)\b|कला|संगीत/iu],
  ["media", /\b(?:writing|writer|journalis[mt]|content creat(?:ion|or)|marketing|media|advertising)\b|लेखन|पत्रकार/iu],
  ["public-service", /\b(?:government job|civil services?|ias|upsc|administration|politics|sarkari naukri|public sector|army|police)\b|सरकारी|प्रशासन/iu],
];
/** The specific field a career question names, if any; checked case-sensitively first so "software" beats "engineer". */
export function careerField(text: string): CareerField | undefined {
  return FIELDS.find(([, pattern]) => pattern.test(text) || pattern.test(text.toLowerCase()))?.[0];
}

const FIELD_NAME: Record<CareerField, Tri> = {
  technology: ["software and technology", "सॉफ़्टवेयर और तकनीक", "software aur technology"],
  engineering: ["engineering", "इंजीनियरिंग", "engineering"],
  medicine: ["medicine and healthcare", "चिकित्सा और स्वास्थ्य सेवा", "medicine aur healthcare"],
  law: ["law", "कानून", "law"],
  teaching: ["teaching and education", "शिक्षण", "teaching aur education"],
  finance: ["finance and banking", "वित्त और बैंकिंग", "finance aur banking"],
  business: ["business", "व्यापार", "business"],
  creative: ["creative and design work", "रचनात्मक और डिज़ाइन का काम", "creative aur design work"],
  media: ["writing, media and marketing", "लेखन, मीडिया और मार्केटिंग", "writing, media aur marketing"],
  "public-service": ["government and public service", "सरकारी और सार्वजनिक सेवा", "government aur public service"],
};
// Conventional Jyotish significators for each field.
const SIGNIFICATORS: Record<CareerField, readonly string[]> = {
  technology: ["Mercury", "Saturn", "Rahu"],
  engineering: ["Mars", "Saturn", "Mercury"],
  medicine: ["Sun", "Mars", "Jupiter"],
  law: ["Jupiter", "Saturn", "Mercury"],
  teaching: ["Jupiter", "Mercury"],
  finance: ["Jupiter", "Mercury", "Venus"],
  business: ["Mercury", "Mars"],
  creative: ["Venus", "Moon"],
  media: ["Mercury", "Moon"],
  "public-service": ["Sun", "Saturn"],
};
const ROLE: Record<CareerField, Readonly<Record<string, Tri>>> = {
  technology: { Mercury: ["logic and language", "तर्क और भाषा", "logic aur language"], Saturn: ["systems and sustained technical work", "सिस्टम और लंबा तकनीकी काम", "systems aur lamba technical kaam"], Rahu: ["new and unconventional technology", "नई और अलग तरह की तकनीक", "nayi aur alag tarah ki technology"] },
  engineering: { Mars: ["machinery and building", "मशीन और निर्माण", "machinery aur nirmaan"], Saturn: ["structure and endurance", "ढाँचा और धैर्य", "structure aur dhairya"], Mercury: ["calculation and design", "गणना और डिज़ाइन", "calculation aur design"] },
  medicine: { Sun: ["vitality", "जीवन शक्ति", "vitality"], Mars: ["surgery and decisive action", "शल्य और तेज़ निर्णय", "surgery aur tez decisions"], Jupiter: ["healing and ethics", "उपचार और नैतिकता", "healing aur ethics"] },
  law: { Jupiter: ["dharma and law", "धर्म और विधि", "dharma aur law"], Saturn: ["justice and procedure", "न्याय और प्रक्रिया", "nyay aur process"], Mercury: ["argument and drafting", "तर्क और लेखन", "argument aur drafting"] },
  teaching: { Jupiter: ["teaching and guidance", "शिक्षा और मार्गदर्शन", "teaching aur guidance"], Mercury: ["explanation and learning", "समझाना और सीखना", "samjhana aur seekhna"] },
  finance: { Jupiter: ["wealth and trust", "धन और भरोसा", "wealth aur bharosa"], Mercury: ["accounts and analysis", "हिसाब और विश्लेषण", "accounts aur analysis"], Venus: ["resources and value", "संसाधन और मूल्य", "resources aur value"] },
  business: { Mercury: ["trade and negotiation", "व्यापार और बातचीत", "trade aur negotiation"], Mars: ["initiative and risk", "पहल और जोखिम", "pahal aur risk"] },
  creative: { Venus: ["art and aesthetics", "कला और सौंदर्य", "art aur aesthetics"], Moon: ["imagination and feeling", "कल्पना और भावना", "kalpana aur bhavna"] },
  media: { Mercury: ["writing and communication", "लेखन और संवाद", "writing aur communication"], Moon: ["reaching the public", "जनता से जुड़ाव", "public se judaav"] },
  "public-service": { Sun: ["authority and government", "अधिकार और शासन", "authority aur government"], Saturn: ["service and administration", "सेवा और प्रशासन", "seva aur administration"] },
};
const PRACTICAL: Record<CareerField, Tri> = {
  technology: ["Build one small project in the area you are curious about (for example backend, data or front-end), share it for code review, and notice which part of the work you want to keep doing.", "जिस क्षेत्र में रुचि है (जैसे बैकएंड, डेटा या फ्रंट-एंड) उसमें एक छोटा प्रोजेक्ट बनाइए, कोड रिव्यू करवाइए और देखिए कौन सा हिस्सा आप आगे भी करना चाहेंगे।", "Jis area mein interest hai (jaise backend, data ya front-end) usmein ek chhota project banaiye, code review karwaiye aur dekhiye kaunsa hissa aap aage bhi karna chahenge."],
  engineering: ["Spend time on a hands-on project or internship in the branch you are considering and compare it with what the coursework felt like.", "जिस शाखा पर विचार कर रहे हैं उसमें किसी व्यावहारिक प्रोजेक्ट या इंटर्नशिप में समय दीजिए और पढ़ाई के अनुभव से तुलना कीजिए।", "Jis branch par soch rahe hain usmein hands-on project ya internship kijiye aur coursework ke experience se compare kijiye."],
  medicine: ["Talk to people working in the specialty you are drawn to and, where possible, observe the day-to-day work before committing to the long training path.", "जिस विशेषज्ञता में रुचि है उसमें काम करने वालों से बात कीजिए और लंबी पढ़ाई से पहले रोज़ का काम देखिए।", "Jis specialty mein interest hai usmein kaam karne walon se baat kijiye aur lambi training se pehle roz ka kaam dekhiye."],
  law: ["Read a few real judgments or sit in on a court session and notice whether research, argument or advising holds your attention most.", "कुछ असली फ़ैसले पढ़िए या अदालत की कार्यवाही देखिए और देखिए कि शोध, बहस या सलाह में से क्या आपको सबसे ज़्यादा पसंद आता है।", "Kuch real judgments padhiye ya court session dekhiye aur notice kijiye ki research, argument ya advising mein se kya sabse zyada pasand aata hai."],
  teaching: ["Try teaching one topic to a small group or mentor someone for a month, and ask for honest feedback.", "एक विषय किसी छोटे समूह को पढ़ाइए या एक महीने किसी को मार्गदर्शन दीजिए और ईमानदार प्रतिक्रिया लीजिए।", "Ek topic kisi chhote group ko padhaiye ya ek mahine kisi ko mentor kijiye, aur honest feedback lijiye."],
  finance: ["Work through a real set of accounts or a small investment analysis and see whether the detail energises or drains you.", "किसी असली हिसाब या छोटे निवेश विश्लेषण पर काम कीजिए और देखिए कि बारीकियाँ आपको ऊर्जा देती हैं या थकाती हैं।", "Kisi real accounts ya chhote investment analysis par kaam kijiye aur dekhiye ki details aapko energy deti hain ya thakati hain."],
  business: ["Test one small offer with real customers before committing savings, and keep a clear limit on what you are willing to risk.", "बचत लगाने से पहले असली ग्राहकों के साथ एक छोटा प्रस्ताव परखिए और जोखिम की सीमा तय रखिए।", "Savings lagane se pehle real customers ke saath ek chhota offer test kijiye aur risk ki limit tay rakhiye."],
  creative: ["Build a small portfolio around one style you enjoy and share it with people in the field for feedback.", "जिस शैली में मज़ा आता है उसका एक छोटा पोर्टफ़ोलियो बनाइए और इस क्षेत्र के लोगों से प्रतिक्रिया लीजिए।", "Jis style mein maza aata hai uska ek chhota portfolio banaiye aur field ke logon se feedback lijiye."],
  media: ["Publish a few pieces on a topic you know well and track which kind of work you finish most easily.", "जिस विषय को आप अच्छी तरह जानते हैं उस पर कुछ लेख प्रकाशित कीजिए और देखिए कौन सा काम आसानी से पूरा होता है।", "Jis topic ko aap achchhe se jaante hain us par kuch pieces publish kijiye aur dekhiye kaunsa kaam aasani se poora hota hai."],
  "public-service": ["Look at the exam pattern and the day-to-day work of the role, and talk to someone already serving before committing to long preparation.", "परीक्षा का पैटर्न और उस पद का रोज़ का काम देखिए, और लंबी तैयारी से पहले इस सेवा में काम कर रहे किसी व्यक्ति से बात कीजिए।", "Exam pattern aur role ka roz ka kaam dekhiye, aur lambi preparation se pehle is service mein kaam kar rahe kisi se baat kijiye."],
};
const HOUSE_ROLE: readonly [number[], Tri][] = [
  [[10], ["the career house itself, the most direct link to work", "ख़ुद करियर का घर, काम से सबसे सीधा जुड़ाव", "khud career ka house, kaam se sabse seedha link"]],
  [[1, 4, 7], ["a strong, prominent house (kendra)", "मज़बूत, सामने वाला घर (केंद्र)", "mazboot, saamne wala house (kendra)"]],
  [[5, 9], ["a supportive house (trikona)", "साथ देने वाला घर (त्रिकोण)", "saath dene wala house (trikona)"]],
  [[3, 6, 11], ["a house that gets better with effort and experience (upachaya)", "मेहनत और अनुभव से बेहतर होने वाला घर (उपचय)", "mehnat aur experience se behtar hone wala house (upachaya)"]],
  [[2], ["the house of money and speech", "पैसे और बोलचाल का घर", "paise aur bol-chaal ka house"]],
  [[8, 12], ["a hidden house, linked to research, behind-the-scenes or overseas work", "छिपा हुआ घर, जो रिसर्च, पर्दे के पीछे या विदेश के काम से जुड़ा है", "chhupa hua house, jo research, parde ke peeche ya videsh ke kaam se juda hai"]],
];
export const houseRole = (house: number, i: number) => HOUSE_ROLE.find(([houses]) => houses.includes(house))?.[1][i] ?? "";
const supportive = (p: Placement) => [10, 1, 4, 7, 5, 9, 3, 6, 11].includes(p.house) && dignity(p.planet, p.sign) !== "debilitated";

/** How the chart's own placements line up with a named field, separating tradition from practical advice. */
export function careerFieldReading(chart: Chart, field: CareerField, chartName: string, i: number) {
  const found = SIGNIFICATORS[field].flatMap((name) => {
    const placement = chart.planets.find(({ planet }) => planet === name);
    return placement ? [placement] : [];
  });
  if (!found.length) return "";
  const fieldName = FIELD_NAME[field][i]!;
  const house = ["house", "घर", "house"][i]!;
  const rows = found.map((p) => `- ${planetLabel(p.planet)} (${ROLE[field][p.planet]?.[i] ?? ""}): ${house} ${p.house}, ${signWithDignity(p.planet, p.sign, i)} — ${houseRole(p.house, i)}`);
  const strong = found.filter(supportive).map(({ planet }) => planetLabel(planet));
  const weak = found.filter((p) => !supportive(p)).map(({ planet }) => planetLabel(planet));
  const tradition = [
    `Traditional view: ${strong.length ? `${list(strong, i)} ${strong.length > 1 ? "sit" : "sits"} in houses the tradition reads as supportive for ${fieldName}` : `none of these significators sits in a house the tradition reads as directly supportive for ${fieldName}`}${weak.length && strong.length ? `, while ${list(weak, i)} ${weak.length > 1 ? "are" : "is"} placed more quietly` : ""}. This describes emphasis in the chart; it is not a verdict on success.`,
    `ज्योतिष के हिसाब से: ${strong.length ? `${list(strong, i)} ऐसे घरों में हैं जो ${fieldName} के लिए साथ देने वाले माने जाते हैं` : `इनमें से कोई भी ग्रह ${fieldName} के लिए सीधे साथ देने वाले घर में नहीं है`}${weak.length && strong.length ? `, जबकि ${list(weak, i)} की स्थिति शांत है` : ""}। यह चार्ट का झुकाव है, सफलता का फ़ैसला नहीं।`,
    `Jyotish ke hisaab se: ${strong.length ? `${list(strong, i)} aise houses mein hain jo ${fieldName} ke liye saath dene wale maane jaate hain` : `inmein se koi bhi grah ${fieldName} ke liye seedha saath dene wale house mein nahi hai`}${weak.length && strong.length ? `, jabki ${list(weak, i)} ki placement shaant hai` : ""}. Yeh chart ka jhukav hai, success ka faisla nahi.`,
  ][i]!;
  const practical = ["Practical view: ", "असल ज़िंदगी में: ", "Practical taur par: "][i]! + PRACTICAL[field][i]!;
  const head = [
    `**${fieldName[0]!.toUpperCase() + fieldName.slice(1)} — ${chartName}**\nThe planets traditionally associated with ${fieldName}, as placed in this chart:`,
    `**${fieldName} — ${chartName}**\n${fieldName} से जुड़े ग्रह, आपकी कुंडली में:`,
    `**${fieldName[0]!.toUpperCase() + fieldName.slice(1)} — ${chartName}**\n${fieldName} se traditionally jude planets, is chart mein:`,
  ][i]!;
  return [head, rows.join("\n"), tradition, practical].join("\n\n");
}

/** Where the D10 10th-house ruler sits and who occupies the 10th, for a general career question. */
export function tenthHouseContext(chart: Chart, lord: string, i: number) {
  const placed = chart.planets.find(({ planet }) => planet === lord);
  if (!placed) return "";
  const state = dignity(lord, placed.sign);
  return [
    `Traditional view: the 10th-house ruler ${planetLabel(lord)} sits in house ${placed.house} (${houseRole(placed.house, i)}), so work is read through that house's themes${state ? `; ${planetLabel(lord)} is ${DIGNITY_LABEL[state][0]} there` : ""}.`,
    `ज्योतिष के हिसाब से: 10वें घर का मालिक ${planetLabel(lord)} घर ${placed.house} में है — ${houseRole(placed.house, i)}; इसलिए आपका काम उस घर की बातों से जुड़ता है${state ? `। वहाँ ${planetLabel(lord)} ${DIGNITY_LABEL[state][1]} में है` : ""}।`,
    `Jyotish ke hisaab se: 10th house ka malik ${planetLabel(lord)} house ${placed.house} mein hai — ${houseRole(placed.house, i)}, isliye aapka kaam us house ki baaton se judta hai${state ? `; wahan ${planetLabel(lord)} ${DIGNITY_LABEL[state][2]} mein hai` : ""}.`,
  ][i]!;
}

const FIELD_QUESTION: Tri = ["What kind of work in this field are you thinking about?", "इस क्षेत्र में आप किस तरह का काम सोच रहे हैं?",
  "Is field mein aap kis tarah ka kaam soch rahe hain?"];
/** "Is business good for me?" (owner review, 28 Dec 2026): the field reading as one short, plain answer from the main
 *  chart. The planets tradition links to the field, where each sits in everyday words (no house classes or chart
 *  headings), no verdict, the practical step and one question. The detailed field view stays for chart requests. */
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export function careerFieldConsultation(chart: Chart, field: CareerField, i: number, western: boolean, plain = false) {
  const found = SIGNIFICATORS[field].flatMap((name) => chart.planets.find(({ planet }) => planet === name) ?? []);
  if (!found.length) return "";
  const fieldName = FIELD_NAME[field][i]!;
  const chartWord = western ? ["your chart", "आपका चार्ट", "aapka chart"][i]! : ["your chart", "आपकी कुंडली", "aapki kundali"][i]!;
  // "… ko dekhkar" takes the oblique form: "aapke chart ko", not "aapka chart ko".
  const chartSeen = western ? ["your chart", "आपके चार्ट", "aapke chart"][i]! : chartWord;
  const placed = (p: Placement) => [
    `${planetLabel(p.planet)} (${ROLE[field][p.planet]?.[0] ?? ""}) sits in the area of ${HOUSE_TOPICS[p.house - 1]?.[0] ?? `house ${p.house}`}`,
    `${planetLabel(p.planet)} (${ROLE[field][p.planet]?.[1] ?? ""}) ${HOUSE_TOPICS[p.house - 1]?.[1] ?? `घर ${p.house}`} वाले हिस्से में है`,
    `${planetLabel(p.planet)} (${ROLE[field][p.planet]?.[2] ?? ""}) ${HOUSE_TOPICS[p.house - 1]?.[2] ?? `house ${p.house}`} wale hisse mein hai`,
  ][i]!;
  // Normal consultation names what each factor stands for and the part of life it is tied to, not the planet or house.
  const plainPlaced = (p: Placement) => [
    `${ROLE[field][p.planet]?.[0] ?? ""} is tied to ${HOUSE_TOPICS[p.house - 1]?.[0] ?? ""}`,
    `${ROLE[field][p.planet]?.[1] ?? ""} ${HOUSE_TOPICS[p.house - 1]?.[1] ?? ""} से जुड़ा है`,
    `${ROLE[field][p.planet]?.[2] ?? ""} ${HOUSE_TOPICS[p.house - 1]?.[2] ?? ""} se juda hai`,
  ][i]!;
  // Factors tied to the same part of life are named together, so a house is not said twice.
  const plainGroups = (items: Placement[]) => {
    const byHouse = new Map<number, Placement[]>();
    for (const p of items) byHouse.set(p.house, [...byHouse.get(p.house) ?? [], p]);
    return [...byHouse.values()].map((group) => group.length === 1 ? plainPlaced(group[0]!) : [
      `${group.map((p) => ROLE[field][p.planet]?.[0] ?? "").join(", and ")}, are both tied to ${HOUSE_TOPICS[group[0]!.house - 1]?.[0] ?? ""}`,
      `${group.map((p) => ROLE[field][p.planet]?.[1] ?? "").join(", और ")}, दोनों ${HOUSE_TOPICS[group[0]!.house - 1]?.[1] ?? ""} से जुड़े हैं`,
      `${group.map((p) => ROLE[field][p.planet]?.[2] ?? "").join(", aur ")}, dono ${HOUSE_TOPICS[group[0]!.house - 1]?.[2] ?? ""} se jude hain`,
    ][i]!);
  };
  if (plain) {
    const strongPlain = found.filter(supportive);
    const weakPlain = found.filter((p) => !supportive(p));
    const joinPlain = (items: string[]) => items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + [" and ", " और ", " aur "][i] + items.at(-1);
    const head = strongPlain.length ? [
      `Looking at ${chartSeen}, ${fieldName} gets some support: ${joinPlain(plainGroups(strongPlain))}, which tradition reads as helpful for it.`,
      `${chartSeen} को देखकर लगता है कि ${fieldName} को कुछ साथ मिलता है: ${joinPlain(plainGroups(strongPlain))}, जिसे परंपरा इसके लिए मददगार मानती है।`,
      `${chartSeen.charAt(0).toUpperCase() + chartSeen.slice(1)} ko dekhkar lagta hai ki ${fieldName} ko kuch saath milta hai: ${joinPlain(plainGroups(strongPlain))}, jise parampara iske liye madadgaar maanti hai.`,
    ][i]! : [
      `Looking at ${chartSeen}, ${fieldName} isn't strongly emphasised; it can still work, with more conscious effort.`,
      `${chartSeen} को देखकर लगता है कि ${fieldName} पर ख़ास ज़ोर नहीं है; फिर भी सोच-समझकर मेहनत से यह रास्ता चल सकता है।`,
      `${chartSeen.charAt(0).toUpperCase() + chartSeen.slice(1)} ko dekhkar lagta hai ki ${fieldName} par khaas zor nahi hai; phir bhi soch-samajhkar mehnat se yeh raasta chal sakta hai.`,
    ][i]!;
    const soft = strongPlain.length && weakPlain.length ? " " + [
      `The ${joinPlain(weakPlain.map((p) => ROLE[field][p.planet]?.[0] ?? ""))} side is quieter, so it may need more conscious effort.`,
      `${joinPlain(weakPlain.map((p) => ROLE[field][p.planet]?.[1] ?? ""))} वाला पहलू शांत है, इसलिए उस पर ज़्यादा ध्यान देना पड़ सकता है।`,
      `${capital(joinPlain(weakPlain.map((p) => ROLE[field][p.planet]?.[2] ?? "")))} wala pehlu shaant hai, isliye us par zyada dhyan dena pad sakta hai.`,
    ][i]! : "";
    const limitPlain = ["Take this as a leaning, not a verdict on success; your skills and circumstances matter more.",
      "इसे झुकाव मानिए, सफलता का फ़ैसला नहीं; आपका हुनर और हालात ज़्यादा मायने रखते हैं।",
      "Ise jhukaav maaniye, success ka faisla nahi; aapka hunar aur haalaat zyada maayne rakhte hain."][i]!;
    const stepPlain = ["One practical step: ", "एक व्यावहारिक कदम: ", "Ek practical kadam: "][i]! + PRACTICAL[field][i]!;
    return [head + soft + " " + limitPlain, stepPlain, FIELD_QUESTION[i]!].join("\n\n");
  }
  const strong = found.filter(supportive);
  const weak = found.filter((p) => !supportive(p));
  const join = (items: string[]) => items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + [" and ", " और ", " aur "][i] + items.at(-1);
  const lead = strong.length ? [
    `Put simply, ${chartWord} gives ${fieldName} some support: ${join(strong.map(placed))}, ${strong.length > 1 ? "places" : "a place"} tradition reads as helpful for it.`,
    `सीधी बात: ${chartWord} ${fieldName} को कुछ साथ ${western ? "देता" : "देती"} है: ${join(strong.map(placed))}, और परंपरा ${strong.length > 1 ? "इन जगहों" : "इस जगह"} को इसके लिए मददगार मानती है।`,
    `Seedhi baat: ${chartWord} ${fieldName} ko kuch saath ${western ? "deta" : "deti"} hai: ${join(strong.map(placed))}, aur parampara ${strong.length > 1 ? "in jagahon" : "is jagah"} ko iske liye madadgaar maanti hai.`,
  ][i]! : [
    `Put simply, ${chartWord} doesn't put much emphasis on ${fieldName}: ${join(found.map(placed))}, quieter places for it in traditional reading.`,
    `सीधी बात: ${chartWord} में ${fieldName} पर ख़ास ज़ोर नहीं है: ${join(found.map(placed))}, जो परंपरा में इसके लिए शांत जगहें मानी जाती हैं।`,
    `Seedhi baat: ${chartWord} mein ${fieldName} par khaas zor nahi hai: ${join(found.map(placed))}, jo parampara mein iske liye shaant jagahein maani jaati hain.`,
  ][i]!;
  const quieter = strong.length && weak.length ? " " + [
    `${join(weak.map((p) => `${planetLabel(p.planet)} (${ROLE[field][p.planet]?.[0] ?? ""})`))} ${weak.length > 1 ? "are" : "is"} placed more quietly, so that side may need more conscious effort.`,
    `${join(weak.map((p) => `${planetLabel(p.planet)} (${ROLE[field][p.planet]?.[1] ?? ""})`))} की जगह शांत है, इसलिए उस पहलू पर ज़्यादा ध्यान से मेहनत करनी पड़ सकती है।`,
    `${join(weak.map((p) => `${planetLabel(p.planet)} (${ROLE[field][p.planet]?.[2] ?? ""})`))} ki jagah shaant hai, isliye us pehlu par zyada dhyan se mehnat karni pad sakti hai.`,
  ][i]! : "";
  const limit = ["This shows a leaning in the chart, not a verdict on success; your skills and circumstances matter more.",
    "यह कुंडली का झुकाव है, सफलता का फ़ैसला नहीं; आपका हुनर और हालात ज़्यादा मायने रखते हैं।",
    "Yeh kundali ka jhukaav hai, success ka faisla nahi; aapka hunar aur haalaat zyada maayne rakhte hain."][i]!;
  const step = ["One practical step: ", "एक व्यावहारिक कदम: ", "Ek practical kadam: "][i]! + PRACTICAL[field][i]!;
  return [lead + quieter, limit, step, FIELD_QUESTION[i]!].join("\n\n");
}
