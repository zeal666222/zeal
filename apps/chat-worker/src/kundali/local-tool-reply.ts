import { technicalRequest } from "./plain-speech";
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import type { ConversationLanguage } from "../support/multilingual";
import { worldDeterministicText, type WorldLanguage } from "../support/world-languages";
import type { InterpretationIntent, PrivateAstrologyTool } from "./interpretation-intent";
import { careerFieldConsultation, careerFieldReading, compareD1D9, tenthHouseContext } from "./chart-comparison";
import { marriageTimingReading, relationshipConsultation } from "./relationship-consultation";
import { generalOutlook } from "./period-outlook";
import { chartHeader, planetLabel, projectChartFacts, renderChartSelection, topicFocus } from "./private-interpretation";
import { careerDecisionReading, topicDeepReading } from "./topic-depth";
import { careerConsultation } from "./career-consultation";
import { moneyConsultation } from "./money-consultation";
import { mixedTopicConsultation, coveredTopicsFollowUp, explainCoveredDetail, guidanceFollowUp, overviewConsultation } from "./broad-consultation";
import { lifeAreaReading } from "./life-area";

const toolNames: Record<PrivateAstrologyTool, string> = {
  d1: "D1 · Rashi", d2: "D2 · Hora", d3: "D3 · Drekkana", d7: "D7 · Saptamsha", d9: "D9 · Navamsha",
  d10: "D10 · Dashamsha", d12: "D12 · Dwadashamsha", western: "Western natal · Tropical",
  nakshatra: "Moon Nakshatra / Pada", periods: "Mahadasha / Antardasha", panchang: "Birth Panchang",
  transit: "Transits", unsupported: "Requested calculation",
};
const CHART_TOOLS = new Set<PrivateAstrologyTool>(["d1", "d2", "d3", "d7", "d9", "d10", "d12", "western"]);
/** "Western natal · Tropical · Placidus houses", "D9 · Navamsha · Sidereal (Lahiri) · Whole-sign houses". */
export function chartHeadings(method: string): Record<PrivateAstrologyTool, string> {
  const western = method.startsWith("western-");
  const suffix = method === "western-tropical-placidus" ? " · Placidus houses"
    : western ? " · Whole-sign houses" : " · Sidereal (Lahiri) · Whole-sign houses";
  // Only a chart of the calculation's own tradition is labelled with its method: a Western room's "D1 · Rashi" line
  // (unavailable there) and a Vedic room's Western line keep their plain names.
  const labelled = (tool: PrivateAstrologyTool) => CHART_TOOLS.has(tool) && (tool === "western") === western;
  return Object.fromEntries(Object.entries(toolNames).map(([tool, name]) =>
    [tool, labelled(tool as PrivateAstrologyTool) ? name + suffix : name])) as Record<PrivateAstrologyTool, string>;
}
const traditions: [string, string, string] = [
  "This is what your chart shows and how astrology reads it; it can't tell you for sure what will happen.",
  "यह आपके चार्ट की बात है और ज्योतिष इसे ऐसे पढ़ता है; आगे क्या होगा, यह चार्ट से तय नहीं होता।",
  "Yeh aapke chart ki baat hai aur astrology ise aise padhti hai; aage kya hoga, yeh chart se tay nahi hota.",
];
export const TRADITION_NOTES: readonly string[] = traditions;
const vargaThemes: Partial<Record<PrivateAstrologyTool, [string, string, string]>> = {
  d2: ["Hora is used traditionally to reflect on resources and their stewardship.", "होरा (D2) से देखा जाता है कि आप पैसे और साधनों को कैसे सँभालते हैं।", "Hora (D2) se dekha jata hai ki aap paise aur resources ko kaise sambhalte hain."],
  d3: ["Drekkana is traditionally associated with siblings and initiative.", "द्रेष्काण (D3) को भाई-बहनों और पहल से जोड़ा जाता है।", "Drekkana (D3) ko bhai-behan aur pehal se joda jata hai."],
  d7: ["Saptamsha traditionally addresses family and care. It cannot assess fertility.", "सप्तमांश (D7) को परिवार और देखभाल से जोड़ा जाता है। इससे बच्चे होने की क्षमता नहीं आँकी जा सकती।", "Saptamsha family aur care par sochne ka zariya hai. Isse fertility ka assessment nahi hota."],
  d10: ["Dashamsha (D10) is the career chart, used to look at work and public responsibilities. It can't decide career outcomes.", "दशमांश (D10) करियर का चार्ट है, जिससे काम और बाहर की ज़िम्मेदारियाँ देखी जाती हैं। इससे करियर का नतीजा तय नहीं होता।", "Dashamsha (D10) career ka chart hai, jisse kaam aur bahar ki zimmedariyan dekhi jaati hain. Isse career ka result tay nahi hota."],
  d12: ["Dwadashamsha invites reflection on family background without making claims about relatives.", "द्वादशांश (D12) से परिवार की पृष्ठभूमि देखी जाती है। इससे रिश्तेदारों के बारे में कोई बात पक्की नहीं होती।", "Dwadashamsha family background par sochne ka tareeka hai, relatives ke bare mein facts nahi."],
};

/** The varga notes, said once per conversation like the tradition note. */
export const VARGA_NOTES: readonly string[] = Object.values(vargaThemes).flat();

const VARGA_TOPIC: Partial<Record<PrivateAstrologyTool, NonNullable<InterpretationIntent["topics"]>[number]>> = {
  d10: "career", d9: "relationships", d2: "wealth",
};


const signApproaches = {
  Aries: 0, Leo: 0, Sagittarius: 0, Taurus: 1, Virgo: 1, Capricorn: 1,
  Gemini: 2, Libra: 2, Aquarius: 2, Cancer: 3, Scorpio: 3, Pisces: 3,
} as const;
const approaches = [
  ["taking initiative", "पहल करने", "pehal karne"],
  ["building steadily", "धीरे-धीरे ठोस आधार बनाने", "dheere-dheere mazboot base banane"],
  ["testing ideas through conversation", "बातचीत से आइडिया परखने", "baatcheet se ideas parakhne"],
  ["noticing emotional signals", "मन की बातें पहचानने", "mann ki baatein pehchanne"],
] as const;
const workThemes: Record<string, [string, string, string]> = {
  Sun: ["clarifying priorities and taking responsibility, as in project leadership", "प्राथमिकताएँ स्पष्ट करने और ज़िम्मेदारी लेने, जैसे परियोजना नेतृत्व", "priorities clear karne aur zimmedari lene, jaise project leadership"],
  Moon: ["noticing changing needs, as in user research or service design", "बदलती ज़रूरतें समझने, जैसे उपयोगकर्ता शोध या सेवा डिज़ाइन", "badalti zarooratein samajhne, jaise user research ya service design"],
  Mars: ["taking initiative and solving concrete problems, as in technical delivery or operations", "पहल और ठोस समस्याएँ हल करने, जैसे तकनीकी काम या संचालन", "pahal aur seedhi problems solve karne, jaise technical delivery ya operations"],
  Mercury: ["explaining complex ideas and spotting patterns, as in writing or analysis", "जटिल बातें समझाने और पैटर्न पहचानने, जैसे लेखन या विश्लेषण", "complex ideas samjhane aur patterns pehchanne, jaise writing ya analysis"],
  Jupiter: ["connecting ideas and helping others learn, as in teaching or advising", "विचार जोड़ने और दूसरों को सिखाने, जैसे शिक्षण या परामर्श", "ideas jodne aur doosron ko sikhane, jaise teaching ya advising"],
  Venus: ["refining what people experience, as in design or client collaboration", "लोगों के अनुभव सँवारने, जैसे डिज़ाइन या ग्राहक सहयोग", "logon ka experience behtar banane, jaise design ya client collaboration"],
  Saturn: ["planning and following through, as in quality assurance or process management", "योजना और निरंतरता, जैसे गुणवत्ता जाँच या प्रक्रिया प्रबंधन", "planning aur follow-through, jaise quality assurance ya process management"],
};

const ELEMENT_TRAITS: readonly (readonly [string, string, string])[] = [
  [
    "Strengths: initiative, directness, and momentum when starting new projects. Growth areas: pacing yourself, listening before reacting, and sustaining routine follow-through.",
    "खूबियाँ: पहल करने का जोश, सीधी बात और नया काम शुरू करने का उत्साह। सुधार के क्षेत्र: अपनी रफ़्तार सँभालना, जवाब देने से पहले सुनना और रोज़ का काम लगातार करते रहना।",
    "Khoobiyan: pehal karne ki energy, directness aur naye kaam shuru karne ka utsah. Sudhar ke area: apni pace balance rakhna, react karne se pehle sunna aur routine follow-through banaye rakhna.",
  ],
  [
    "Strengths: steadiness, practical follow-through, and building reliable foundations. Growth areas: staying open to timely change and avoiding over-caution when plans shift.",
    "खूबियाँ: टिककर काम करना, काम पूरा करना और मज़बूत नींव बनाना। सुधार के क्षेत्र: समय के साथ बदलाव अपनाना और प्लान बदलने पर ज़रूरत से ज़्यादा हिचकिचाने से बचना।",
    "Khoobiyan: stability, practical follow-through aur mazboot base banana. Sudhar ke area: waqt ke saath badlav ko accept karna aur plan badalne par zaroorat se zyada hichkichahat se bachna.",
  ],
  [
    "Strengths: curiosity, clear communication, and connecting different ideas quickly. Growth areas: narrowing your focus to one priority at a time and grounding plans in action.",
    "खूबियाँ: जानने की चाह, साफ़ बात कहना और अलग-अलग आइडिया जल्दी जोड़ना। सुधार के क्षेत्र: एक समय में एक काम पर ध्यान देना और आइडिया को असली कदमों में बदलना।",
    "Khoobiyan: jaanne ki chah, saaf baat karna aur alag ideas ko jaldi jodna. Sudhar ke area: ek waqt mein ek priority par focus rakhna aur ideas ko concrete action mein badalna.",
  ],
  [
    "Strengths: empathy, emotional attentiveness, and reading nuance in people and situations. Growth areas: setting clear personal boundaries and not letting temporary moods steer long-term choices.",
    "खूबियाँ: दूसरों का दर्द समझना, मन की बात पहचानना और छोटी-छोटी बातें भाँप लेना। सुधार के क्षेत्र: अपनी हद साफ़ रखना और थोड़ी देर के मूड में बड़े फ़ैसले न बदलना।",
    "Khoobiyan: sensitivity, emotional samajh aur situations ki bariki pehchanna. Sudhar ke area: clear personal boundaries rakhna aur temporary moods mein long-term decisions na badalna.",
  ],
];

// How the Moon's element is traditionally read for emotional style (personality questions only).
const MOON_STYLE: readonly (readonly [string, string, string])[] = [
  ["feelings tend to show quickly and settle through action", "भावनाएँ जल्दी व्यक्त होती हैं और कुछ करने से संतुलित होती हैं", "feelings jaldi dikhti hain aur kuch karne se settle hoti hain"],
  ["emotional security tends to come from routine and tangible progress", "मन को सुकून रूटीन और दिखने वाली प्रगति से मिलता है", "emotional security routine aur thos progress se aati hai"],
  ["feelings are often processed by talking and thinking them through", "भावनाएँ अक्सर बातचीत और सोच-विचार से सुलझती हैं", "feelings aksar baat karke aur soch-vichar se suljhti hain"],
  ["feelings run deep and are shaped by closeness and a sense of safety", "भावनाएँ गहरी होती हैं और अपनापन व सुरक्षा उन्हें आकार देते हैं", "feelings gehri hoti hain aur apnapan aur safety unhe shape karte hain"],
];
const GROWTH_LABEL = /(?<=[.।])\s+(?=Growth areas:|सुधार के क्षेत्र:|Sudhar ke area:)/u;

/** A direct answer to "Meri personality kaisi hai?" / "strengths aur weaknesses": the verified lagna and Moon,
 *  read through the traditional element themes, without repeating the whole chart overview. */
function traitReading(tool: PrivateAstrologyTool, chart: PrivateKundaliChart["chart"], focus: NonNullable<InterpretationIntent["traitsFocus"]>,
  i: number, western: boolean, plain = false) {
  const asc = chart.ascendantSign;
  const ascIdx = signApproaches[asc as keyof typeof signApproaches];
  const moon = chart.planets.find(({ planet }) => planet === "Moon");
  const moonIdx = moon ? signApproaches[moon.sign as keyof typeof signApproaches] : undefined;
  const traits = ascIdx === undefined ? undefined : ELEMENT_TRAITS[ascIdx]?.[i];
  if (!traits) return undefined;
  const [strengths, growth] = traits.split(GROWTH_LABEL);
  const chartName = western ? ["natal chart", "जन्म चार्ट", "natal chart"][i]! : tool === "d9" ? ["D9", "D9 नवांश", "D9"][i]! : ["D1", "D1 कुंडली", "D1 kundali"][i]!;
  const rising = western ? ["Rising", "राइजिंग", "Rising"][i]! : ["lagna", "लग्न", "lagna"][i]!;
  const approach = approaches[ascIdx!]?.[i];
  const style = moonIdx === undefined ? undefined : MOON_STYLE[moonIdx]?.[i];
  const lines: string[] = [];
  // Normal consultation: the temperament in everyday words, no lagna, sign or house (owner review, 28 Dec 2026).
  const chartWord = western ? ["your chart", "आपके चार्ट", "aapke chart"][i]! : ["your chart", "आपकी कुंडली", "aapki kundali"][i]!;
  if (plain && focus === "personality" && approach) {
    lines.push([
      `Looking at ${chartWord}, your temperament is built around ${approach}${style ? `, and ${style}` : ""}.`,
      `${chartWord} को देखकर लगता है कि आपका स्वभाव ${approach} वाला है${style ? `, और ${style}` : ""}।`,
      `${chartWord.charAt(0).toUpperCase() + chartWord.slice(1)} ko dekhkar lagta hai ki aapka swabhav ${approach} wala hai${style ? `, aur ${style}` : ""}.`,
    ][i]!);
  } else if (plain) {
    // Strengths or growth areas alone: the list itself is the answer, under the chart header.
  } else if (focus === "personality" && approach) {
    lines.push(moon && style ? [
      `In your ${chartName}, the ${asc} ${rising} points to a temperament built around ${approach}, and the ${moon.sign} Moon in house ${moon.house} suggests ${style}.`,
      `आपकी ${chartName} में ${asc} ${rising} ${approach} वाले स्वभाव की ओर इशारा करता है, और घर ${moon.house} में ${moon.sign} चंद्रमा बताता है कि ${style}।`,
      `Aapki ${chartName} mein ${asc} ${rising} ${approach} wale swabhav ki taraf ishara karta hai, aur house ${moon.house} mein ${moon.sign} Moon batata hai ki ${style}.`,
    ][i]! : [
      `In your ${chartName}, the ${asc} ${rising} points to a temperament built around ${approach}.`,
      `आपकी ${chartName} में ${asc} ${rising} ${approach} वाले स्वभाव की ओर इशारा करता है।`,
      `Aapki ${chartName} mein ${asc} ${rising} ${approach} wale swabhav ki taraf ishara karta hai.`,
    ][i]!);
  } else {
    lines.push([
      `Read from your ${asc} ${rising} in the ${chartName}:`,
      `आपकी ${chartName} के ${asc} ${rising} के आधार पर:`,
      `Aapki ${chartName} ke ${asc} ${rising} ke hisaab se:`,
    ][i]!);
  }
  if (focus !== "weaknesses" && strengths) lines.push(strengths.trim());
  if (focus !== "strengths" && growth) lines.push(growth.trim());
  lines.push([
    "These are tendencies astrology points to, not fixed judgements. Which of these feels most true for you right now?",
    "ये ज्योतिष के इशारे हैं, पक्के फ़ैसले नहीं। इनमें से कौन-सी बात अभी आप पर सबसे ज़्यादा सही बैठती है?",
    "Yeh astrology ke ishare hain, pakke faisle nahi. Inmein se kaunsi baat abhi aap par sabse zyada fit baithti hai?",
  ][i]!);
  return lines.join("\n");
}

const PRACTICAL_NEXT_STEP: readonly [string, string, string] = [
  "One practical step: pick one priority for the next 7 days, write down one concrete habit that supports it, and review how it feels at the end of the week.",
  "एक छोटा कदम: अगले 7 दिनों के लिए एक ज़रूरी काम चुनिए, उसके लिए एक आदत लिखिए और हफ़्ते के आख़िर में देखिए कि कैसा लगा।",
  "Ek practical kadam: agle 7 dinon ke liye ek main priority chunein, uske liye ek concrete habit likhein aur hafte ke end mein dekhein kya kaam aaya.",
];

function chartTraitsAndGuidance(tool: PrivateAstrologyTool, chart: PrivateKundaliChart["chart"],
  scoped: InterpretationIntent, i: number) {
  const parts: string[] = [];
  const asc = chart.ascendantSign;
  const elementIdx = signApproaches[asc as keyof typeof signApproaches];
  if (scoped.asksTraits && elementIdx !== undefined) {
    const traits = ELEMENT_TRAITS[elementIdx]?.[i];
    if (traits) parts.push(traits);
  }
  // Rising, Sun and Moon signs describe the birth chart. A D9 position is not the seeker's Sun or Moon sign, so the
  // summary would contradict the D1 reading above it in the same room.
  if (scoped.asksDetail && (tool === "d1" || tool === "western")) {
    const moon = chart.planets.find(({ planet }) => planet === "Moon");
    const sun = chart.planets.find(({ planet }) => planet === "Sun");
    if (moon && sun) {
      parts.push([
        `Putting the core pieces together: your ${asc} rising lens shapes how you start, ${sun.sign} Sun reflects what gives direction, and ${moon.sign} Moon points to what keeps you emotionally steady.`,
        `मुख्य बातें साथ देखें: ${asc} लग्न बताता है कि आप शुरुआत कैसे करते हैं, ${sun.sign} सूर्य दिखाता है कि आपको दिशा कहाँ से मिलती है, और ${moon.sign} चंद्रमा बताता है कि मन को सुकून किससे मिलता है।`,
        `Core points ko saath dekhein: ${asc} rising batata hai aap shuruaat kaise karte hain, ${sun.sign} Sun direction aur purpose dikhata hai, aur ${moon.sign} Moon emotional balance ki zaroorat samjhata hai.`,
      ][i]!);
    }
  }
  if (scoped.asksPractical) {
    parts.push(PRACTICAL_NEXT_STEP[i]!);
  }
  return parts.length ? "\n\n" + parts.join(" ") : "";
}

function readingDetail(tool: PrivateAstrologyTool, chart: PrivateKundaliChart["chart"],
  scoped: InterpretationIntent, focus: ReturnType<typeof topicFocus>, i: number) {
  if (scoped.planets.length === 1 && scoped.elaboration) {
    const planet = chart.planets.find(({ planet }) => planet === scoped.planets[0]);
    const approach = planet && approaches[signApproaches[planet.sign as keyof typeof signApproaches]]?.[i];
    if (planet && approach) return "\n\n" + [
      `House ${planet.house} gives the area of life to look at. For ${planetLabel(planet.planet)} in ${planet.sign}, try the style of ${approach} there. Think of a recent situation where that helped and one where a different approach would have worked better.`,
      `घर ${planet.house} बताता है कि ज़िंदगी के किस हिस्से पर ध्यान दें। ${planet.sign} में ${planetLabel(planet.planet)} की स्थिति से वहाँ ${approach} के तरीके पर सोचें। हाल की किसी स्थिति में देखें कि इससे कहाँ मदद मिली और कहाँ दूसरा तरीका बेहतर होता।`,
      `House ${planet.house} se pata chalta hai kis life area par sochna hai. ${planet.sign} mein ${planetLabel(planet.planet)} ki placement se wahan ${approach} ke tareeke par sochiye. Koi recent example dekhein jahan yeh kaam aaya aur jahan doosra tareeka behtar hota.`,
    ][i];
  }
  if (tool === "d9" && scoped.topic === "relationships" && !scoped.planets.length) {
    const seventh = focus.find(({ house }) => house === 7);
    const venus = chart.planets.find(({ planet }) => planet === "Venus");
    const approach = venus && approaches[signApproaches[venus.sign as keyof typeof signApproaches]]?.[i];
    if (seventh?.lord && seventh.lordHouse && venus && approach) return "\n\n" + [
      `Think of a relationship you are in now. In your D9, the ruler of the 7th house (the house of partners), ${seventh.lord}, sits in house ${seventh.lordHouse}, so notice where the two of you share effort. Venus in ${venus.sign} suggests closeness grows through ${approach}. Name one expectation worth talking about together.`,
      `किसी ऐसे रिश्ते के बारे में सोचिए जिसे आप निभा रहे हैं। D9 में 7वें घर (रिश्तों का घर) का मालिक ${seventh.lord} घर ${seventh.lordHouse} में है, इसलिए देखिए कि आप दोनों मेहनत कहाँ बाँटते हैं। ${venus.sign} में शुक्र बताता है कि ${approach} से अपनापन बढ़ता है। एक ऐसी उम्मीद चुनिए जिस पर साथ बैठकर बात करना अच्छा रहेगा।`,
      `Kisi aise rishte ke baare mein sochiye jise aap nibha rahe hain. D9 mein 7th house (rishton ka ghar) ka malik ${seventh.lord} house ${seventh.lordHouse} mein hai, isliye dekhiye ki aap dono mehnat kahan baant-te hain. ${venus.sign} mein Venus batata hai ki ${approach} se apnapan badhta hai. Ek aisi ummeed chuniye jis par saath baith kar baat karna achha rahega.`,
    ][i];
  }
  if (tool === "d10" && !scoped.planets.length) {
    const tenth = focus.find(({ house }) => house === 10);
    const strength = tenth?.lord && workThemes[tenth.lord]?.[i];
    const context = tenth?.lord ? tenthHouseContext(chart, tenth.lord, i) : "";
    if (scoped.field && context) return "\n\n" + context;
    if (!strength) return context ? "\n\n" + context : "";
    return (context ? "\n\n" + context : "") + [
      `

With ${tenth.lord} ruling the 10th house of your career chart (D10), consider ${strength}. Test the fit with one small project. Track which tasks hold your interest and ask someone familiar with the work for feedback.`,
      `

करियर चार्ट (D10) में 10वें घर का मालिक ${tenth.lord} है, इसलिए ${strength} वाले काम पर ध्यान दीजिए। किसी छोटे प्रोजेक्ट में इसे आज़माइए, देखिए किस काम में मन लगा रहता है, और उस काम को जानने वाले किसी व्यक्ति से राय लीजिए।`,
      `

Career chart (D10) mein 10th house ka malik ${tenth.lord} hai, isliye ${strength} wale kaam par dhyan dijiye. Ek chhote project mein try karein. Dekhein kis task mein interest bana rehta hai aur is kaam ko jaane wale se feedback lein.`,
    ][i];
  }
  const asc = chart.ascendantSign;
  const approach = approaches[signApproaches[asc as keyof typeof signApproaches]]?.[i];
  const sun = chart.planets.find(({ planet }) => planet === "Sun");
  const moon = chart.planets.find(({ planet }) => planet === "Moon");
  if (tool === "western" && scoped.elaboration && sun && moon && scoped.planets.includes("Sun") && scoped.planets.includes("Moon")) {
    return [
      `\n\nTry separating motivation from emotional support. Use your ${sun.sign} Sun as a prompt to name what matters in one current decision. Use your ${moon.sign} Moon to name a routine or kind of support that would help you follow through.`,
      `\n\nजो चीज़ आपको आगे बढ़ाती है और जो आपको सहारा देती है, उन्हें अलग-अलग सोचिए। ${sun.sign} सूर्य से सोचें कि किसी मौजूदा निर्णय में क्या मायने रखता है। ${moon.sign} चंद्रमा से सोचें कि कौन सी दिनचर्या या सहयोग उस निर्णय को निभाने में मदद करेगा।`,
      `\n\nMotivation aur emotional support alag sochiye. ${sun.sign} Sun se ek current decision mein zaroori cheez pehchanein. ${moon.sign} Moon se woh routine ya support sochein jo aage badhne mein madad kare.`,
    ][i];
  }
  if (tool === "western" && scoped.includeAscendant && scoped.planets.includes("Sun") && scoped.planets.includes("Moon") && sun && moon && approach) {
    return [
      `

Read the three together: ${sun.sign} Sun is a lens for what feels worth pursuing, ${moon.sign} Moon for what helps you feel settled, and ${asc} Rising for how you enter unfamiliar situations. Think of a recent first meeting. Where did your way of ${approach} support what you wanted, and what would have helped you feel more at ease?`,
      `

तीनों को साथ देखें: ${sun.sign} सूर्य बताता है कि आपको क्या करने लायक लगता है, ${moon.sign} चंद्रमा बताता है कि मन को सुकून किससे मिलता है, और ${asc} राइजिंग बताता है कि आप नई जगह पर पहला कदम कैसे रखते हैं। किसी हाल की पहली मुलाक़ात में देखें कि ${approach} के तरीके ने कहाँ मदद की और सहजता के लिए क्या चाहिए था।`,
      `

Teenon ko saath dekhein. ${sun.sign} Sun purpose par, ${moon.sign} Moon emotional comfort par aur ${asc} Rising nayi situation mein aapki shuruaat par sochne ka lens hai. Ek recent pehli mulaqat yaad karein. Kahan ${approach} ka tareeka kaam aaya aur kahan zyada comfort chahiye tha?`,
    ][i];
  }
  if ((tool === "d1" || tool === "d9") && scoped.topic === "overview" && !scoped.planets.length && moon && approach) {
    return tool === "d9" ? [
      `

Read ${asc} Navamsha lagna and its ${moon.sign} Moon as prompts for how commitments mature. Pick one commitment you want to sustain. When does ${approach} help, and what kind of support makes it easier to follow through?`,
      `

D9 (नवांश) में लग्न ${asc} और चंद्रमा ${moon.sign} है; इससे देखा जाता है कि रिश्ते और वादे समय के साथ कैसे पकते हैं। कोई एक वादा चुनिए जिसे आप निभाना चाहते हैं। उसमें ${approach} का तरीका कब काम आता है, और किसका साथ उसे आसान बनाता है?`,
      `

D9 (Navamsha) mein lagna ${asc} aur Moon ${moon.sign} hai; isse dekha jata hai ki rishte aur vaade waqt ke saath kaise pakte hain. Koi ek vaada chuniye jise aap nibhana chahte hain. Usmein ${approach} ka tareeka kab kaam aata hai, aur kiska saath use aasaan banata hai?`,
    ][i] : [
      `

${asc} D1 lagna and ${moon.sign} Moon give two lenses for everyday choices. Recall a recent change of routine. When did ${approach} help you get started, and what helped you settle into the change?`,
      `

आपका लग्न ${asc} और चंद्रमा ${moon.sign} में है; ये रोज़ के फ़ैसलों को समझने में मदद करते हैं। हाल के किसी बदलाव को याद कीजिए: ${approach} से कहाँ मदद मिली, और नए माहौल में सहज होने में किस चीज़ ने साथ दिया?`,
      `

Aapka lagna ${asc} aur Moon ${moon.sign} mein hai; yeh roz ke faislon ko samajhne mein madad karte hain. Koi recent badlav yaad kijiye: ${approach} se kahan madad mili, aur kis cheez se aap settle hue?`,
    ][i];
  }
  return "";
}

const plainTopicReading = (intent: InterpretationIntent, topic: InterpretationIntent["topic"]) => !intent.stage
  && intent.topic === topic && !(intent.topics && intent.topics.length > 1) && !intent.planets.length && !intent.field
  && !intent.comparison && !intent.traitsFocus && !intent.includeAscendant && !intent.degrees && !intent.contrast
  && !intent.explicitTools?.length && !intent.area;
const moneyReading = (intent: InterpretationIntent) => Boolean(intent.money) || plainTopicReading(intent, "wealth");
const firstRelationshipReading = (intent: InterpretationIntent) => plainTopicReading(intent, "relationships") && !intent.outlook;
const CONSULTED = new Set(["career", "wealth", "relationships"]);
/** "Mera kuch batao financial related and job": two or more of work, money and relationships, with nothing narrower named
 *  (chart, planet, field, degrees, comparison) and no request for the chart details. */
const mixedTopicReading = (intent: InterpretationIntent) => !intent.stage && !intent.showDetails && !intent.detailsOnly && !intent.asksDetail
  && (intent.topics?.filter((topic) => CONSULTED.has(topic)).length ?? 0) >= 2 && !intent.planets.length && !intent.field
  && !intent.comparison && !intent.traitsFocus && !intent.includeAscendant && !intent.degrees && !intent.contrast
  && !intent.explicitTools?.length && !intent.area && !intent.money;
/** "Meri kundli dekh ke kuch suggest karo": a broad advice question, answered as a short overview consultation. */
const broadReading = (intent: InterpretationIntent) => Boolean(intent.broad) && !intent.stage && !intent.showDetails && !intent.asksDetail
  && !intent.detailsOnly && !intent.planets.length && !intent.explicitTools?.length && !intent.degrees;
/** A short consultation (money, relationships, outlook) that carries no method note, chart-details block or disclaimer
 *  unless the seeker asked for the chart facts. */
/** A first career question without a request for detail: the short career answer (or the worried one). */
const briefCareerReading = (intent: InterpretationIntent) => !intent.stage && intent.topic === "career"
  && !(intent.topics && intent.topics.length > 1) && !intent.planets.length && !intent.field && !intent.comparison
  && !intent.traitsFocus && !intent.includeAscendant && !intent.degrees && !intent.contrast && !intent.explicitTools?.length
  && !intent.asksDetail && !intent.showDetails && !intent.detailsOnly && !intent.guidance && !intent.broad && !intent.area
  && !intent.chartAsked;
export const quietConsultation = (intent: InterpretationIntent | undefined) => Boolean(intent && !technicalRequest(intent)) || Boolean(intent && !intent.showDetails
  && intent.money !== "details" && (moneyReading(intent) || firstRelationshipReading(intent) || intent.outlook || intent.focus
    || briefCareerReading(intent)
    || mixedTopicReading(intent) || broadReading(intent) || intent.marriageTiming || intent.explainCovered || intent.guidance || intent.field && intent.focus));

export function renderLocalTools(snapshot: PrivateKundaliChart, intent: InterpretationIntent,
  language: ConversationLanguage, worldLang?: WorldLanguage, consultantId?: string) {
  const explained = new Set<string>();
  const asked = new Set(intent.topics?.length ? intent.topics : [intent.topic]);
  const i = worldLang ? 0 : language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;
  const western = snapshot.provenance.method.startsWith("western-");
  // Every chart heading names the verified zodiac and house system of the calculation it shows (BUG-004): taken from
  // the snapshot's provenance, so a polar Placidus fallback is labelled whole-sign.
  const names = chartHeadings(snapshot.provenance.method);
  // A topic already read, asked again or asked to go further: its detailed reading, or a decision answered against it.
  if ((intent.stage === "deep" || intent.stage === "decision") && intent.topic !== "overview" && intent.topic !== "placement") {
    const depth = intent.stage === "decision" ? careerDecisionReading(snapshot, i) : topicDeepReading(snapshot, intent.topic, i, names);
    if (depth) return chartHeader(language, worldLang) + "\n" + depth + "\n\n"
      + worldDeterministicText("tradition_disclaimer", worldLang, traditions[i]!);
  }
  const summaries = snapshot.summaries;
  const tools = [...new Set(intent.tools ?? [])];
  // "Meri shaadi kab hogi?": the partnership reading with the period tendencies, no date promised.
  if (!worldLang && intent.marriageTiming && !intent.showDetails) {
    const reading = marriageTimingReading(snapshot, i, !technicalRequest(intent));
    if (reading) return chartHeader(language, worldLang) + "\n" + reading;
  }
  // A broad "look at my chart and suggest something" or a mixed "money and job" question: a short consultation built from
  // the topics' own verified readings, one line each, then one step and one question. The placement lists stay for
  // "chart details" / "detail mein batao" or a named chart.
  // "Is business good for me?": the field answer, short and plain, from the main chart (no headings or house classes).
  // Any field question that does not ask for the chart details gets this answer in everyday words (owner review, 28 Dec).
  const plain = !technicalRequest(intent);
  if (!worldLang && intent.field && (intent.focus || plain) && !intent.showDetails && intent.comparison !== "job-vs-business") {
    const reading = careerFieldConsultation(snapshot.chart, intent.field, i, western, plain);
    if (reading) return chartHeader(language, worldLang) + "\n" + reading;
  }
  // "Job karun ya business?": a chart does not choose; the leaning for business in everyday words, then one step.
  if (!worldLang && plain && intent.comparison === "job-vs-business") {
    const reading = careerFieldConsultation(snapshot.chart, "business", i, western, true);
    if (reading) return chartHeader(language, worldLang) + "\n" + [
      "A chart can't make this choice for you, but it does show a leaning.",
      "यह फ़ैसला कुंडली नहीं करती, पर झुकाव ज़रूर दिखाती है।",
      "Yeh faisla kundali nahi karti, par jhukaav zaroor dikhati hai."][i] + " " + reading;
  }
  // "Meri kundali batao": a short personal overview in everyday words; the placements are for "chart details".
  if (!worldLang && plain && intent.topic === "overview" && !intent.traitsFocus && !intent.area && !intent.topics?.length
    && !intent.comparison && !intent.field && !intent.outlook && !intent.marriageTiming && !intent.stage) {
    const reading = overviewConsultation(snapshot, i, consultantId, names);
    if (reading) return chartHeader(language, worldLang) + "\n" + reading;
  }
  // "Give me career guidance" after the career reading: one new chart detail, plainly, with one step.
  if (!worldLang && intent.guidance) {
    const reading = guidanceFollowUp(snapshot, intent.topic, intent.guidance, i, names);
    if (reading) return chartHeader(language, worldLang) + "\n" + reading;
  }
  // "Simple words mein iska practical matlab?" after that reply: the detail it gave, explained plainly.
  if (!worldLang && intent.explainCovered && intent.alreadyCovered) {
    const reading = explainCoveredDetail(snapshot, intent.topics ?? [], intent.alreadyCovered,
      intent.explainCovered === "all" ? undefined : intent.explainCovered, i, names, plain);
    if (reading) return chartHeader(language, worldLang) + "\n" + reading;
  }
  // The same topics asked again right after a reading that covered them: one new chart detail each, not the same reading.
  if (!worldLang && intent.alreadyCovered && !intent.explainCovered && mixedTopicReading(intent)) {
    const reading = coveredTopicsFollowUp(snapshot, intent.topics ?? [], intent.alreadyCovered, i, names, plain);
    if (reading) return chartHeader(language, worldLang) + "\n" + reading;
  }
  if (!worldLang && (broadReading(intent) || mixedTopicReading(intent))) {
    const reading = broadReading(intent) ? overviewConsultation(snapshot, i, consultantId, names)
      : mixedTopicConsultation(snapshot, intent.topics ?? [], i, consultantId, names);
    if (reading) return chartHeader(language, worldLang) + "\n" + reading;
  }
  // A first career reading is answered as one consultation, not as separate D10 and D1 placement lists that repeat the
  // same interpretation. A named chart, planet, field, comparison or degrees keeps the placement reading.
  if (!worldLang && !intent.stage && intent.topic === "career" && !(intent.topics && intent.topics.length > 1)
    && !intent.planets.length && !intent.field && !intent.comparison && !intent.traitsFocus && !intent.includeAscendant
    && !intent.degrees && !intent.contrast && !intent.explicitTools?.length
    && tools.some((tool) => tool === "d10" || tool === "d1" || tool === "western")) {
    // A first career question gets the short answer; the full reading with its placements is for "detail mein" or
    // "chart details" (Priya live review, 28 Dec 2026).
    // "Mera career kab achha hoga?" leads with the coming time, as the worried answer does.
    const mode = intent.detailsOnly ? "only" : intent.worried ? "worried" : intent.focus && !intent.showDetails && !intent.timing ? "focus"
      : intent.asksDetail || intent.showDetails ? "shown" : "brief";
    const consultation = careerConsultation(snapshot, i, consultantId, names, mode, Boolean(intent.timing),
      { challenge: intent.challenge, month: intent.month, seeking: intent.seeking });
    if (consultation && mode !== "shown" && mode !== "only") return chartHeader(language, worldLang) + "\n" + consultation;
    if (consultation) return chartHeader(language, worldLang) + "\n" + consultation + "\n\n"
      + worldDeterministicText("tradition_disclaimer", worldLang, traditions[i]!);
  }
  // A first relationship question: one short consultation that reads the combinations, not a house list.
  if (!worldLang && firstRelationshipReading(intent) && tools.some((tool) => tool === "d1" || tool === "d9" || tool === "western")) {
    const reading = relationshipConsultation(snapshot, i, plain);
    if (reading) return chartHeader(language, worldLang) + "\n" + reading;
  }
  // "Aane wale do saal kaise rahenge?": the outlook from the verified periods (a Western room says it has none).
  if (!worldLang && intent.outlook) {
    const reading = generalOutlook(snapshot, i, western ? names.western : names.d1, intent.showDetails, plain);
    if (reading) return chartHeader(language, worldLang) + "\n" + reading;
  }
  // A money question is answered as one short consultation from the D1 (or Western) chart, not as D2 and D1 placement
  // lists; its follow-ups (income, savings, stability, a first step) each add what the earlier answers did not say.
  // A named chart, planet, degrees or a comparison keeps the placement reading.
  if (!worldLang && moneyReading(intent) && tools.some((tool) => tool === "d1" || tool === "d2" || tool === "western")) {
    // A short consultant's answer: no chart-details block or disclaimer unless the seeker asks for the chart facts.
    const reading = moneyConsultation(snapshot, intent.money ?? "overview", i, western ? names.western : names.d1, intent.moneyAsked,
      intent.moneyContext, intent.showDetails);
    if (reading) return chartHeader(language, worldLang) + "\n" + reading;
  }
  // Health, the mind, a parent, home, children or studies: that area's own reading, not the general overview.
  if (!worldLang && !intent.stage && intent.area && !intent.planets.length && !intent.traitsFocus && !intent.includeAscendant
    && !intent.degrees && !intent.explicitTools?.length && tools.some((tool) => tool === "d1" || tool === "western" || tool === "d9")) {
    const reading = lifeAreaReading(snapshot, intent.area, i, western ? names.western : names.d1,
      intent.detailsOnly ? "only" : plain && !worldLang ? "plain" : "shown");
    if (reading && plain && !worldLang) return chartHeader(language, worldLang) + "\n" + reading;
    if (reading) return chartHeader(language, worldLang) + "\n" + reading + "\n\n"
      + worldDeterministicText("tradition_disclaimer", worldLang, traditions[i]!);
  }
  const unavailableBase = ["Unavailable in this consultant’s verified tools.", "यह जानकारी इस सलाहकार के टूल में उपलब्ध नहीं है।",
    "Is consultant ke verified tools mein available nahi hai."][i]!;
  const unavailable = worldDeterministicText("tool_unavailable", worldLang, unavailableBase);
  const chartFor = (tool: PrivateAstrologyTool) => western ? tool === "western" ? snapshot.chart : undefined
    : tool === "d1" ? snapshot.chart : snapshot.divisionalCharts.find(({ division }) => division === Number(tool.slice(1)));
  const sections = tools.map(tool => {
    if (tool === "western" || tool.startsWith("d")) {
      const chart = chartFor(tool);
      // A topic varga answers its own topic; D1 answers every topic asked.
      const vargaTopic = VARGA_TOPIC[tool];
      const scoped: InterpretationIntent = vargaTopic && (asked.has(vargaTopic) || tool === "d10" && !intent.planets.length)
        ? { ...intent, topic: vargaTopic, topics: undefined }
        : tool === "western" && (intent.topic === "overview" || intent.contrast) && !intent.planets.length && !intent.includeAscendant
          ? { ...intent, planets: ["Sun", "Moon"], includeAscendant: true } : intent;
      if (chart && intent.traitsFocus && (tool === "d1" || tool === "d9" || tool === "western")) {
        const focused = traitReading(tool, chart, intent.traitsFocus, i, western, plain && !worldLang);
        if (focused) return "**" + names[tool] + "**\n" + focused;
      }
      const placement = chart && projectChartFacts(chart, scoped, snapshot.provenance.version, Math.max(4, scoped.planets.length));
      const limit = scoped.planets.length ? scoped.planets.length + Number(Boolean(scoped.includeAscendant)) : scoped.includeAscendant || scoped.planets.length > 1 || (scoped.topics?.length ?? 0) > 1
        || scoped.topic === "career" || scoped.topic === "wealth" ? 4 : 2;
      const focus = chart ? topicFocus(chart, scoped) : [];
      return placement && chart ? renderChartSelection(placement, placement.facts.slice(0, limit + Number(scoped.planets.length > 1 && placement.facts.at(-1)?.kind === "shared-house")), language, names[tool], western,
        focus, explained, false)
        + (readingDetail(tool, chart, scoped, focus, i) ?? "")
        + chartTraitsAndGuidance(tool, chart, scoped, i)
        + (vargaThemes[tool] ? "\n" + vargaThemes[tool][i] : "")
        : "**" + names[tool] + "**\n" + unavailable;
    }

    let value: string | undefined;
    if (tool === "transit" && (!intent.transitSystem || intent.transitSystem === (western ? "western" : "vedic")) && summaries?.transit) {
      const { date, timezone, planets } = summaries.transit;
      const selected = intent.planets.length ? planets.filter(p => intent.planets.some(planet => planet === p.planet)) : planets;
      if (selected.length) value = `${western ? "Tropical" : "Sidereal Lahiri"} · ${date} · 12:00 (${timezone})\n`
        + selected.map(p => p.planet + " — " + p.sign).join("; ");
    }
    if (tool === "transit" && intent.transitDate !== undefined && !summaries?.transit) {
      value = ["Enter a valid transit date as YYYY-MM-DD.", "गोचर (अभी ग्रहों की चाल) की तारीख YYYY-MM-DD में दीजिए।",
        "Gochar ki valid date YYYY-MM-DD mein dein."][i];
    }
    if (!western && tool === "nakshatra" && summaries?.moon) {
      value = summaries.moon.nakshatra + " · Pada " + summaries.moon.pada + " (D1 Moon)";
    }
    if (!western && tool === "periods" && summaries?.periods) {
      const { date, mahadasha, antardasha } = summaries.periods;
      value = `${mahadasha} / ${antardasha} · ${date} UTC · Vimshottari (365.25 days/year)`;
    }
    if (!western && tool === "panchang" && summaries?.panchang) {
      const { tithi, paksha, yoga, karana } = summaries.panchang;
      value = `Tithi: ${tithi} (${paksha}) · Yoga: ${yoga} · Karana: ${karana}`;
    }
    return "**" + names[tool] + "**\n" + (value ?? unavailable);
  });

  // Compare verified D1 and D9 placements without inventing facts.
  let chartComparison = "";
  if (!western && tools.length === 2
      && tools.includes("d1") && tools.includes("d9")
      && (intent.topic === "overview" || intent.contrast) && !intent.planets.length
      && !intent.traitsFocus && !worldLang) {
    const d1 = snapshot.chart;
    const d9 = snapshot.divisionalCharts.find(c => c.division === 9);
    if (d9) chartComparison = compareD1D9(d1, d9, i);
  }

  let comparisonNote = "";
  const careerTool = tools.find((tool) => (tool === "d10" || tool === "d1" || tool === "western") && chartFor(tool));
  const careerChart = careerTool && chartFor(careerTool);
  if (intent.comparison && careerChart && !chartComparison) {
    const house = ["house", "घर", "house"][i];
    const p10 = careerChart.planets.filter((p) => p.house === 10).map((p) => `${planetLabel(p.planet)} (${p.sign})`);
    const p7_11 = careerChart.planets.filter((p) => p.house === 7 || p.house === 11).map((p) => `${planetLabel(p.planet)} (${house} ${p.house}, ${p.sign})`);
    const saturn = careerChart.planets.find((p) => p.planet === "Saturn");
    const mercury = careerChart.planets.find((p) => p.planet === "Mercury");
    const chartName = names[careerTool];
    const h10Text = p10.length ? p10.join(", ") : saturn ? `Saturn (${house} ${saturn.house}, ${saturn.sign})` : "—";
    const h711Text = p7_11.length ? p7_11.join(", ") : mercury ? `Mercury (${house} ${mercury.house}, ${mercury.sign})` : "—";
    comparisonNote = (intent.comparison === "job-vs-business" ? [
      `**Career comparison (structured roles vs. independent business)**\n- Structured service & public responsibility (10th house / Saturn): ${h10Text}\n- Independent trade, partnerships & gains (7th/11th houses / Mercury): ${h711Text}\nBoth paths remain open choices; weigh your practical skills and risk tolerance alongside these symbolic themes.`,
      `**करियर तुलना (नौकरी या अपना काम)**\n- तय ढाँचे वाली नौकरी (10वाँ घर / शनि): ${h10Text}\n- अपना व्यापार, साझेदारी और कमाई (7वाँ/11वाँ घर / बुध): ${h711Text}\nये सिर्फ़ ज्योतिष के इशारे हैं; फ़ैसला अपने हुनर और हालात देखकर लीजिए।`,
      `**Career comparison (job vs. business)**\n- Structured role & 10th house / Saturn: ${h10Text}\n- Independent business & 7th/11th houses / Mercury: ${h711Text}\nYeh symbolic themes hain — practical skills aur stability ke hisaab se decision lein.`,
    ][i] : [
      `**Career comparison**\n- 10th house / Saturn placement: ${h10Text}\n- Mercury / 7th–11th placement: ${h711Text}\nUse these verified placements to compare structured versus analytical/collaborative work styles without treating them as fixed outcomes.`,
      `**करियर तुलना**\n- 10वाँ घर / शनि: ${h10Text}\n- बुध / 7वाँ-11वाँ घर: ${h711Text}\nइनसे अपने काम करने के तरीके की तुलना कर सकते हैं।`,
      `**Career comparison**\n- 10th house / Saturn: ${h10Text}\n- Mercury / 7th–11th: ${h711Text}\nIn verified placements se apni working style compare kar sakte hain.`,
    ][i]);
    comparisonNote = comparisonNote.replace(/\*\*\n/u, ` — ${chartName}**\n`) + "\n\n";
  }

  // A named field ("software engineering") is the question: answer it first, from D10 when shown, else D1.
  const fieldTool = !western && !worldLang && intent.field && intent.comparison !== "job-vs-business"
    ? (["d10", "d1"] as const).find((tool) => tools.includes(tool) && chartFor(tool)) : undefined;
  const fieldNote = fieldTool && intent.field ? careerFieldReading(chartFor(fieldTool)!, intent.field, names[fieldTool], i) : "";

  const disclaimer = worldDeterministicText("tradition_disclaimer", worldLang, traditions[i]!);
  const supportingSections = sections.filter((_, index) =>
    fieldTool !== "d10" || tools[index] !== "d1" || intent.explicitTools?.includes("d1") || (intent.topics?.length ?? 0) > 1);
  const body = (chartComparison ? chartComparison + "\n\n" : "") + (fieldNote ? fieldNote + "\n\n" : "") + comparisonNote
    // "What is the difference between my D1 and D9?" is answered by the comparison; the two charts are already in the panel.
    + (chartComparison && intent.contrast && !fieldNote && intent.topic === "overview" ? "" : supportingSections.join("\n\n"));
  return chartHeader(language, worldLang) + "\n" + body.trimEnd() + "\n\n" + disclaimer;
}

const TRADITION_LABELS: Record<"western" | "placidus" | "vedic", [string, string, string]> = {
  western: ["Western · tropical zodiac · whole-sign houses", "पाश्चात्य · ट्रॉपिकल (सायन) राशि चक्र · होल-साइन भाव",
    "Western · tropical zodiac · whole-sign houses"],
  placidus: ["Western · tropical zodiac · Placidus houses", "पाश्चात्य · ट्रॉपिकल (सायन) राशि चक्र · प्लासिडस भाव",
    "Western · tropical zodiac · Placidus houses"],
  vedic: ["Vedic · sidereal zodiac (Lahiri ayanamsa) · whole-sign houses", "वैदिक · निरयन राशि चक्र (लाहिड़ी अयनांश) · होल-साइन भाव",
    "Vedic · sidereal zodiac (Lahiri ayanamsa) · whole-sign houses"],
};
const SIDE_BY_SIDE: [string, string, string, string, string, string][] = [
  ["Side by side", "tropical", "sidereal", "Ascendant",
    "The two zodiacs are offset by the ayanamsa, so a placement can sit one sign earlier in the sidereal chart. Each list comes from its own calculation, and houses are counted separately in each; read each placement in its own system.",
    "Unavailable: the two charts could not both be verified."],
  ["आमने-सामने", "ट्रॉपिकल", "निरयन", "लग्न",
    "दोनों राशि चक्रों में अयनांश (लगभग 24° का फ़र्क) होता है, इसलिए निरयन चार्ट में कोई ग्रह एक राशि पहले दिख सकता है। हर सूची अपने अलग हिसाब से बनी है और घर भी अलग गिने गए हैं; हर ग्रह को उसके अपने तरीके में पढ़िए।",
    "अभी उपलब्ध नहीं: दोनों चार्ट की जाँच पूरी नहीं हो सकी।"],
  ["Side by side", "tropical", "sidereal", "Ascendant",
    "Dono zodiacs mein ayanamsa ka antar hota hai, isliye sidereal chart mein koi placement ek sign pehle aa sakta hai. Har list apni alag calculation se hai aur houses bhi alag gine gaye hain; har placement ko uske apne system mein padhein.",
    "Unavailable: dono charts verify nahi ho sake."],
];

/**
 * Kenji's comparison: the Western natal chart and the Vedic D1, each rendered from its own verified snapshot under its
 * own labels, then a side-by-side sign list read from each snapshot separately. Nothing is converted between systems.
 */
export function renderTraditionComparison(western: PrivateKundaliChart, vedic: PrivateKundaliChart, intent: InterpretationIntent,
  language: ConversationLanguage, worldLang?: WorldLanguage) {
  if (!western.provenance.method.startsWith("western-") || vedic.provenance.method.startsWith("western-")) return undefined;
  const westernLabel = TRADITION_LABELS[western.provenance.method === "western-tropical-placidus" ? "placidus" : "western"];
  const i = worldLang ? 0 : language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;
  const header = chartHeader(language, worldLang) + "\n";
  const disclaimer = "\n\n" + worldDeterministicText("tradition_disclaimer", worldLang, traditions[i]!);
  const body = (text: string) => text.startsWith(header) && text.endsWith(disclaimer)
    ? text.slice(header.length, text.length - disclaimer.length).trim() : undefined;
  // Both sections list the same bodies (Ascendant, Sun, Moon unless the seeker named planets) so they can be compared.
  const scoped: InterpretationIntent = { ...intent, contrast: false, comparison: undefined, traitsFocus: undefined,
    ...(intent.planets.length ? {} : { planets: ["Sun", "Moon"], includeAscendant: true }) };
  const westernBody = body(renderLocalTools(western, { ...scoped, tools: ["western"], tradition: "western" }, language, worldLang));
  const vedicBody = body(renderLocalTools(vedic, { ...scoped, tools: ["d1"], tradition: "vedic" }, language, worldLang));
  if (!westernBody || !vedicBody) return undefined;
  const [title, tropical, sidereal, ascendant, explanation] = SIDE_BY_SIDE[i]!;
  const asked = intent.planets.filter((planet) => planet !== "Rahu" && planet !== "Ketu" && !/Node|Uranus|Neptune|Pluto/u.test(planet));
  const shown = [...new Set(["Sun", "Moon", ...asked])];
  const sign = (chart: PrivateKundaliChart, planet: string) => chart.chart.planets.find((entry) => entry.planet === planet)?.sign;
  const rows = [`- ${ascendant}: ${western.chart.ascendantSign} (${tropical}) · ${vedic.chart.ascendantSign} (${sidereal})`,
    ...shown.flatMap((planet) => {
      const tropicalSign = sign(western, planet);
      const siderealSign = sign(vedic, planet);
      return tropicalSign && siderealSign ? [`- ${planetLabel(planet)}: ${tropicalSign} (${tropical}) · ${siderealSign} (${sidereal})`] : [];
    })];
  return header + "**" + westernLabel[i] + "**\n" + westernBody + "\n\n**" + TRADITION_LABELS.vedic[i] + "**\n" + vedicBody
    + "\n\n**" + title + "**\n" + rows.join("\n") + "\n" + explanation + disclaimer;
}

export const traditionComparisonUnavailable = (language: ConversationLanguage, worldLang?: WorldLanguage) =>
  SIDE_BY_SIDE[worldLang ? 0 : language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2]![5];
