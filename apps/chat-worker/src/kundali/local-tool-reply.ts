import type { PrivateKundaliChart } from "@zeal/astrology/types";
import type { ConversationLanguage } from "../support/multilingual";
import { worldDeterministicText, type WorldLanguage } from "../support/world-languages";
import type { InterpretationIntent, PrivateAstrologyTool } from "./interpretation-intent";
import { careerFieldReading, compareD1D9, tenthHouseContext } from "./chart-comparison";
import { chartHeader, planetLabel, projectChartFacts, renderChartSelection, topicFocus } from "./private-interpretation";
import { careerDecisionReading, careerSummary, topicDeepReading } from "./topic-depth";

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
  "These values describe a calculation or a traditional convention. They do not predict events.",
  "ये गणना या परंपरागत पद्धति के परिणाम हैं। इनसे घटनाओं की भविष्यवाणी नहीं होती।",
  "Yeh ganana ya parampara ke results hain. Inse events predict nahi hote.",
];
export const TRADITION_NOTES: readonly string[] = traditions;
const vargaThemes: Partial<Record<PrivateAstrologyTool, [string, string, string]>> = {
  d2: ["Hora is used traditionally to reflect on resources and their stewardship.", "होरा में संसाधनों और उनके उपयोग पर विचार किया जाता है।", "Hora mein resources aur unke istemal par socha jata hai."],
  d3: ["Drekkana is traditionally associated with siblings and initiative.", "द्रेष्काण को पारंपरिक रूप से भाई-बहनों और पहल से जोड़ा जाता है।", "Drekkana ko parampara mein siblings aur initiative se joda jata hai."],
  d7: ["Saptamsha traditionally addresses family and care. It cannot assess fertility.", "सप्तमांश को परिवार और देखभाल से जोड़ा जाता है। इससे प्रजनन क्षमता का आकलन नहीं होता।", "Saptamsha family aur care par sochne ka zariya hai. Isse fertility ka assessment nahi hota."],
  d10: ["Dashamsha is a traditional lens for work and public responsibilities. It cannot establish career outcomes.", "दशमांश काम और सार्वजनिक ज़िम्मेदारियों पर विचार का पारंपरिक तरीका है। इससे करियर का परिणाम तय नहीं होता।", "Dashamsha kaam aur public responsibilities par sochne ka tareeka hai. Isse career ka outcome tay nahi hota."],
  d12: ["Dwadashamsha invites reflection on family background without making claims about relatives.", "द्वादशांश से पारिवारिक पृष्ठभूमि पर विचार किया जाता है। इससे रिश्तेदारों के बारे में तथ्य तय नहीं होते।", "Dwadashamsha family background par sochne ka tareeka hai, relatives ke bare mein facts nahi."],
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
  ["taking initiative", "पहल करने", "pahal karne"],
  ["building steadily", "धीरे-धीरे ठोस आधार बनाने", "dheere-dheere mazboot base banane"],
  ["testing ideas through conversation", "बातचीत से विचार परखने", "baatcheet se ideas parakhne"],
  ["noticing emotional signals", "भावनात्मक संकेत पहचानने", "jazbaati signals pehchanne"],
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
    "खूबियाँ: पहल करने की ऊर्जा, स्पष्टता और नए काम शुरू करने का उत्साह। सुधार के क्षेत्र: गति संतुलित रखना, प्रतिक्रिया से पहले सुनना और नियमित निरंतरता बनाए रखना।",
    "Khoobiyan: pahal karne ki energy, directness aur naye kaam shuru karne ka utsah. Sudhar ke area: apni pace balance rakhna, react karne se pehle sunna aur routine follow-through banaye rakhna.",
  ],
  [
    "Strengths: steadiness, practical follow-through, and building reliable foundations. Growth areas: staying open to timely change and avoiding over-caution when plans shift.",
    "खूबियाँ: स्थिरता, व्यावहारिक निरंतरता और मज़बूत आधार बनाना। सुधार के क्षेत्र: समय के साथ बदलाव को अपनाना और योजना बदलने पर अत्यधिक संकोच से बचना।",
    "Khoobiyan: stability, practical follow-through aur mazboot base banana. Sudhar ke area: waqt ke saath badlav ko accept karna aur plan badalne par zaroorat se zyada hichkichahat se bachna.",
  ],
  [
    "Strengths: curiosity, clear communication, and connecting different ideas quickly. Growth areas: narrowing your focus to one priority at a time and grounding plans in action.",
    "खूबियाँ: जिज्ञासा, स्पष्ट संवाद और विभिन्न विचारों को जल्दी जोड़ना। सुधार के क्षेत्र: एक समय में एक प्राथमिकता चुनना और विचारों को ठोस कदमों में बदलना।",
    "Khoobiyan: jigyasa, saaf communication aur alag ideas ko jaldi jodna. Sudhar ke area: ek waqt mein ek priority par focus rakhna aur ideas ko concrete action mein badalna.",
  ],
  [
    "Strengths: empathy, emotional attentiveness, and reading nuance in people and situations. Growth areas: setting clear personal boundaries and not letting temporary moods steer long-term choices.",
    "खूबियाँ: संवेदनशीलता, भावनात्मक समझ और स्थितियों की बारीकी पहचानना। सुधार के क्षेत्र: स्पष्ट व्यक्तिगत सीमाएँ तय करना और तात्कालिक भावनाओं में दीर्घकालिक निर्णय न बदलना।",
    "Khoobiyan: sensitivity, emotional samajh aur situations ki bariki pehchanna. Sudhar ke area: clear personal boundaries rakhna aur temporary moods mein long-term decisions na badalna.",
  ],
];

// How the Moon's element is traditionally read for emotional style (personality questions only).
const MOON_STYLE: readonly (readonly [string, string, string])[] = [
  ["feelings tend to show quickly and settle through action", "भावनाएँ जल्दी व्यक्त होती हैं और कुछ करने से संतुलित होती हैं", "feelings jaldi dikhti hain aur kuch karne se settle hoti hain"],
  ["emotional security tends to come from routine and tangible progress", "भावनात्मक सुरक्षा दिनचर्या और ठोस प्रगति से आती है", "emotional security routine aur thos progress se aati hai"],
  ["feelings are often processed by talking and thinking them through", "भावनाएँ अक्सर बातचीत और सोच-विचार से सुलझती हैं", "feelings aksar baat karke aur soch-vichar se suljhti hain"],
  ["feelings run deep and are shaped by closeness and a sense of safety", "भावनाएँ गहरी होती हैं और अपनापन व सुरक्षा उन्हें आकार देते हैं", "feelings gehri hoti hain aur apnapan aur safety unhe shape karte hain"],
];
const GROWTH_LABEL = /(?<=[.।])\s+(?=Growth areas:|सुधार के क्षेत्र:|Sudhar ke area:)/u;

/** A direct answer to "Meri personality kaisi hai?" / "strengths aur weaknesses": the verified lagna and Moon,
 *  read through the traditional element themes, without repeating the whole chart overview. */
function traitReading(tool: PrivateAstrologyTool, chart: PrivateKundaliChart["chart"], focus: NonNullable<InterpretationIntent["traitsFocus"]>,
  i: number, western: boolean) {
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
  if (focus === "personality" && approach) {
    lines.push(moon && style ? [
      `In your ${chartName}, the ${asc} ${rising} points to a temperament built around ${approach}, and the ${moon.sign} Moon in house ${moon.house} suggests ${style}.`,
      `आपकी ${chartName} में ${asc} ${rising} ${approach} वाले स्वभाव की ओर संकेत करता है, और भाव ${moon.house} में ${moon.sign} चंद्रमा बताता है कि ${style}।`,
      `Aapki ${chartName} mein ${asc} ${rising} ${approach} wale swabhav ki taraf ishara karta hai, aur bhav ${moon.house} mein ${moon.sign} Moon batata hai ki ${style}.`,
    ][i]! : [
      `In your ${chartName}, the ${asc} ${rising} points to a temperament built around ${approach}.`,
      `आपकी ${chartName} में ${asc} ${rising} ${approach} वाले स्वभाव की ओर संकेत करता है।`,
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
    "These are traditional themes, not fixed judgements. Which of these feels most true in your daily life right now?",
    "ये परंपरागत संकेत हैं, तय निर्णय नहीं। इनमें से कौन सी बात अभी आपके रोज़मर्रा जीवन में सबसे सच लगती है?",
    "Yeh paramparik sanket hain, tay faisle nahi. Inmein se kaunsi baat abhi aapki daily life mein sabse sahi lagti hai?",
  ][i]!);
  return lines.join("\n");
}

const PRACTICAL_NEXT_STEP: readonly [string, string, string] = [
  "Practical suggestion: pick one priority for the next 7 days, write down one concrete habit that supports it, and review how it feels at the end of the week.",
  "व्यावहारिक सुझाव: अगले 7 दिनों के लिए एक मुख्य प्राथमिकता चुनें, उसके लिए एक ठोस आदत लिखें और सप्ताह के अंत में उसका अनुभव देखें।",
  "Practical sujhav: agle 7 dinon ke liye ek main priority chunein, uske liye ek concrete habit likhein aur hafte ke end mein dekhein kya kaam aaya.",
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
        `मुख्य बिंदुओं को साथ देखें: ${asc} लग्न/राइजिंग बताता है कि आप शुरुआत कैसे करते हैं, ${sun.sign} सूर्य दिशा और उद्देश्य को दर्शाता है, और ${moon.sign} चंद्रमा भावनात्मक संतुलन की ज़रूरत दिखाता है।`,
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
      `भाव ${planet.house} बताता है कि जीवन के किस हिस्से पर ध्यान दें। ${planet.sign} में ${planetLabel(planet.planet)} की स्थिति से वहाँ ${approach} के तरीके पर सोचें। हाल की किसी स्थिति में देखें कि इससे कहाँ मदद मिली और कहाँ दूसरा तरीका बेहतर होता।`,
      `Bhav ${planet.house} se pata chalta hai kis life area par sochna hai. ${planet.sign} mein ${planetLabel(planet.planet)} ki placement se wahan ${approach} ke tareeke par sochiye. Koi recent example dekhein jahan yeh kaam aaya aur jahan doosra tareeka behtar hota.`,
    ][i];
  }
  if (tool === "d9" && scoped.topic === "relationships" && !scoped.planets.length) {
    const seventh = focus.find(({ house }) => house === 7);
    const venus = chart.planets.find(({ planet }) => planet === "Venus");
    const approach = venus && approaches[signApproaches[venus.sign as keyof typeof signApproaches]]?.[i];
    if (seventh?.lord && seventh.lordHouse && venus && approach) return "\n\n" + [
      `For an ongoing commitment, use the D9 seventh-house ruler ${seventh.lord} in house ${seventh.lordHouse} as a prompt to notice where you share effort. Venus in ${venus.sign} adds a different angle on connection through ${approach}. Think of a commitment you share and name one expectation worth discussing together.`,
      `किसी साझी प्रतिबद्धता पर सोचें। D9 में सप्तम भाव के स्वामी ${seventh.lord} का भाव ${seventh.lordHouse} में होना साझा प्रयास पर ध्यान देने का संकेत है। ${venus.sign} में शुक्र ${approach} के ज़रिए जुड़ाव की ओर ध्यान दिलाता है। एक ऐसी अपेक्षा चुनें जिस पर साथ बात करना उपयोगी होगा।`,
      `Ek shared commitment par sochiye. D9 mein saatve bhav ke swami ${seventh.lord} bhav ${seventh.lordHouse} mein hain. Isse dekhein ki effort kahan share hota hai. ${venus.sign} mein Venus ${approach} ke zariye connection par sochne ka ek angle hai. Ek expectation chunein jis par saath baat karna useful ho.`,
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

With ${tenth.lord} ruling the D10 10th house, consider ${strength}. Test the fit with one small project. Track which tasks hold your interest and ask someone familiar with the work for feedback.`,
      `

D10 के दशम भाव के स्वामी ${tenth.lord} के आधार पर ${strength} पर विचार करें। एक छोटी परियोजना में इसे आज़माएँ। देखें किस काम में रुचि बनी रहती है और अनुभवी व्यक्ति से प्रतिक्रिया लें।`,
      `

D10 ke dasve bhav ke swami ${tenth.lord} se ${strength} par soch sakte hain. Ek chhote project mein try karein. Dekhein kis task mein interest bana rehta hai aur is kaam ko jaane wale se feedback lein.`,
    ][i];
  }
  const asc = chart.ascendantSign;
  const approach = approaches[signApproaches[asc as keyof typeof signApproaches]]?.[i];
  const sun = chart.planets.find(({ planet }) => planet === "Sun");
  const moon = chart.planets.find(({ planet }) => planet === "Moon");
  if (tool === "western" && scoped.elaboration && sun && moon && scoped.planets.includes("Sun") && scoped.planets.includes("Moon")) {
    return [
      `\n\nTry separating motivation from emotional support. Use your ${sun.sign} Sun as a prompt to name what matters in one current decision. Use your ${moon.sign} Moon to name a routine or kind of support that would help you follow through.`,
      `\n\nप्रेरणा और भावनात्मक सहारे पर अलग-अलग विचार करें। ${sun.sign} सूर्य से सोचें कि किसी मौजूदा निर्णय में क्या मायने रखता है। ${moon.sign} चंद्रमा से सोचें कि कौन सी दिनचर्या या सहयोग उस निर्णय को निभाने में मदद करेगा।`,
      `\n\nMotivation aur emotional support alag sochiye. ${sun.sign} Sun se ek current decision mein zaroori cheez pehchanein. ${moon.sign} Moon se woh routine ya support sochein jo aage badhne mein madad kare.`,
    ][i];
  }
  if (tool === "western" && scoped.includeAscendant && scoped.planets.includes("Sun") && scoped.planets.includes("Moon") && sun && moon && approach) {
    return [
      `

Read the three together: ${sun.sign} Sun is a lens for what feels worth pursuing, ${moon.sign} Moon for what helps you feel settled, and ${asc} Rising for how you enter unfamiliar situations. Think of a recent first meeting. Where did your way of ${approach} support what you wanted, and what would have helped you feel more at ease?`,
      `

तीनों को साथ देखें। ${sun.sign} सूर्य उद्देश्य पर, ${moon.sign} चंद्रमा भावनात्मक सहजता पर और ${asc} राइजिंग नई स्थिति में पहले कदम पर विचार का संकेत देते हैं। किसी हाल की पहली मुलाक़ात में देखें कि ${approach} के तरीके ने कहाँ मदद की और सहजता के लिए क्या चाहिए था।`,
      `

Teenon ko saath dekhein. ${sun.sign} Sun purpose par, ${moon.sign} Moon emotional comfort par aur ${asc} Rising nayi situation mein aapki shuruaat par sochne ka lens hai. Ek recent pehli mulaqat yaad karein. Kahan ${approach} ka tareeka kaam aaya aur kahan zyada comfort chahiye tha?`,
    ][i];
  }
  if ((tool === "d1" || tool === "d9") && scoped.topic === "overview" && !scoped.planets.length && moon && approach) {
    return tool === "d9" ? [
      `

Read ${asc} Navamsha lagna and its ${moon.sign} Moon as prompts for how commitments mature. Pick one commitment you want to sustain. When does ${approach} help, and what kind of support makes it easier to follow through?`,
      `

${asc} नवांश लग्न और उसके ${moon.sign} चंद्रमा से प्रतिबद्धताओं पर विचार करें। एक प्रतिबद्धता चुनें। उसे निभाने में ${approach} का तरीका और दूसरों का कौन सा सहयोग मदद करता है?`,
      `

${asc} Navamsha lagna aur ${moon.sign} Moon se commitments par sochiye. Ek commitment chunein. Use nibhane mein ${approach} ka tareeka aur kis tarah ka support madad karta hai?`,
    ][i] : [
      `

${asc} D1 lagna and ${moon.sign} Moon give two lenses for everyday choices. Recall a recent change of routine. When did ${approach} help you get started, and what helped you settle into the change?`,
      `

${asc} D1 लग्न और ${moon.sign} चंद्रमा से दिनचर्या के चुनावों पर विचार करें। किसी हालिया बदलाव में ${approach} से कहाँ मदद मिली और बदलाव के बाद सहज होने के लिए क्या उपयोगी रहा?`,
      `

${asc} D1 lagna aur ${moon.sign} Moon se roz ke decisions par sochiye. Ek recent routine change yaad karein. Kahan ${approach} se shuruaat mein madad mili, aur kis cheez se aap settle hue?`,
    ][i];
  }
  return "";
}

export function renderLocalTools(snapshot: PrivateKundaliChart, intent: InterpretationIntent,
  language: ConversationLanguage, worldLang?: WorldLanguage) {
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
  const unavailableBase = ["Unavailable in this consultant’s verified tools.", "इस सलाहकार के सत्यापित टूल में उपलब्ध नहीं है।",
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
        const focused = traitReading(tool, chart, intent.traitsFocus, i, western);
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
      value = ["Enter a valid transit date as YYYY-MM-DD.", "गोचर की तारीख YYYY-MM-DD में दें।",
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
    const house = ["house", "भाव", "bhav"][i];
    const p10 = careerChart.planets.filter((p) => p.house === 10).map((p) => `${planetLabel(p.planet)} (${p.sign})`);
    const p7_11 = careerChart.planets.filter((p) => p.house === 7 || p.house === 11).map((p) => `${planetLabel(p.planet)} (${house} ${p.house}, ${p.sign})`);
    const saturn = careerChart.planets.find((p) => p.planet === "Saturn");
    const mercury = careerChart.planets.find((p) => p.planet === "Mercury");
    const chartName = names[careerTool];
    const h10Text = p10.length ? p10.join(", ") : saturn ? `Saturn (${house} ${saturn.house}, ${saturn.sign})` : "—";
    const h711Text = p7_11.length ? p7_11.join(", ") : mercury ? `Mercury (${house} ${mercury.house}, ${mercury.sign})` : "—";
    comparisonNote = (intent.comparison === "job-vs-business" ? [
      `**Career comparison (structured roles vs. independent business)**\n- Structured service & public responsibility (10th house / Saturn): ${h10Text}\n- Independent trade, partnerships & gains (7th/11th houses / Mercury): ${h711Text}\nBoth paths remain open choices; weigh your practical skills and risk tolerance alongside these symbolic themes.`,
      `**करियर तुलना (नौकरी बनाम व्यवसाय)**\n- संरचित सेवा और कर्म (दशम भाव / शनि): ${h10Text}\n- स्वतंत्र व्यापार, साझेदारी और लाभ (सप्तम/एकादश भाव / बुध): ${h711Text}\nये केवल पारंपरिक संकेत हैं; व्यावहारिक कौशल और परिस्थिति के अनुसार निर्णय लें।`,
      `**Career comparison (job vs. business)**\n- Structured role & 10th house / Saturn: ${h10Text}\n- Independent business & 7th/11th houses / Mercury: ${h711Text}\nYeh symbolic themes hain — practical skills aur stability ke hisaab se decision lein.`,
    ][i] : [
      `**Career comparison**\n- 10th house / Saturn placement: ${h10Text}\n- Mercury / 7th–11th placement: ${h711Text}\nUse these verified placements to compare structured versus analytical/collaborative work styles without treating them as fixed outcomes.`,
      `**करियर तुलना**\n- दशम भाव / शनि: ${h10Text}\n- बुध / सप्तम-एकादश भाव: ${h711Text}\nइन सत्यापित स्थितियों का उपयोग कार्यशैली की तुलना के लिए करें।`,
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
  // A first career reading opens with what a consultant would say first, from the same verified facts shown below.
  const summary = !western && !worldLang && intent.topic === "career" && !(intent.topics && intent.topics.length > 1)
    && !intent.planets.length && !intent.field && !intent.comparison && !chartComparison && !intent.traitsFocus
    ? careerSummary(snapshot, i) : undefined;
  const body = (summary ? summary + "\n\n" : "") + (chartComparison ? chartComparison + "\n\n" : "") + (fieldNote ? fieldNote + "\n\n" : "") + comparisonNote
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
    "दोनों राशि चक्रों में अयनांश का अंतर होता है, इसलिए निरयन चार्ट में कोई ग्रह एक राशि पहले दिख सकता है। हर सूची अपनी अलग गणना से है और भाव भी अलग-अलग गिने गए हैं; हर स्थिति को उसकी अपनी पद्धति में पढ़ें।",
    "अनुपलब्ध: दोनों चार्ट सत्यापित नहीं हो सके।"],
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
