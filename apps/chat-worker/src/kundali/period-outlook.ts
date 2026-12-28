// A future outlook read from the verified Vimshottari periods: the period you are in and the next one, with the
// engine's own dates, and what each period's ruler governs in this chart. It is said as a possibility to watch for,
// never as an event or a date of gain. Live, "aane wale do saal kaise rahenge?" went to the model, which cannot see
// the chart, so it answered in general terms. A Western chart has no periods: the outlook says so and gives no dates.
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import { planetLabel } from "./private-interpretation";
import { type Tri, day, houseFacts, list, plainSpan } from "./topic-depth";

type Chart = PrivateKundaliChart["chart"];
export type OutlookFocus = "general" | "money" | "relationships";

/** What a period ruler brings forward, by the house it rules (or, for Rahu and Ketu, occupies). */
const AREA: Tri[] = [
  ["health", "सेहत", "sehat"], ["savings", "बचत", "bachat"], ["skills", "हुनर", "hunar"], ["home", "घर", "ghar"],
  ["learning and advice", "पढ़ाई-सलाह", "padhai-salah"], ["daily work", "रोज़ के काम", "roz ke kaam"],
  ["partnerships", "रिश्ते", "rishte"], ["sudden change", "अचानक बदलाव", "achanak badlav"], ["mentors", "गुरु-किस्मत", "guru-kismat"],
  ["career", "करियर", "career"], ["income", "कमाई", "kamai"], ["spending", "ख़र्च", "kharch"],
]
/** In a relationship outlook some houses are named by what they mean for relationships. */
const LOVE_AREA: Partial<Record<number, Tri>> = {
  2: ["family", "परिवार", "family"], 5: ["romance", "प्रेम", "prem"], 7: ["partnership", "साझेदारी", "partnership"],
  8: ["deep trust", "गहरे भरोसे", "gehre bharose"], 12: ["private life", "निजी ज़िंदगी", "private zindagi"],
};
/** Which houses matter first for each focus, so the outlook names the areas the question is about. */
const ORDER: Record<OutlookFocus, number[]> = {
  general: [10, 7, 1, 4, 5, 9, 11, 2, 6, 3, 8, 12],
  money: [11, 2, 10, 9, 5, 6, 12, 8, 1, 3, 4, 7],
  relationships: [7, 5, 2, 4, 1, 12, 11, 8, 9, 10, 3, 6],
};
/** What such a period may bring, by the first area it brings forward: a whole clause, always a possibility. */
const clause = (en: string, hi: string, hl: string): Tri => [en, hi, hl];
const TONE: Record<OutlookFocus, (house: number) => Tri> = {
  general: (house) => [10, 11, 1].includes(house)
    ? clause("effort in these areas may start to show", "इन बातों में की गई मेहनत दिखने लग सकती है", "in baaton mein ki gayi mehnat dikhne lag sakti hai")
    : [6, 8, 12].includes(house)
      ? clause("it may be a time to build patiently and keep an eye on these areas", "यह धीरज से नींव बनाने और इन बातों पर नज़र रखने का समय हो सकता है", "yeh dheeraj se neev banane aur in baaton par nazar rakhne ka samay ho sakta hai")
      : clause("these areas may ask for more of your attention", "इन बातों पर ज़्यादा ध्यान देना पड़ सकता है", "in baaton par zyada dhyan dena pad sakta hai"),
  money: (house) => [2, 10, 11].includes(house)
    ? clause("this may be a good window to grow income through your work", "यह काम के ज़रिए कमाई बढ़ाने का अच्छा मौका हो सकता है", "yeh kaam ke zariye kamai badhane ka achha mauka ho sakta hai")
    : [5, 9, 1, 3].includes(house)
      ? clause("this may be a time to learn, build skills and find the right people", "यह सीखने, हुनर बढ़ाने और सही लोगों से जुड़ने का समय हो सकता है", "yeh seekhne, hunar badhane aur sahi logon se judne ka samay ho sakta hai")
      : house === 6
        ? clause("this may be a time to build a base patiently through steady work", "यह लगातार मेहनत से धीरे-धीरे नींव बनाने का समय हो सकता है", "yeh lagaataar mehnat se dheere-dheere neev banane ka samay ho sakta hai")
        : clause("this may be a time to watch spending and keep some money aside", "यह ख़र्च पर नज़र रखने और कुछ पैसा अलग रखने का समय हो सकता है", "yeh kharch par nazar rakhne aur kuch paisa alag rakhne ka samay ho sakta hai"),
  relationships: (house) => [7, 5].includes(house)
    ? clause("relationships may come to the front in this time", "इस समय रिश्तों की बातें आगे आ सकती हैं", "is samay rishton ki baatein aage aa sakti hain")
    : [6, 8, 12].includes(house)
      ? clause("this may be a time for patience and honest talk in relationships", "यह रिश्तों में धीरज और खुलकर बात करने का समय हो सकता है", "yeh rishton mein dheeraj aur khulkar baat karne ka samay ho sakta hai")
      : [2, 4].includes(house)
        ? clause("family and home may shape relationship choices in this time", "इस समय घर-परिवार रिश्तों के फ़ैसलों पर असर डाल सकता है", "is samay ghar-parivaar rishton ke faislon par asar daal sakta hai")
        : clause("your attention may go more to these areas, and it helps to make time for relationships on purpose", "ध्यान इन बातों पर ज़्यादा रह सकता है, तो रिश्तों के लिए जान-बूझकर समय निकालना अच्छा रहेगा", "dhyan in baaton par zyada reh sakta hai, to rishton ke liye jaan-boojh kar samay nikaalna achha rahega"),
};

/** The houses a planet rules in this chart, most relevant to the focus first; Rahu and Ketu give the house they sit in. */
export function periodAreas(chart: Chart, planet: string, focus: OutlookFocus) {
  const ruled = Array.from({ length: 12 }, (_, index) => index + 1).filter((house) => houseFacts(chart, house)?.lord?.planet === planet);
  const houses = ruled.length ? ruled : chart.planets.filter((p) => p.planet === planet).map((p) => p.house);
  return houses.sort((a, b) => ORDER[focus].indexOf(a) - ORDER[focus].indexOf(b)).slice(0, 2);
}

/** Two or three sentences on the current and the next period; undefined when the engine gave no period dates. */
export function periodOutlook(snapshot: PrivateKundaliChart, i: number, focus: OutlookFocus, plain = false): string | undefined {
  const chart = snapshot.chart;
  if (snapshot.provenance.method.startsWith("western-")) return [
    "A Western chart has no calculation of life periods, so I can't give a dated outlook from it; what I can read is the lasting pattern in your chart for work, money or relationships.",
    "Western चार्ट में समय के दौर का हिसाब नहीं होता, इसलिए इससे तारीख़ वाला आगे का अंदाज़ा नहीं दिया जा सकता; हाँ, काम, पैसे या रिश्तों के लिए आपके चार्ट का स्थायी पैटर्न पढ़ा जा सकता है।",
    "Western chart mein samay ke daur ka hisaab nahi hota, isliye isse tareekh wala aage ka andaaza nahi diya ja sakta; haan, kaam, paise ya rishton ke liye aapke chart ka lasting pattern padha ja sakta hai.",
  ][i]!;
  const periods = snapshot.summaries?.periods;
  if (!periods?.antardashaEnds) return undefined;
  const describe = (planet: string) => {
    const areas = periodAreas(chart, planet, focus);
    if (!areas.length) return undefined;
    const names = list(areas.map((house) => ((focus === "relationships" && LOVE_AREA[house]) || AREA[house - 1]!)[i]!), i);
    const tone = TONE[focus](areas[0]!)[i]!;
    return [`in your chart ${planetLabel(planet)} is tied to ${names}, so ${tone}`,
      `आपकी कुंडली में ${planetLabel(planet)} ${names} से जुड़ा है, इसलिए ${tone}`,
      `aapki kundali mein ${planetLabel(planet)} ${names} se juda hai, isliye ${tone}`][i]!;
  };
  const now = describe(periods.antardasha);
  const next = periods.next ? describe(periods.next.antardasha) : undefined;
  // Normal consultation (owner review, 28 Dec 2026): roughly how long, which part of life and what to expect, with no
  // period names, planets or dates; those stay for the chart details.
  if (plain) {
    const theme = (planet: string) => {
      const areas = periodAreas(chart, planet, focus);
      if (!areas.length) return undefined;
      return { names: list(areas.map((house) => ((focus === "relationships" && LOVE_AREA[house]) || AREA[house - 1]!)[i]!), i),
        tone: TONE[focus](areas[0]!)[i]! };
    };
    const span = plainSpan(periods.date, periods.antardashaEnds, i);
    const a = theme(periods.antardasha);
    const b = periods.next ? theme(periods.next.antardasha) : undefined;
    const first = a ? [`Looking at your chart, for ${span} the focus is on ${a.names}, so ${a.tone}.`,
      `आपकी कुंडली को देखकर लगता है कि ${span} ध्यान ${a.names} पर रहेगा, इसलिए ${a.tone}।`,
      `Aapki kundali ko dekhkar lagta hai ki ${span} dhyan ${a.names} par rahega, isliye ${a.tone}.`][i]!
      : [`Looking at your chart, building steadily matters more than big moves for ${span}.`,
        `आपकी कुंडली को देखकर लगता है कि ${span} बड़े बदलाव से ज़्यादा धीरे-धीरे नींव बनाने का समय है।`,
        `Aapki kundali ko dekhkar lagta hai ki ${span} bade badlav se zyada dheere-dheere neev banane ka samay hai.`][i]!;
    const then = b && b.names !== a?.names ? [` After that, the focus moves to ${b.names}, so ${b.tone}.`,
      ` उसके बाद ध्यान ${b.names} की ओर जाता है, इसलिए ${b.tone}।`, ` Uske baad dhyan ${b.names} ki taraf jaata hai, isliye ${b.tone}.`][i]! : "";
    return first + then + [" Take these as tendencies to watch for, not promises.", " इन्हें संकेत मानिए, वादा नहीं।",
      " Inhe ishaare maaniye, vaade nahi."][i]!;
  }
  const current = [
    `Until ${day(periods.antardashaEnds, 0)} you are in the ${planetLabel(periods.mahadasha)}–${planetLabel(periods.antardasha)} period${now ? `; ${now}` : ""}.`,
    `${day(periods.antardashaEnds, 1)} तक ${planetLabel(periods.mahadasha)}–${planetLabel(periods.antardasha)} का दौर है${now ? `; ${now}` : ""}।`,
    `${day(periods.antardashaEnds, 2)} tak ${planetLabel(periods.mahadasha)}–${planetLabel(periods.antardasha)} ka daur hai${now ? `; ${now}` : ""}.`,
  ][i]!;
  const after = periods.next ? [
    ` After that, until ${day(periods.next.ends, 0)}, comes ${planetLabel(periods.next.mahadasha)}–${planetLabel(periods.next.antardasha)}${next ? `: ${next}` : ""}.`,
    ` उसके बाद ${day(periods.next.ends, 1)} तक ${planetLabel(periods.next.mahadasha)}–${planetLabel(periods.next.antardasha)} का दौर आता है${next ? `: ${next}` : ""}।`,
    ` Uske baad ${day(periods.next.ends, 2)} tak ${planetLabel(periods.next.mahadasha)}–${planetLabel(periods.next.antardasha)} ka daur aata hai${next ? `: ${next}` : ""}.`,
  ][i]! : "";
  return current + after + [" Take these as tendencies to watch for, not promises.", " इन्हें संकेत मानिए, वादा नहीं।",
    " Inhe ishaare maaniye, vaade nahi."][i]!;
}

/** The period line for chart details: the same lords and engine dates as the outlook. */
export function periodDetail(snapshot: PrivateKundaliChart, i: number) {
  const periods = snapshot.summaries?.periods;
  if (!periods?.antardashaEnds || snapshot.provenance.method.startsWith("western-")) return undefined;
  return `- ${["Periods (Vimshottari)", "दशा (विंशोत्तरी)", "Dasha (Vimshottari)"][i]}: ${planetLabel(periods.mahadasha)}–${planetLabel(periods.antardasha)} `
    + [`until ${day(periods.antardashaEnds, 0)}`, `${day(periods.antardashaEnds, 1)} तक`, `${day(periods.antardashaEnds, 2)} tak`][i]
    + (periods.next ? [`, then ${planetLabel(periods.next.mahadasha)}–${planetLabel(periods.next.antardasha)} until ${day(periods.next.ends, 0)}`,
      `, फिर ${planetLabel(periods.next.mahadasha)}–${planetLabel(periods.next.antardasha)} ${day(periods.next.ends, 1)} तक`,
      `, phir ${planetLabel(periods.next.mahadasha)}–${planetLabel(periods.next.antardasha)} ${day(periods.next.ends, 2)} tak`][i] : "");
}

/** "Aane wale do saal kaise rahenge?": the outlook alone, short, with one question. */
export function generalOutlook(snapshot: PrivateKundaliChart, i: number, chartLabel: string, showDetails = false, plain = false) {
  const outlook = periodOutlook(snapshot, i, "general", plain);
  if (!outlook) return undefined;
  const western = snapshot.provenance.method.startsWith("western-");
  const lead = western || plain ? "" : [
    "Here's how the next couple of years look from your chart's periods.",
    "आपकी कुंडली की दशा से आने वाले एक-दो साल ऐसे दिखते हैं।",
    "Aapki kundali ki dasha se aane wale ek-do saal aise dikhte hain.",
  ][i]!;
  const question = ["Which part of life matters most to you right now: work, money or relationships?",
    "अभी आपके लिए सबसे ज़रूरी क्या है: काम, पैसा या रिश्ते?", "Abhi aapke liye sabse zaroori kya hai: kaam, paisa ya rishte?"][i]!;
  const detail = periodDetail(snapshot, i);
  const step = ["One small step: write the dates above in your calendar and choose one thing to start before the current period ends.",
    "एक छोटा कदम: ऊपर की तारीख़ें अपने कैलेंडर में लिखिए और एक काम चुनिए जो अभी के दौर के ख़त्म होने से पहले शुरू करना है।",
    "Ek chhota kadam: upar ki tareekhein apne calendar mein likhiye aur ek kaam chuniye jo abhi ke daur ke khatam hone se pehle shuru karna hai."][i]!;
  const plainStep = ["One small step: choose one thing you want to start in the next three months, and write it down today.",
    "एक छोटा कदम: एक काम चुनिए जो आप अगले तीन महीने में शुरू करना चाहते हैं, और आज ही उसे लिख लीजिए।",
    "Ek chhota kadam: ek kaam chuniye jo aap agle teen mahine mein shuru karna chahte hain, aur aaj hi use likh lijiye."][i]!;
  return [lead ? `${lead} ${outlook}` : outlook, ...(western ? [] : [plain ? plainStep : step]), question,
    ...(showDetails && detail ? [`**${["Chart details", "चार्ट की जानकारी", "Chart details"][i]}** (${chartLabel.split(" · ").slice(0, 2).join(" · ")})\n${detail}`] : []),
  ].join("\n\n");
}
