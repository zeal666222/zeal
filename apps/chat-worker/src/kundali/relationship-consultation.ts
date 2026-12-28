// "Meri shaadi aur rishton ke baare mein kundli kya kehti hai?": a first relationship question answered as one short
// consultation from the verified chart. Before (offline audit, 26 Dec 2026) every astrologer answered it with a
// house list ("House 7 (partnership and reciprocity) — Pisces; ruler … planets in it: no planets") that named houses
// without saying what they suggest. Here the combinations are read: the partnership house's ruler and where it sits,
// Venus (affection) and its strength, planets in the partnership house, in Vedic rooms the Navamsha's Venus when it
// is notably strong or weak, and the periods ahead as a possibility. No event, date of marriage or partner is promised.
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import { dignity } from "./chart-comparison";
import { planetLabel } from "./private-interpretation";
import { periodOutlook } from "./period-outlook";
import { type Tri, houseFacts, list } from "./topic-depth";

/** What a relationship tends to centre on when the partnership ruler sits in each house. A whole clause. */
const REL_HOUSE: Tri[] = [
  ["a partner tends to become a big part of who you are, and you put yourself fully into a relationship", "साथी आपकी पहचान का बड़ा हिस्सा बन जाता है, और आप रिश्ते में ख़ुद को पूरा लगाते हैं", "partner aapki pehchaan ka bada hissa ban jaata hai, aur aap rishte mein khud ko poora lagate hain"],
  ["relationships tend to tie in with family and a shared home life", "रिश्ते परिवार और साथ की घरेलू ज़िंदगी से जुड़ते हैं", "rishte family aur saath ki gharelu zindagi se judte hain"],
  ["talking often and small efforts keep a relationship strong", "बार-बार बात करना और छोटी-छोटी कोशिशें रिश्ते को मज़बूत रखती हैं", "baar-baar baat karna aur chhoti-chhoti koshishein rishte ko mazboot rakhti hain"],
  ["peace at home and family support matter a lot in a relationship", "रिश्ते में घर का सुकून और परिवार का साथ बहुत मायने रखता है", "rishte mein ghar ka sukoon aur family ka saath bahut maayne rakhta hai"],
  ["romance and enjoying time together are the heart of a relationship", "रोमांस और साथ बिताया अच्छा समय रिश्ते का दिल है", "romance aur saath bitaya achha samay rishte ka dil hai"],
  ["a relationship may ask you to handle daily duties and small disagreements patiently", "रिश्ते में रोज़ की ज़िम्मेदारियाँ और छोटे मतभेद धीरज से सँभालने पड़ सकते हैं", "rishte mein roz ki zimmedariyan aur chhote matbhed dheeraj se sambhalne pad sakte hain"],
  ["a relationship rests on equality and real partnership", "रिश्ता बराबरी और सच्ची साझेदारी पर टिकता है", "rishta barabari aur sachchi saajhedari par tikta hai"],
  ["relationships run deep, and may also test trust and bring change", "रिश्ते गहरे होते हैं, और भरोसे की परख और बदलाव भी ला सकते हैं", "rishte gehre hote hain, aur bharose ki parakh aur badlav bhi la sakte hain"],
  ["you may learn a lot from a partner, with shared values and travel", "साथी से बहुत कुछ सीखने, साझा मूल्यों और सफ़र का रंग रहता है", "partner se bahut kuch seekhne, saath ke vishwas aur travel ka rang rehta hai"],
  ["a relationship may connect with your work and standing", "रिश्ता आपके काम और समाज में पहचान से जुड़ सकता है", "rishta aapke kaam aur samaj mein pehchaan se jud sakta hai"],
  ["a relationship may grow out of friendship or come through your circle", "रिश्ता दोस्ती से बन सकता है, या जान-पहचान के ज़रिए आ सकता है", "rishta dosti se ban sakta hai, ya jaan-pehchaan ke zariye aa sakta hai"],
  ["a relationship may need private time, and distance or a faraway place may play a part", "रिश्ते में निजी समय की ज़रूरत रहती है, और दूरी या दूर की जगह की भूमिका हो सकती है", "rishte mein private time ki zaroorat rehti hai, aur doori ya door ki jagah ka role ho sakta hai"],
];
/** Where affection tends to show, by Venus's house. */
const LOVE_AREA: Tri[] = [
  ["your own warmth and style", "आपके अपने अंदाज़ और गर्मजोशी", "aapke apne andaaz aur garmjoshi"],
  ["family, food and looking after each other", "परिवार, खाने-पीने और एक-दूसरे का ख़्याल", "family, khaane-peene aur ek-doosre ka khayal"],
  ["talking, messages and little gestures", "बातचीत, मैसेज और छोटे-छोटे इशारों", "baatcheet, messages aur chhote-chhote ishaaron"],
  ["a cosy home", "घर के सुकून", "ghar ke sukoon"],
  ["romance, fun and play", "रोमांस और मस्ती", "romance aur masti"],
  ["everyday help and care", "रोज़ की मदद और देखभाल", "roz ki madad aur dekhbhaal"],
  ["togetherness and fairness", "साथ और बराबरी", "saath aur barabari"],
  ["deep trust and closeness", "गहरे भरोसे और नज़दीकी", "gehre bharose aur nazdeeki"],
  ["shared beliefs and travel", "साझा विश्वास और सफ़र", "saath ke vishwas aur travel"],
  ["what you build together in the world", "साथ मिलकर कुछ बनाने", "saath milkar kuch banane"],
  ["friendship", "दोस्ती", "dosti"],
  ["quiet, private time together", "शांत, निजी समय", "shaant, private time"],
];
/** What a planet in the partnership house adds. */
const IN_SEVENTH: Record<string, Tri> = {
  Sun: ["pride can clash, so leave room for both of you", "अहं टकरा सकता है, इसलिए दोनों के लिए जगह रखिए", "ego takra sakta hai, isliye dono ke liye jagah rakhiye"],
  Moon: ["you look for emotional closeness", "आप भावनाओं से जुड़ा साथ चाहते हैं", "aap emotional judav chahte hain"],
  Mars: ["there's passion, and sometimes quick tempers", "जोश रहता है, और कभी-कभी जल्दी ग़ुस्सा भी", "josh rehta hai, aur kabhi-kabhi jaldi gussa bhi"],
  Mercury: ["talking things through keeps you close", "बात करके सुलझाना आपको पास रखता है", "baat karke suljhana aapko paas rakhta hai"],
  Jupiter: ["a wise, supportive partner is indicated", "समझदार और साथ देने वाले साथी का इशारा है", "samajhdaar aur saath dene wale partner ka ishara hai"],
  Venus: ["affection comes naturally in partnership", "साझेदारी में प्यार सहज रहता है", "partnership mein pyaar sahaj rehta hai"],
  Saturn: ["commitment may take time, and it tends to last once made", "पक्का रिश्ता बनने में समय लग सकता है, पर बनने पर टिकता है", "rishta pakka hone mein samay lag sakta hai, par banne par tikta hai"],
  Rahu: ["you may be drawn to someone unusual or from a different background", "अलग तरह के या अलग माहौल के व्यक्ति की ओर खिंचाव हो सकता है", "alag tarah ke ya alag mahaul ke vyakti ki taraf khinchav ho sakta hai"],
  Ketu: ["at times you may feel a little distant, so keep talking", "कभी-कभी थोड़ी दूरी महसूस हो सकती है, इसलिए बात करते रहिए", "kabhi-kabhi thodi doori mehsoos ho sakti hai, isliye baat karte rahiye"],
  Uranus: ["you need freedom inside a relationship", "रिश्ते में आपको आज़ादी चाहिए", "rishte mein aapko aazadi chahiye"],
  Neptune: ["you may idealise a partner, so say things plainly", "आप साथी को आदर्श मान सकते हैं, इसलिए बातें साफ़ कहिए", "aap partner ko ideal maan sakte hain, isliye baatein saaf kahiye"],
  Pluto: ["bonds run intense and can change you", "रिश्ते गहरे और बदल देने वाले होते हैं", "rishte gehre aur badal dene wale hote hain"],
};
const PARTNER_HOME: Tri[] = [
  ["your house of self", "पहचान वाले घर", "pehchaan wale ghar"], ["your house of family", "परिवार वाले घर", "family wale ghar"],
  ["your house of communication", "बातचीत वाले घर", "baatcheet wale ghar"], ["your house of home", "घर-सुख वाले घर", "ghar-sukh wale ghar"],
  ["your house of romance", "प्रेम वाले घर", "prem wale ghar"], ["your house of daily duties", "रोज़ की ज़िम्मेदारियों वाले घर", "roz ki zimmedariyon wale ghar"],
  ["the partnership house itself", "ख़ुद साझेदारी वाले घर", "khud partnership wale ghar"], ["your house of deep change", "गहरे बदलाव वाले घर", "gehre badlav wale ghar"],
  ["your house of luck and values", "किस्मत और विश्वास वाले घर", "kismat aur vishwas wale ghar"], ["your house of career", "करियर वाले घर", "career wale ghar"],
  ["your house of friends", "दोस्तों वाले घर", "doston wale ghar"], ["your house of private life", "निजी ज़िंदगी वाले घर", "private zindagi wale ghar"],
];

/** The first relationship reading; undefined when the chart lacks a partnership-house ruler or Venus. */
export function relationshipConsultation(snapshot: PrivateKundaliChart, i: number, plain = false) {
  const chart = snapshot.chart;
  const western = snapshot.provenance.method.startsWith("western-");
  const seventh = houseFacts(chart, 7);
  const venus = chart.planets.find(({ planet }) => planet === "Venus");
  if (!seventh?.lord || !venus) return undefined;
  const lord = seventh.lord;
  const opening = [
    `Put simply: in your chart ${REL_HOUSE[lord.house - 1]![0]}, because the ruler of your partnership house, ${planetLabel(lord.planet)}, sits in ${PARTNER_HOME[lord.house - 1]![0]}.`,
    `सीधी बात: आपकी कुंडली में ${REL_HOUSE[lord.house - 1]![1]}, क्योंकि साझेदारी वाले घर का मालिक ${planetLabel(lord.planet)} ${PARTNER_HOME[lord.house - 1]![1]} में है।`,
    `Seedhi baat: aapki kundali mein ${REL_HOUSE[lord.house - 1]![2]}, kyunki partnership wale ghar ka malik ${planetLabel(lord.planet)} ${PARTNER_HOME[lord.house - 1]![2]} mein hai.`,
  ][i]!;
  // Venus: where affection shows, and its strength by sign.
  const strength = dignity("Venus", venus.sign);
  const venusLine = [
    `Venus, the planet of love, sits in ${PARTNER_HOME[venus.house - 1]![0]}, so you tend to show love through ${LOVE_AREA[venus.house - 1]![0]}.`,
    `प्यार का ग्रह Venus ${PARTNER_HOME[venus.house - 1]![1]} में है, तो आपका प्यार अक्सर ${LOVE_AREA[venus.house - 1]![1]} से दिखता है।`,
    `Pyaar ka grah Venus ${PARTNER_HOME[venus.house - 1]![2]} mein hai, to aapka pyaar aksar ${LOVE_AREA[venus.house - 1]![2]} se dikhta hai.`,
  ][i]! + (strength === "debilitated" ? [
    ` In ${venus.sign} it is at its weakest, which is read as a practical, careful way of loving; try not to pick at small flaws.`,
    ` ${venus.sign} में यह सबसे कमज़ोर माना जाता है, यानी प्यार जताने का तरीका व्यावहारिक और सोचा-समझा रहता है; छोटी कमियाँ निकालने से बचिए।`,
    ` ${venus.sign} mein yeh sabse kamzor maana jata hai, yaani pyaar jatane ka tareeka practical aur soch-samajh kar hota hai; chhoti kamiyan nikalne se bachiye.`][i]!
    : strength === "exalted" || strength === "own" ? [
      ` In ${venus.sign} it is strong, so warmth in relationships tends to come easily.`,
      ` ${venus.sign} में यह मज़बूत है, तो रिश्तों में अपनापन सहज आता है।`,
      ` ${venus.sign} mein yeh mazboot hai, to rishton mein apnapan sahaj aata hai.`][i]! : "");
  const occupants = seventh.occupants.filter((p) => IN_SEVENTH[p.planet]);
  const occupantLine = occupants.length ? [
    `With ${list(occupants.map((p) => planetLabel(p.planet)), 0)} in the partnership house, ${list(occupants.map((p) => IN_SEVENTH[p.planet]![0]), 0)}.`,
    `साझेदारी वाले घर में ${list(occupants.map((p) => planetLabel(p.planet)), 1)} होने से ${list(occupants.map((p) => IN_SEVENTH[p.planet]![1]), 1)}।`,
    `Partnership wale ghar mein ${list(occupants.map((p) => planetLabel(p.planet)), 2)} hone se ${list(occupants.map((p) => IN_SEVENTH[p.planet]![2]), 2)}.`,
  ][i]! : "";
  // The Navamsha (Vedic): its Venus only when notably strong or weak, as what may grow within a committed bond.
  const d9 = western ? undefined : snapshot.divisionalCharts.find(({ division }) => division === 9);
  const d9Venus = d9?.planets.find(({ planet }) => planet === "Venus");
  const d9Strength = d9Venus && dignity("Venus", d9Venus.sign);
  const navamsha = !d9Venus ? "" : d9Strength === "exalted" || d9Strength === "own" ? [
    `Your Navamsha (D9), the chart read for marriage, has Venus strong in ${d9Venus.sign}, a sign that a committed bond may deepen with time.`,
    `नवांश (D9), जिसे शादी के लिए देखा जाता है, उसमें Venus ${d9Venus.sign} में मज़बूत है; यह इशारा है कि पक्के रिश्ते में समय के साथ गहराई आ सकती है।`,
    `Navamsha (D9), jo shaadi ke liye dekha jata hai, usmein Venus ${d9Venus.sign} mein mazboot hai; yeh ishara hai ki pakke rishte mein samay ke saath gehraai aa sakti hai.`][i]!
    : d9Strength === "debilitated" ? [
      `In your Navamsha (D9), the chart read for marriage, Venus is weak in ${d9Venus.sign}, so patience and clear expectations may help a committed bond.`,
      `नवांश (D9), जिसे शादी के लिए देखा जाता है, उसमें Venus ${d9Venus.sign} में कमज़ोर है, तो पक्के रिश्ते में धीरज और साफ़ उम्मीदें मदद कर सकती हैं।`,
      `Navamsha (D9), jo shaadi ke liye dekha jata hai, usmein Venus ${d9Venus.sign} mein kamzor hai, to pakke rishte mein dheeraj aur saaf ummeedein madad kar sakti hain.`][i]! : "";
  const outlook = western ? "" : periodOutlook(snapshot, i, "relationships", plain) ?? "";
  return [
    opening,
    [venusLine, occupantLine].filter(Boolean).join(" "),
    navamsha,
    outlook,
    // One small step, so a "pehla step kya hai?" follow-up can point back to it.
    ["One small step: this week, have one unhurried conversation with your partner, or someone close, about what each of you needs.",
      "एक छोटा कदम: इस हफ़्ते अपने साथी से, या किसी क़रीबी से, आराम से एक बात कीजिए कि आप दोनों को क्या चाहिए।",
      "Ek chhota kadam: is hafte apne partner se, ya kisi kareebi se, aaram se ek baat kijiye ki aap dono ko kya chahiye."][i]!,
    ["Are you in a relationship right now, or hoping to find the right person?", "अभी आप किसी रिश्ते में हैं, या सही साथी ढूँढ रहे हैं?",
      "Abhi aap kisi rishte mein hain, ya sahi partner dhoondh rahe hain?"][i]!,
  ].filter(Boolean).join("\n\n");
}

/** "Meri shaadi kab hogi?" (Priya production case, 28 Dec 2026): no chart gives a wedding date, so the reply says so
 *  once, then gives what the verified chart does show: the partnership reading's main line and, in Vedic charts, the
 *  current and next Vimshottari periods read for relationships (engine dates, as tendencies). One question closes it. */
export function marriageTimingReading(snapshot: PrivateKundaliChart, i: number, plain = false) {
  const reading = relationshipConsultation(snapshot, i, plain);
  if (!reading) return undefined;
  const lead = reading.split(/\n\n+/u)[0]!.replace(/^(?:Put simply|Seedhi baat|सीधी बात):\s*/u, "");
  const western = snapshot.provenance.method.startsWith("western-");
  const opening = western ? [
    "No chart can give an exact wedding date, and I won't promise one. What your chart does show is the pattern around partnership.",
    "कोई भी कुंडली शादी की पक्की तारीख़ नहीं बता सकती, और ऐसा वादा नहीं किया जा सकता। हाँ, आपकी कुंडली में साझेदारी का रुख़ दिखता है।",
    "Koi bhi kundali shaadi ki pakki tareekh nahi bata sakti, aur aisa vaada nahi kiya ja sakta. Haan, aapki kundali mein partnership ka rukh dikhta hai.",
  ][i]! : [
    "No chart can give an exact wedding date, and I won't promise one. What your chart does show is the pattern around partnership and which periods ask more of it.",
    "कोई भी कुंडली शादी की पक्की तारीख़ नहीं बता सकती, और ऐसा वादा नहीं किया जा सकता। हाँ, आपकी कुंडली में साझेदारी का रुख़ और कौन-सा दौर रिश्तों पर ज़्यादा ध्यान माँगता है, यह दिखता है।",
    "Koi bhi kundali shaadi ki pakki tareekh nahi bata sakti, aur aisa vaada nahi kiya ja sakta. Haan, aapki kundali mein partnership ka rukh aur kaunsa daur rishton par zyada dhyan maangta hai, yeh dikhta hai.",
  ][i]!;
  const period = periodOutlook(snapshot, i, "relationships", plain);
  const question = [
    "Are you looking for a partner right now, or is there someone already and you're thinking about the timing?",
    "अभी आप सही रिश्ता ढूँढ रहे हैं, या कोई है और आप समय को लेकर सोच रहे हैं?",
    "Abhi aap sahi rishta dhoondh rahe hain, ya koi hai aur aap timing ko lekar soch rahe hain?",
  ][i]!;
  return [opening, lead.charAt(0).toUpperCase() + lead.slice(1), period ?? "", question].filter(Boolean).join("\n\n");
}
