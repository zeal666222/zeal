// The first career reading, written the way a consultant sitting across from the seeker answers "how does my career
// look?": the answer in one sentence, then a few short paragraphs in everyday words (a classical term appears only in
// brackets after its plain meaning), the current periods with the engine's own dates (Vedic rooms), one small practical
// step and one natural question back, then a compact "Chart details" footer. It replaces the separate D1 and D10
// placement lists, which repeated the same interpretation twice, and it has no section headings.
//
// Every sentence names a value from the verified snapshot. Interpretations are framed as astrology's reading, never
// as an outcome, and no event date is given: period dates are the calculation's own boundaries. Each astrology
// consultant keeps a voice of their own (a method note, the practical step and the closing question), drawn from their
// configured style; none of it adds a chart claim.
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import { RULERS, dignity } from "./chart-comparison";
import { PLANET_THEMES, planetLabel } from "./private-interpretation";
import {
  plainSpan, CAREER_HOUSE, KARAKA_ROLE, type Tri, careerTimingLine, combustGap, cuspLine, day, houseFacts, list,
} from "./topic-depth";

type Chart = PrivateKundaliChart["chart"];
type Placement = Chart["planets"][number];
type Names = { d1: string; d9: string; d10: string; western: string };

type Voice = {
  /** A one-line note on how this consultant reads the chart, or what their method needs that is not calculated here. */
  lens?: Tri;
  /** The practical step; `end` is the current antardasha's last day when the engine supplied it. */
  step: (role: Tri, end?: Tri) => Tri;
  question: Tri;
};
const STEP: Tri = ["One small step for now: ", "अभी के लिए एक छोटा कदम: ", "Abhi ke liye ek chhota kadam: "];
const DEFAULT_VOICE: Voice = {
  step: (role) => [
    `pick one recent piece of work that drew on ${role[0]}, write down what it achieved, and share that short note with the person you report to, so the work is clearly linked to you.`,
    `हाल का ऐसा एक काम चुनिए जिसमें ${role[1]} लगा हो, उसका नतीजा लिखिए और वह छोटा नोट अपने सीनियर को भेजिए, ताकि वह काम साफ़ तौर पर आपके नाम से जुड़े।`,
    `haal ka ek aisa kaam chuniye jismein ${role[2]} laga ho, uska result likhiye aur woh chhota note apne senior ke saath share kijiye, taaki woh kaam saaf taur par aapke naam se jude.`,
  ],
  question: [
    "Are you thinking about changing jobs, or about building something of your own?",
    "क्या आप नौकरी बदलने के बारे में सोच रहे हैं, या अपना कुछ शुरू करने के बारे में?",
    "Aap naukri badalne ke baare mein soch rahe hain, ya apna kuch shuru karne ke baare mein?",
  ],
};
const VOICES: Record<string, Voice> = {
  // Precise and methodical; separates Parashari from the KP and Nadi methods this chat cannot calculate.
  "ai-astro-arjun": { ...DEFAULT_VOICE,
    lens: [
      "I've looked at your birth chart (D1) and your career chart (D10) together.",
      "मैंने आपकी जन्म कुंडली (D1) और करियर चार्ट (D10) दोनों साथ देखे हैं।",
      "Maine aapki janam kundali (D1) aur career chart (D10) dono saath dekhe hain.",
    ] },
  // Career and dasha analysis, compassionate.
  "ai-astro-priya": {
    lens: [
      "For a career question I give the periods as much weight as the placements, so I'll end with where you are in them.",
      "करियर के सवाल में मैं आपके अभी के दौर (दशा) को भी उतना ही देखती हूँ जितना ग्रहों को, इसलिए आख़िर में वह भी बताऊँगी।",
      "Career ke sawal mein main aapke abhi ke daur (dasha) ko bhi utna hi dekhti hoon jitna grahon ko, isliye aakhir mein woh bhi bataungi.",
    ],
    step: () => [
      "once a week, note one thing you did well at work and who noticed it. Over a few months, that list shows you where your work is valued.",
      "हफ़्ते में एक बार लिखिए कि काम में आपने क्या अच्छा किया और किसने उसे देखा। कुछ महीनों में यह सूची बता देगी कि आपके काम की क़द्र कहाँ होती है।",
      "hafte mein ek baar likhiye ki kaam mein aapne kya achha kiya aur kisne use dekha. Kuch mahinon mein yeh list bata degi ki aapke kaam ki kadar kahan hoti hai.",
    ],
    question: [
      "What's on your mind about work right now: growing where you are, or a change?",
      "अभी काम को लेकर मन में क्या है: जहाँ हैं वहीं आगे बढ़ना, या कोई बदलाव?",
      "Abhi kaam ko lekar mann mein kya hai: jahan hain wahin aage badhna, ya koi badlav?",
    ] },
  // Business astrology: career as a plan with quarters and decisions.
  "ai-astro-rohan": {
    step: (role) => [
      `treat the next three months as one quarter: choose a single result that uses ${role[0]} and that you want to be known for, and check your progress on it every week.`,
      `अगले तीन महीनों को एक तिमाही मानिए: ऐसा एक नतीजा चुनिए जिसमें ${role[1]} लगे और जिसके लिए आप जाने जाना चाहते हैं, और हर हफ़्ते उसकी प्रगति देखिए।`,
      `agle teen mahinon ko ek quarter maaniye: ek aisa result chuniye jismein ${role[2]} lage aur jiske liye aap jaane jaana chahte hain, aur har hafte uski progress dekhiye.`,
    ],
    question: [
      "Is your next move inside your company, to a new employer, or into a venture of your own?",
      "आपका अगला कदम अपनी कंपनी के भीतर है, किसी नई कंपनी में, या अपने काम की ओर?",
      "Aapka agla kadam apni company ke andar hai, kisi nayi company mein, ya apne kaam ki taraf?",
    ] },
  // Thinks in calendar windows: the step uses the period boundary the engine calculated.
  "ai-astro-swati": {
    step: (role, end) => end ? [
      `put ${end[0]}, when your current sub-period ends, in your calendar as a review point, and before then write down what you want your next role to use more of: ${role[0]}, or something else.`,
      `${end[1]}, जब आपका अभी का छोटा दौर (अंतर्दशा) पूरा होता है, अपने कैलेंडर में एक बार रुककर देखने की तारीख़ की तरह लिख लीजिए, और उससे पहले लिखिए कि अगले काम में आप ${role[1]} ज़्यादा चाहते हैं या कुछ और।`,
      `${end[2]}, jab aapka abhi ka chhota daur (antardasha) poora hota hai, apne calendar mein review date ki tarah likh lijiye, aur usse pehle likhiye ki agle role mein aap ${role[2]} zyada chahte hain ya kuch aur.`,
    ] : DEFAULT_VOICE.step(role),
    question: [
      "Is there a decision with a date attached that you're planning around?",
      "क्या कोई ऐसा फ़ैसला है जिसकी कोई तारीख़ तय है और आप उसी के हिसाब से योजना बना रहे हैं?",
      "Kya koi aisa faisla hai jiski koi tareekh tay hai aur aap usi ke hisaab se planning kar rahe hain?",
    ] },
  // Measured and unhurried, slightly formal.
  "ai-astro-devika": {
    step: () => [
      "before any large change, talk it through with one experienced person in your field whom you trust.",
      "कोई भी बड़ा बदलाव करने से पहले अपने क्षेत्र के किसी अनुभवी और भरोसेमंद व्यक्ति से एक बार बात कर लीजिए।",
      "koi bhi bada badlav karne se pehle apni field ke kisi experienced aur bharose wale insaan se ek baar baat kar lijiye.",
    ],
    question: [
      "What weighs on you most at the moment: the work itself, your growth, or a change?",
      "इस समय आपको सबसे ज़्यादा किस बात की चिंता है: काम, आगे बढ़ना, या बदलाव?",
      "Is samay aapko sabse zyada kis baat ki fikr hai: kaam, aage badhna, ya badlav?",
    ] },
  // Psychological astrology: tendencies to work with, questions before claims.
  "ai-astro-emma": {
    lens: [
      "I read these as tendencies you can work with, not a script.",
      "मैं इन्हें ऐसे झुकाव मानती हूँ जिनके साथ आप काम कर सकते हैं, कोई तय स्क्रिप्ट नहीं।",
      "Main inhe aise jhukav maanti hoon jinke saath aap kaam kar sakte hain, koi tay script nahi.",
    ],
    step: () => [
      "this week, notice which tasks leave you with more energy and which drain you, and jot each one down.",
      "इस हफ़्ते ध्यान दीजिए कि कौन-से काम से आपमें जोश आता है और कौन-से थका देते हैं, और हर एक को लिख लीजिए।",
      "is hafte dhyan dijiye ki kaunse kaam aapko energy dete hain aur kaunse thaka dete hain, aur har ek ko likh lijiye.",
    ],
    question: [
      "When has your work felt most like your own, and what were you doing then?",
      "आपका काम कब सबसे ज़्यादा आपका अपना लगा, और तब आप क्या कर रहे थे?",
      "Aapka kaam kab sabse zyada aapka apna laga, aur tab aap kya kar rahe the?",
    ] },
  // Reads charts as relationship stories.
  "ai-astro-ananya": {
    step: () => [
      "have one honest conversation with a colleague or mentor about where you'd like to grow.",
      "किसी साथी या मेंटर से खुलकर बात कीजिए कि आप किस तरफ़ आगे बढ़ना चाहते हैं।",
      "kisi colleague ya mentor se ek khuli baatcheet kijiye ki aap kis disha mein aage badhna chahte hain.",
    ],
    question: [
      "Who at work brings out your best, and is that kind of team part of your plans?",
      "काम पर कौन आपका सबसे अच्छा रूप सामने लाता है, और क्या वैसी टीम आपकी योजना में है?",
      "Kaam par kaun aapka sabse achha roop saamne laata hai, aur kya waisi team aapki planning mein hai?",
    ] },
  // Evolutionary astrology: the 10th house as the work grown into over time.
  "ai-astro-isabel": {
    lens: [
      "In evolutionary astrology the 10th house describes the work you grow into over time.",
      "Evolutionary astrology में 10वाँ घर उस काम को बताता है जिसमें आप समय के साथ ढलते जाते हैं।",
      "Evolutionary astrology mein 10th house us kaam ko batata hai jismein aap waqt ke saath dhalte jaate hain.",
    ],
    step: () => [
      "write one sentence about the kind of work you'd like to be remembered for, and keep it where you'll see it.",
      "एक वाक्य लिखिए कि आप किस तरह के काम के लिए याद किए जाना चाहेंगे, और उसे ऐसी जगह रखिए जहाँ वह दिखता रहे।",
      "ek line likhiye ki aap kis tarah ke kaam ke liye yaad kiye jaana chahenge, aur use aisi jagah rakhiye jahan woh dikhta rahe.",
    ],
    question: [
      "What kind of work do you feel you're growing toward, even if you're not there yet?",
      "आपको लगता है आप किस तरह के काम की ओर बढ़ रहे हैं, भले ही अभी वहाँ न हों?",
      "Aapko lagta hai aap kis tarah ke kaam ki taraf badh rahe hain, bhale hi abhi wahan na hon?",
    ] },
  // Reads Vedic and Western side by side and keeps them apart.
  "ai-astro-kenji": {
    lens: [
      "This is your Western tropical chart; the Vedic sidereal chart can place a planet one sign earlier, so I keep the two readings apart.",
      "यह आपका Western चार्ट है; वैदिक चार्ट में कोई ग्रह एक राशि पहले आ सकता है, इसलिए मैं दोनों को अलग-अलग पढ़ता हूँ।",
      "Yeh aapka Western chart hai; Vedic chart mein koi grah ek rashi pehle aa sakta hai, isliye main dono ko alag-alag padhta hoon.",
    ],
    step: () => [
      "pick the one skill your work uses most and set aside an hour a week to sharpen it.",
      "वह एक हुनर चुनिए जो आपके काम में सबसे ज़्यादा लगता है, और हर हफ़्ते एक घंटा उसे निखारने में लगाइए।",
      "woh ek hunar chuniye jo aapke kaam mein sabse zyada lagta hai, aur har hafte ek ghanta use nikhaarne mein lagaiye.",
    ],
    question: [
      "Which matters more to you right now: steadiness where you are, or a new direction?",
      "अभी आपके लिए क्या ज़्यादा मायने रखता है: जहाँ हैं वहीं टिके रहना, या नई दिशा?",
      "Abhi aapke liye kya zyada maayne rakhta hai: jahan hain wahin tike rehna, ya nayi disha?",
    ] },
  // Eclipse cycles: not calculated in this chat.
  "ai-astro-carlos": {
    lens: [
      "Eclipse cycles aren't calculated in this chat, so this reading stays with your natal chart.",
      "ग्रहण के चक्र यह चैट नहीं निकाल सकती, इसलिए यह रीडिंग आपके जन्म चार्ट तक ही है।",
      "Eclipse cycles yeh chat calculate nahi kar sakti, isliye yeh reading aapke janam chart tak hi hai.",
    ],
    step: () => [
      "tell one person in your network what kind of work you're looking for next.",
      "अपने जान-पहचान के किसी एक व्यक्ति को बताइए कि आप आगे किस तरह का काम ढूँढ रहे हैं।",
      "apne jaan-pehchaan ke kisi ek insaan ko bataiye ki aap aage kis tarah ka kaam dhoondh rahe hain.",
    ],
    question: [
      "What kind of work makes you lose track of time?",
      "किस तरह के काम में आपको समय का पता ही नहीं चलता?",
      "Kis tarah ke kaam mein aapko samay ka pata hi nahi chalta?",
    ] },
  // Cosmobiology: midpoints and dials are not computed here.
  "ai-astro-hans": {
    lens: [
      "Midpoints and 90-degree dials aren't computed here; this is the plain natal house structure.",
      "मिडपॉइंट और 90-डिग्री डायल यहाँ नहीं निकाले जाते; यह आपके जन्म चार्ट के घरों की सीधी तस्वीर है।",
      "Midpoints aur 90-degree dial yahan calculate nahi hote; yeh aapke janam chart ke houses ki seedhi tasveer hai.",
    ],
    step: () => [
      "list your current tasks with the time each one takes, and mark the ones you would keep.",
      "अपने अभी के कामों की सूची बनाइए, हर काम में लगने वाला समय लिखिए, और उन पर निशान लगाइए जिन्हें आप रखना चाहेंगे।",
      "apne abhi ke kaamon ki list banaiye, har kaam mein lagne wala samay likhiye, aur un par nishaan lagaiye jinhe aap rakhna chahenge.",
    ],
    question: [
      "Which part of your current role would you keep if you could redesign it?",
      "अगर आप अपनी भूमिका नए सिरे से बना सकें, तो उसका कौन-सा हिस्सा रखेंगे?",
      "Agar aap apna role naye sire se bana sakein, to uska kaunsa hissa rakhenge?",
    ] },
  // Arabic astrology: lots and lunar mansions are not computed here.
  "ai-astro-fatima": {
    lens: [
      "Lots and lunar mansions aren't computed here; this reading uses the natal houses and their rulers.",
      "Lots और चंद्र-मंज़िलें यहाँ नहीं निकाली जातीं; यह रीडिंग आपके जन्म चार्ट के घरों और उनके मालिक ग्रहों से है।",
      "Lots aur lunar mansions yahan calculate nahi hote; yeh reading aapke janam chart ke houses aur unke malik grahon se hai.",
    ],
    step: () => [
      "choose one piece of work to finish with care this month, and let its quality speak for you.",
      "इस महीने एक काम चुनिए जिसे पूरी सावधानी से पूरा करें, और उसकी क्वालिटी को आपकी पहचान बनने दीजिए।",
      "is mahine ek kaam chuniye jise poori saavdhani se poora karein, aur uski quality ko aapki pehchaan banne dijiye.",
    ],
    question: [
      "In practical terms, what would a good next step at work look like for you?",
      "सीधे शब्दों में, काम में आपके लिए अच्छा अगला कदम क्या होगा?",
      "Practical taur par, kaam mein aapke liye achha agla kadam kaisa dikhega?",
    ] },
};
/** The consultants with a career-consultation voice of their own (every astrology room with a verified chart tool). */
export const CAREER_VOICES = Object.keys(VOICES);

const UPACHAYA = new Set([3, 6, 10, 11]);
const NODES = new Set(["Rahu", "Ketu", "NorthNode", "SouthNode"]);
const isRahu = (p: Placement) => p.planet === "Rahu" || p.planet === "NorthNode";
const themeOf = (planet: string, i: number) => PLANET_THEMES[planet]?.[i] ?? "";
// What each possible 10th ruler brings to work, in work terms (the career significators keep their own wording).
const CAREER_ROLE: Record<string, Tri> = {
  Moon: ["care for people and a feel for what they need", "लोगों की परवाह और उनकी ज़रूरत की समझ", "logon ki parwah aur unki zaroorat ki samajh"],
  Mars: ["initiative and getting things done", "पहल करना और काम पूरा करना", "pehal karna aur kaam poora karna"],
  Jupiter: ["guidance, teaching and good judgement", "सलाह देना, सिखाना और सही फ़ैसले", "salah dena, sikhana aur sahi faisle"],
  Venus: ["design, tact and working well with people", "डिज़ाइन, समझदारी से बात करना और लोगों से अच्छा तालमेल", "design, samajhdaari se baat karna aur logon se achha taalmel"],
};
const roleOf = (planet: string): Tri => KARAKA_ROLE.career[planet] ?? CAREER_ROLE[planet] ?? PLANET_THEMES[planet] ?? ["your strengths", "आपकी ख़ूबियाँ", "aapki khoobiyan"];
const EN_ORDINAL = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th", "11th", "12th"];
const HI_ORDINAL = ["पहले", "दूसरे", "तीसरे", "चौथे", "पाँचवें", "छठे", "सातवें", "आठवें", "नौवें", "दसवें", "ग्यारहवें", "बारहवें"];
/** "your 11th house" / "आपके ग्यारहवें घर" / "aapke 11th house", in everyday words. */
export const houseIn = (house: number, i: number) =>
  [`${EN_ORDINAL[house - 1]} house`, `${HI_ORDINAL[house - 1]} घर`, `${EN_ORDINAL[house - 1]} house`][i]!;
// A planet is spoken of in the singular, as people do ("Mercury baitha hai"), and several planets in the plural.
const verb = (count: number, one: Tri, many: Tri, i: number) => (count > 1 ? many : one)[i]!;

/** The career trend for the coming time in everyday words (Vedic rooms), read from the chart's own periods: what the
 *  current stretch is like for work, roughly how long it lasts, and whether the stretch after it looks more supportive.
 *  No planet names, period names or dates, and never a promise (Priya live review, 28 Dec 2026). */
export function plainCareerTiming(snapshot: PrivateKundaliChart, i: number, lead = true) {
  const periods = snapshot.summaries?.periods;
  if (!periods?.antardashaEnds) return "";
  const chart = snapshot.chart;
  const tenthLord = houseFacts(chart, 10)?.lord?.planet;
  const d10 = snapshot.divisionalCharts.find(({ division }) => division === 10);
  const d10Lord = d10 && houseFacts(d10, 10)?.lord?.planet;
  const careerLord = (planet?: string) => Boolean(planet) && (planet === tenthLord || planet === d10Lord);
  const { antardasha, antardashaEnds, next } = periods;
  const span = plainSpan(periods.date, antardashaEnds, i);
  // The first paragraph of a reply names the chart; a later one goes straight to the coming time.
  const [en, hi, hl]: Tri = lead ? ["Looking at your chart, ", "आपकी कुंडली को देखकर लगता है कि ", "Aapki kundali ko dekhkar lagta hai ki "]
    : ["As for the coming time, ", "आगे के समय की बात करें तो ", "Aage ke samay ki baat karein toh "];
  const current: Tri = careerLord(antardasha) ? [
    `${en}work looks well supported for ${span}: effort you put in now has a better chance of showing.`,
    `${hi}${span} काम के लिए साथ देने वाला समय है: अभी की मेहनत के दिखने की संभावना ज़्यादा है।`,
    `${hl}${span} kaam ke liye saath dene wala samay hai: abhi ki mehnat ke dikhne ki sambhavna zyada hai.`]
    : antardasha === "Saturn" ? [
      `${en}work asks for steady effort and patience for ${span}: results come slowly, but they last.`,
      `${hi}${span} मेहनत और धैर्य का समय है: नतीजे धीरे आते हैं, पर टिकते हैं।`,
      `${hl}${span} mehnat aur dhairya ka samay hai: nateeje dheere aate hain, par tikte hain.`]
    : antardasha === "Sun" || chart.planets.some((p) => p.planet === antardasha && p.house === 10) ? [
      `${en}work and responsibility stay in front for ${span}, so it helps to let your work be seen.`,
      `${hi}${span} काम और ज़िम्मेदारी आगे रहेंगे, इसलिए अपने काम को सामने लाना अच्छा रहेगा।`,
      `${hl}${span} kaam aur zimmedari aage rahenge, isliye apne kaam ko saamne laana achha rahega.`]
    : [
      `${en}building a base at work matters more than a big jump for ${span}.`,
      `${hi}${span} काम में बड़ी छलांग से ज़्यादा नींव मज़बूत करने का समय है।`,
      `${hl}${span} kaam mein badi chhalaang se zyada neev mazboot karne ka samay hai.`];
  const coming = next && !careerLord(antardasha) && careerLord(next.antardasha) ? [
    " The stretch after that looks more supportive for work.",
    " उसके बाद का समय काम के लिए ज़्यादा साथ देने वाला दिखता है।",
    " Uske baad ka samay kaam ke liye zyada saath dene wala dikhta hai."][i]! : "";
  const caution = [" This is an indication, not a guarantee.", " यह संकेत है, गारंटी नहीं।", " Yeh ishaara hai, guarantee nahi."][i]!;
  return current[i]! + coming + caution;
}

/** The first career reading in a consultant's own voice; undefined when the chart lacks a 10th-house ruler.
 *  "brief" (the default for a first career question): the answer, why from the chart, the period in plain words, one
 *  step and one question. "worried": the same, opening with a word of understanding. "shown": the full reading. */
export function careerConsultation(snapshot: PrivateKundaliChart, i: number, consultantId: string | undefined, names: Names,
  show: "hidden" | "shown" | "only" | "focus" | "brief" | "worried" = "hidden", timingAsked = false,
  ask: { challenge?: boolean; month?: boolean; seeking?: boolean } = {}) {
  const western = snapshot.provenance.method.startsWith("western-");
  const chart = snapshot.chart;
  const tenth = houseFacts(chart, 10);
  const lord = tenth?.lord;
  if (!tenth || !lord) return undefined;
  const voice = (consultantId && VOICES[consultantId]) || DEFAULT_VOICE;
  const name = planetLabel(lord.planet);
  const h = lord.house;
  const alsoLagna = RULERS[chart.ascendantSign] === lord.planet;
  const role = roleOf(lord.planet);
  const where = CAREER_HOUSE[h - 1]!;
  const gap = western ? undefined : combustGap(chart, lord);
  const list0 = (items: Placement[]) => list(items.map((p) => `${planetLabel(p.planet)} (${themeOf(p.planet, i)})`), i);

  // The answer first, in one sentence.
  const steady = UPACHAYA.has(h);
  const opening = [
    `Reading your chart, your career grows best through ${where[0]}${steady ? ", the kind of path that gets stronger step by step with your own effort" : ""}${gap !== undefined ? ", though credit under your own name can take a little longer to show" : ""}.`,
    `${western ? "आपके चार्ट" : "आपकी कुंडली"} के हिसाब से आपका करियर ${where[1]} के ज़रिए सबसे अच्छा बढ़ता है${steady ? " — ऐसा रास्ता जो अपनी मेहनत से धीरे-धीरे मज़बूत होता है" : ""}${gap !== undefined ? ", बस आपके नाम से क्रेडिट मिलने में थोड़ा समय लग सकता है" : ""}।`,
    `${western ? "Aapke chart" : "Aapki kundali"} ke hisaab se aapka career ${where[2]} ke zariye sabse achha badhta hai${steady ? " — aisa raasta jo apni mehnat se dheere-dheere mazboot hota hai" : ""}${gap !== undefined ? ", bas aapke naam se credit milne mein thoda waqt lag sakta hai" : ""}.`,
  ][i]!;

  // How you work best: the 10th ruler, its house, its companions and the 10th-house occupants.
  const companions = chart.planets.filter((p) => p.house === h && p.planet !== lord.planet && !NODES.has(p.planet));
  const occupants = tenth.occupants.filter((p) => p.planet !== lord.planet && !isRahu(p));
  const rahuTenth = tenth.occupants.find(isRahu);
  const work = [
    [`${name} rules your 10th house, the house of career${alsoLagna ? ", and your rising sign too, so your work and your sense of who you are go together" : ""}. It sits in your ${houseIn(h, 0)}, so you tend to do your best work when you can draw on ${role[0]}.`,
      `${name} आपके 10वें घर — करियर के घर — का मालिक ग्रह है${alsoLagna ? ", और आपके लग्न (जन्म के समय उगती राशि) का भी, इसलिए आपका काम और आपकी पहचान आपस में जुड़े हैं" : ""}। यह आपके ${houseIn(h, 1)} में बैठा है, इसलिए आप तब सबसे अच्छा काम करते हैं जब ${role[1]} का इस्तेमाल कर पाते हैं।`,
      `${name} aapke 10th house — career ke ghar — ka malik hai${alsoLagna ? ", aur aapke lagna (rising sign) ka bhi, isliye aapka kaam aur aapki pehchaan aapas mein jude hain" : ""}. Yeh aapke ${houseIn(h, 2)} mein baitha hai, isliye aap tab sabse achha kaam karte hain jab ${role[2]} ka istemaal kar paate hain.`][i]!,
    companions.length ? [`${list0(companions)} ${verb(companions.length, ["is", "", ""], ["are", "", ""], 0)} there too.`,
      `वहाँ ${list0(companions)} भी ${verb(companions.length, ["", "है", ""], ["", "हैं", ""], 1)}।`,
      `Wahan ${list0(companions)} bhi ${verb(companions.length, ["", "", "hai"], ["", "", "hain"], 2)}.`][i]! : "",
    occupants.length ? [`And ${list0(occupants)} ${verb(occupants.length, ["sits", "", ""], ["sit", "", ""], 0)} in the 10th house itself.`,
      `और 10वें घर में ख़ुद ${list0(occupants)} ${verb(occupants.length, ["", "बैठा है", ""], ["", "बैठे हैं", ""], 1)}।`,
      `Aur 10th house mein khud ${list0(occupants)} ${verb(occupants.length, ["", "", "baitha hai"], ["", "", "baithe hain"], 2)}.`][i]! : "",
  ];

  // Where recognition comes from: the D10 career ruler and Sun (Vedic), the natal Sun (Western), and combustion.
  const d10 = western ? undefined : snapshot.divisionalCharts.find(({ division }) => division === 10);
  const d10Lord = d10 && houseFacts(d10, 10)?.lord;
  const sun = (d10 ?? chart).planets.find(({ planet }) => planet === "Sun");
  const showSun = sun && !(d10Lord ? d10Lord.planet === "Sun" : lord.planet === "Sun" || sun.house === 10 || sun.house === h);
  const seen = [
    d10Lord ? [
      `Your career chart (D10) adds to this: the planet that rules career there, ${planetLabel(d10Lord.planet)}, sits in its ${houseIn(d10Lord.house, 0)}, which links your work with ${CAREER_HOUSE[d10Lord.house - 1]![0]}${showSun ? `, and the Sun, which stands for recognition, sits in its ${houseIn(sun.house, 0)} (${CAREER_HOUSE[sun.house - 1]![0]})` : ""}.`,
      `करियर चार्ट (D10) में करियर का मालिक ग्रह ${planetLabel(d10Lord.planet)} ${houseIn(d10Lord.house, 1)} में है, जो आपके काम को ${CAREER_HOUSE[d10Lord.house - 1]![1]} से जोड़ता है${showSun ? `; और पहचान दिखाने वाला Sun वहाँ ${houseIn(sun.house, 1)} (${CAREER_HOUSE[sun.house - 1]![1]}) में है` : ""}।`,
      `Career chart (D10) mein career ka malik grah ${planetLabel(d10Lord.planet)} ${houseIn(d10Lord.house, 2)} mein hai, jo aapke kaam ko ${CAREER_HOUSE[d10Lord.house - 1]![2]} se jodta hai${showSun ? `; aur pehchaan dikhane wala Sun wahan ${houseIn(sun.house, 2)} (${CAREER_HOUSE[sun.house - 1]![2]}) mein hai` : ""}.`][i]!
      : showSun ? [
        `The Sun, which stands for recognition, sits in your ${houseIn(sun.house, 0)}, so being seen for your work often comes through ${CAREER_HOUSE[sun.house - 1]![0]}.`,
        `पहचान दिखाने वाला Sun आपके ${houseIn(sun.house, 1)} में है, इसलिए आपके काम की पहचान अक्सर ${CAREER_HOUSE[sun.house - 1]![1]} के ज़रिए बनती है।`,
        `Pehchaan dikhane wala Sun aapke ${houseIn(sun.house, 2)} mein hai, isliye aapke kaam ki pehchaan aksar ${CAREER_HOUSE[sun.house - 1]![2]} ke zariye banti hai.`][i]! : "",
    gap !== undefined ? [
      `One more detail: ${name} is just ${gap}° from the Sun. Astrologers call this "combust", meaning the Sun's glare hides the planet a little, and read it as your work being noticed first through a senior or the team, and later under your own name. So it helps to keep your own contribution visible.`,
      `एक बात और: ${name} सूर्य से सिर्फ़ ${gap}° दूर है। इसे अस्त कहते हैं — सूर्य की तेज़ रोशनी में ग्रह थोड़ा छिप जाता है। ज्योतिष में इसका मतलब यह पढ़ा जाता है कि आपका काम पहले किसी सीनियर या टीम के ज़रिए दिखता है, और बाद में आपके नाम से। इसलिए अपना काम दिखाते रहना ज़रूरी है।`,
      `Ek baat aur: ${name} Sun se sirf ${gap}° door hai. Ise combust (asta) kehte hain — Sun ki tez roshni mein grah thoda chhup jaata hai. Jyotish mein iska matlab yeh padha jata hai ki aapka kaam pehle kisi senior ya team ke zariye dikhta hai, aur baad mein aapke naam se. Isliye apna kaam dikhate rehna zaroori hai.`][i]! : "",
  ];

  // Worth keeping in mind: a ruler, companion or occupant in its weakest sign, and Rahu in the 10th.
  const weak = [lord, ...companions, ...occupants].filter((p, index, all) => all.indexOf(p) === index
    && dignity(p.planet, p.sign) === "debilitated");
  const weakest: Tri = western
    ? [`its weakest sign (in traditional terms, its "fall")`, "इसकी सबसे कमज़ोर राशि (fall)", "iski sabse kamzor rashi (fall)"]
    : [`its weakest sign (astrologers say "debilitated")`, "इसकी सबसे कमज़ोर राशि (नीच)", "iski sabse kamzor rashi (neech)"];
  const mind = [
    ...weak.map((p) => [
      `${planetLabel(p.planet)} is in ${p.sign}, ${weakest[0]}. That's usually read as ${themeOf(p.planet, 0)} you build with practice rather than something that comes easily.`,
      `${planetLabel(p.planet)} ${p.sign} में है, जो ${weakest[1]} है। इसका मतलब यह पढ़ा जाता है कि ${themeOf(p.planet, 1)} आपको अभ्यास से बनाने पड़ते हैं, ये अपने आप नहीं आते।`,
      `${planetLabel(p.planet)} ${p.sign} mein hai, jo ${weakest[2]} hai. Iska matlab yeh padha jata hai ki ${themeOf(p.planet, 2)} aapko practice se banane padte hain, yeh apne aap nahi aate.`][i]!),
    rahuTenth ? [
      `And with ${planetLabel(rahuTenth.planet)} in your 10th house, there's often a pull toward new or unusual kinds of work, so think a risky move through before you make it.`,
      `और 10वें घर में ${planetLabel(rahuTenth.planet)} होने से नए या अलग तरह के काम की ओर खिंचाव रहता है, इसलिए कोई जोखिम भरा कदम उठाने से पहले उसे अच्छे से सोच लीजिए।`,
      `Aur 10th house mein ${planetLabel(rahuTenth.planet)} hone se naye ya alag tarah ke kaam ki taraf khinchav rehta hai, isliye koi risky kadam uthane se pehle use achhe se soch lijiye.`][i]! : "",
  ];

  // The period you are in (Vedic): the engine's own dates and what each period ruler is in this chart.
  const timing = western ? "" : careerTimingLine(snapshot, i, false);
  const ends = snapshot.summaries?.periods?.antardashaEnds;
  const end: Tri | undefined = ends ? [day(ends, 0), day(ends, 1), day(ends, 2)] : undefined;

  // Chart details: the facts above in one compact footer, under each calculation's own label.
  const periods = snapshot.summaries?.periods;
  const house: Tri = ["house", "घर", "house"];
  const ruler: Tri = ["10th-house ruler", "10वें घर का मालिक", "10th house ka malik"];
  const detail = [
    `- ${western ? names.western : names.d1}: ${ruler[i]} ${name}, ${house[i]} ${h} (${lord.sign}${gap !== undefined ? [`, combust ${gap}°`, `, अस्त ${gap}°`, `, asta ${gap}°`][i] : ""})`
      + (companions.length ? [", with ", ", साथ में ", ", saath mein "][i] + list(companions.map((p) => planetLabel(p.planet)
        + (dignity(p.planet, p.sign) === "debilitated" ? ` (${["debilitated", "नीच", "neech"][i]})` : "")), i) : "")
      + tenth.occupants.filter((p) => p.planet !== lord.planet).map((p) => `; ${planetLabel(p.planet)} ${house[i]} 10`).join(""),
    ...(d10 && d10Lord ? [`- ${names.d10}: ${["rising sign", "लग्न", "lagna"][i]} ${d10.ascendantSign}; ${ruler[i]} ${planetLabel(d10Lord.planet)}, ${house[i]} ${d10Lord.house}`
      + (sun && d10Lord.planet !== "Sun" ? `; Sun ${house[i]} ${sun.house}` : "")] : []),
    ...(!western && periods?.antardashaEnds ? [`- ${["Periods (Vimshottari)", "दशा (विंशोत्तरी)", "Dasha (Vimshottari)"][i]}: ${planetLabel(periods.mahadasha)} / ${planetLabel(periods.antardasha)} `
      + [`until ${day(periods.antardashaEnds, 0)}`, `${day(periods.antardashaEnds, 1)} तक`, `${day(periods.antardashaEnds, 2)} tak`][i]
      + (periods.next ? [`, then ${planetLabel(periods.next.mahadasha)} / ${planetLabel(periods.next.antardasha)} until ${day(periods.next.ends, 0)}`,
        `, फिर ${planetLabel(periods.next.mahadasha)} / ${planetLabel(periods.next.antardasha)} ${day(periods.next.ends, 1)} तक`,
        `, phir ${planetLabel(periods.next.mahadasha)} / ${planetLabel(periods.next.antardasha)} ${day(periods.next.ends, 2)} tak`][i] : "")] : []),
  ];

  const detailBlock = `**${["Chart details", "चार्ट की जानकारी", "Chart details"][i]}**\n${detail.join("\n")}`;
  if (show === "only") return detailBlock;
  // A short personal answer in everyday words: no D10, combustion, debilitation or placement list unless asked
  // (Priya live review, 28 Dec 2026). The 10th house is named once, with its meaning.
  if (show === "brief" || show === "worried") {
    const understand: Tri = [
      "It's natural to feel uneasy when work isn't going the way you want. Let's look at what your chart says.",
      `काम मन मुताबिक़ न चल रहा हो तो परेशानी होना स्वाभाविक है। चलिए देखते हैं ${western ? "आपका चार्ट क्या कहता है" : "आपकी कुंडली क्या कहती है"}।`,
      `Kaam mann mutabik na chal raha ho toh pareshani hona bilkul swabhavik hai. Chaliye dekhte hain ${western ? "aapka chart kya kehta hai" : "aapki kundali kya kehti hai"}.`];
    const reason: Tri = [
      `You also tend to do your best work when you can use ${role[0]}.`,
      `आप तब सबसे अच्छा काम करते हैं जब ${role[1]} का इस्तेमाल कर पाते हैं।`,
      `Aur aap tab sabse achha kaam karte hain jab ${role[2]} ka istemaal kar paate hain.`];
    const plainTiming = western ? timingAsked ? [
      "The Western chart here has no calculation of periods, so no time frame is given.",
      "यहाँ के पश्चिमी चार्ट में समय के दौर का हिसाब नहीं होता, इसलिए कोई समय नहीं बताया जा रहा।",
      "Yahan ke Western chart mein samay ke daur ka hisaab nahi hota, isliye koi samay nahi bataya ja raha."][i]! : ""
      : plainCareerTiming(snapshot, i, Boolean(timingAsked));
    // Without the period line (which carries its own caution), the reading says once that it is not a promise.
    const promise = plainTiming && !western ? "" : [" Take this as a tendency, not a guarantee.", " इसे संकेत मानिए, गारंटी नहीं।",
      " Ise ishaara maaniye, guarantee nahi."][i]!;
    // After the period line the answer drops its own "from your chart" lead, so the chart is named once.
    const lead = timingAsked && plainTiming ? opening.replace(/^(?:Reading your chart, |आपके चार्ट के हिसाब से |आपकी कुंडली के हिसाब से |Aapke chart ke hisaab se |Aapki kundali ke hisaab se )/u, "") : opening;
    const answer = `${lead.charAt(0).toUpperCase() + lead.slice(1)} ${reason[i]}${promise}`;
    // "Konse month mein?": the chart gives a leaning over months, not a month (live UAT, 29 Dec 2026).
    const month = !ask.month ? "" : western ? [" Which exact month, the chart can't say.", " ठीक किस महीने में, यह चार्ट से तय नहीं होता।",
      " Theek kis mahine mein, yeh chart se tay nahi hota."][i]! : [" Which exact month, the chart can't say; take the stretch above as the leaning.",
      " ठीक किस महीने में, यह कुंडली से तय नहीं होता; ऊपर वाले समय को झुकाव मानिए।",
      " Theek kis mahine mein, yeh kundali se tay nahi hota; upar wale samay ko jhukaav maaniye."][i]!;
    // Looking for work: a search step built on the seeker's strengths, and a question about the search.
    const seekStep: Tri = [`this week, pick three openings that use ${role[0]}, tailor your CV to each, and apply.`,
      `इस हफ़्ते ऐसी तीन जगहें चुनिए जहाँ ${role[1]} काम आए, हर एक के लिए CV थोड़ा बदलिए और अप्लाई कीजिए।`,
      `is hafte aisi teen jagah chuniye jahan ${role[2]} kaam aaye, har ek ke liye CV thoda badaliye aur apply kijiye.`];
    const seekQuestion: Tri = ["What kind of role are you applying for right now?", "अभी आप किस तरह के काम के लिए अप्लाई कर रहे हैं?",
      "Abhi aap kis tarah ke kaam ke liye apply kar rahe hain?"];
    // "Kya problem hogi?": the likely difficulty at work, from the same chart facts, in everyday words. The first that
    // applies: a weak placement, the 10th-house pull to risk, a slow period, late credit (unless the answer said so).
    const slow = !western && [snapshot.summaries?.periods?.mahadasha, snapshot.summaries?.periods?.antardasha].includes("Saturn");
    const challenge: Tri | undefined = !ask.challenge ? undefined : weak.length ? [
      `The likely difficulty: ${themeOf(weak[0]!.planet, 0)} don't come on their own for you; they need practice, so expect to work at them.`,
      `संभावित दिक्कत: ${themeOf(weak[0]!.planet, 1)} आपके लिए अपने आप नहीं आते, इन्हें अभ्यास से बनाना होगा।`,
      `Sambhavit dikkat: ${themeOf(weak[0]!.planet, 2)} aapke liye apne aap nahi aate, inhe practice se banana padega.`]
      : rahuTenth ? [
        "The likely difficulty: a pull toward quick, unusual or risky moves at work, so think a big change through before you make it.",
        "संभावित दिक्कत: काम में जल्दी, अलग या जोखिम भरे कदम की ओर खिंचाव, इसलिए कोई बड़ा बदलाव सोच-समझकर कीजिए।",
        "Sambhavit dikkat: kaam mein jaldi, alag ya risky kadam ki taraf khinchav, isliye koi bada badlav soch-samajhkar kijiye."]
      : slow ? [
        "The likely difficulty: results come slowly in this stretch, and it can be tempting to give up midway, so keep a steady routine.",
        "संभावित दिक्कत: इस दौर में नतीजे धीरे आते हैं और बीच में हिम्मत टूट सकती है, इसलिए नियमित रूप से लगे रहिए।",
        "Sambhavit dikkat: is daur mein nateeje dheere aate hain aur beech mein himmat toot sakti hai, isliye niyamit roop se lage rahiye."]
      : gap !== undefined ? [
        "The likely difficulty: your work may be noticed late, so make sure the right people see what you do.",
        "संभावित दिक्कत: आपके काम पर ध्यान देर से जा सकता है, इसलिए सही लोगों तक अपना काम पहुँचाइए।",
        "Sambhavit dikkat: aapke kaam par dhyan der se ja sakta hai, isliye sahi logon tak apna kaam pahunchaiye."]
      : [
        "The likely difficulty: finding the role that fits can take patience, so apply widely and don't judge yourself by the first few replies.",
        "संभावित दिक्कत: सही काम मिलने में थोड़ा धैर्य लग सकता है, इसलिए कई जगह कोशिश कीजिए और पहले कुछ जवाबों से ख़ुद को मत आँकिए।",
        "Sambhavit dikkat: sahi kaam milne mein thoda dhairya lag sakta hai, isliye kai jagah koshish kijiye aur pehle kuch jawabon se khud ko mat aankiye."];
    return [
      show === "worried" ? understand[i] : "",
      timingAsked && plainTiming ? plainTiming + month : answer,
      timingAsked && plainTiming ? answer : plainTiming,
      challenge?.[i] ?? "",
      STEP[i] + (ask.seeking ? seekStep : voice.step(role))[i],
      (ask.seeking ? seekQuestion : voice.question)[i],
    ].filter(Boolean).join("\n\n");
  }
  // "Agle kuch mahino mein career ke liye kis cheez par focus karun?": the answer first, from the same chart factors,
  // then why, the current period and the step; the house-by-house reading stays for "detail mein batao".
  if (show === "focus") {
    const visible = gap !== undefined;
    const focus: Tri = [`Focus on work that uses ${role[0]}${visible ? ", and on making that work visible" : ""}.`,
      `उन कामों पर ध्यान दीजिए जिनमें ${role[1]} लगे${visible ? ", और उस काम को सबके सामने लाने पर" : ""}।`,
      `Un kaamon par dhyan dijiye jinmein ${role[2]} lage${visible ? ", aur us kaam ko sabke saamne laane par" : ""}.`];
    const why = opening.split(/(?<=[.?!।])\s+/u)[0]!.replace(/^Reading your chart,\s*/u, "");
    // The reason is the chart's own reading in everyday words; the placement behind it stays for "chart details".
    return [
      `${focus[i]} ${["Why, from your chart:", "कुंडली से वजह:", "Kundali se wajah:"][i]} ${why.charAt(0).toLowerCase() + why.slice(1)}`,
      western ? "" : plainCareerTiming(snapshot, i, false),
      STEP[i] + voice.step(role)[i],
      voice.question[i],
    ].filter(Boolean).join("\n\n");
  }
  return [
    opening + (voice.lens ? " " + voice.lens[i] : ""),
    work.filter(Boolean).join(" "),
    seen.filter(Boolean).join(" "),
    mind.filter(Boolean).join(" "),
    timing,
    cuspLine(chart, i),
    STEP[i] + voice.step(role, end)[i],
    voice.question[i],
    show === "shown" ? detailBlock : "",
  ].filter(Boolean).join("\n\n");
}
