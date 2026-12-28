// A chart question about one area of life other than career, relationships or money ("what does my chart say about my
// health?", "mujhe bahut tension rehti hai, chart kya kehta hai?", "माँ के साथ मेरा रिश्ता कुंडली में कैसा है?", "padhai
// mein mann nahi lagta"). These used to receive the same generic lagna-and-Moon overview whatever the area, and a
// question about the mother was read from the 7th house of partners. Each area here is answered from the house and the
// planet astrology reads it by, with every value taken from the verified snapshot: one opening sentence that answers,
// at most three chart factors in everyday words, one small step, one question back and a short "Chart details" footer.
// Health and children carry a plain limit: a chart cannot diagnose, predict illness or say whether children will come.
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import { dignity } from "./chart-comparison";
import { HOUSE_TOPICS, planetLabel } from "./private-interpretation";
import { type Tri, houseFacts, list } from "./topic-depth";

import { type LifeArea } from "./life-area-intent";

type Config = {
  name: Tri;
  /** The house astrology reads the area by, what that house means here, and an optional second house. */
  houses: readonly (readonly [number, Tri])[];
  /** The planet the area is traditionally linked with, and what it stands for here. */
  planet: readonly [string, Tri];
  limit?: Tri;
  step: Tri;
  question: Tri;
};
const CONFIG: Record<LifeArea, Config> = {
  health: {
    name: ["your health", "सेहत", "sehat"],
    houses: [[1, ["your body and overall energy", "शरीर और ताक़त", "sharir aur energy"]],
      [6, ["daily routine and illness", "रोज़ का रूटीन और बीमारी", "roz ka routine aur bimari"]]],
    planet: ["Sun", ["energy and vitality", "ताक़त और जोश", "taqat aur josh"]],
    limit: ["A chart can't diagnose anything or predict an illness, so for any symptom or worry, please see a doctor.",
      "कुंडली से कोई बीमारी पहचानी या पहले से बताई नहीं जा सकती, इसलिए किसी भी तकलीफ़ या चिंता में डॉक्टर से ज़रूर मिलिए।",
      "Kundali se koi bimari pehchani ya pehle se batayi nahi ja sakti, isliye kisi bhi taklif ya chinta mein doctor se zaroor miliye."],
    step: ["pick one habit your body would thank you for, like a fixed sleep time or a 20-minute walk, and keep it for two weeks.",
      "एक ऐसी आदत चुनिए जिससे शरीर को आराम मिले, जैसे सोने का तय समय या रोज़ 20 मिनट की सैर, और उसे दो हफ़्ते निभाइए।",
      "ek aisi aadat chuniye jisse body ko aaram mile, jaise sone ka fixed time ya roz 20 minute ki walk, aur use do hafte nibhaiye."],
    question: ["Is there something specific about your health on your mind, or is it more about energy and routine?",
      "क्या सेहत को लेकर कोई ख़ास बात मन में है, या बात ज़्यादा ताक़त और रूटीन की है?",
      "Kya sehat ko lekar koi khaas baat mann mein hai, ya baat zyada energy aur routine ki hai?"],
  },
  mind: {
    name: ["your peace of mind", "मन के सुकून", "mann ke sukoon"],
    houses: [[4, ["inner comfort and peace of mind", "मन का सुकून और अंदर का आराम", "mann ka sukoon aur andar ka aaram"]]],
    planet: ["Moon", ["your mind and moods", "मन और मूड", "mann aur mood"]],
    limit: ["If the tension ever feels like too much, talking to a counsellor or someone you trust really does help.",
      "अगर तनाव कभी बहुत ज़्यादा लगे, तो किसी काउंसलर या भरोसे के इंसान से बात करना सच में मदद करता है।",
      "Agar tension kabhi bahut zyada lage, to kisi counsellor ya bharose ke insaan se baat karna sach mein madad karta hai."],
    step: ["for the next week, note when the tension is strongest and what happened just before; a pattern is easier to handle once you can see it.",
      "अगले एक हफ़्ते लिखिए कि तनाव कब सबसे ज़्यादा होता है और उससे ठीक पहले क्या हुआ था; पैटर्न दिख जाए तो उसे सँभालना आसान होता है।",
      "agle ek hafte likhiye ki tension kab sabse zyada hoti hai aur usse theek pehle kya hua tha; pattern dikh jaye to use sambhalna aasaan hota hai."],
    question: ["Is the tension mostly about one thing, like work, family or money, or does it feel more general?",
      "क्या तनाव ज़्यादातर किसी एक बात को लेकर है, जैसे काम, परिवार या पैसा, या यह ज़्यादा आम-सा लगता है?",
      "Kya tension zyadatar kisi ek baat ko lekar hai, jaise kaam, family ya paisa, ya yeh zyada general lagti hai?"],
  },
  mother: {
    name: ["your mother and your bond with her", "माँ और उनसे आपके रिश्ते", "maa aur unse aapke rishte"],
    houses: [[4, ["mother, home and comfort", "माँ, घर और सुकून", "maa, ghar aur sukoon"]]],
    planet: ["Moon", ["mother and care", "माँ और देखभाल", "maa aur dekhbhaal"]],
    limit: ["This reads your side of the bond from your own chart; it says nothing fixed about her.",
      "यह आपकी कुंडली से रिश्ते का आपका पक्ष है; इससे उनके बारे में कोई पक्की बात तय नहीं होती।",
      "Yeh aapki kundali se rishte ka aapka paksh hai; isse unke baare mein koi pakki baat tay nahi hoti."],
    step: ["make one unhurried call or visit this week where you mostly listen.",
      "इस हफ़्ते एक बार आराम से फ़ोन कीजिए या मिलिए, और ज़्यादातर बस सुनिए।",
      "is hafte ek baar aaram se phone kijiye ya miliye, aur zyadatar bas suniye."],
    question: ["What's on your mind about your relationship with her right now?",
      "अभी माँ के साथ रिश्ते को लेकर आपके मन में क्या चल रहा है?",
      "Abhi maa ke saath rishte ko lekar aapke mann mein kya chal raha hai?"],
  },
  father: {
    name: ["your father and your bond with him", "पिता और उनसे आपके रिश्ते", "papa aur unse aapke rishte"],
    houses: [[9, ["father, teachers and guidance", "पिता, टीचर और सही राह", "papa, teachers aur sahi raah"]]],
    planet: ["Sun", ["father and the elders who guide you", "पिता और राह दिखाने वाले बड़े", "papa aur raah dikhane wale bade"]],
    limit: ["This reads your side of the bond from your own chart; it says nothing fixed about him.",
      "यह आपकी कुंडली से रिश्ते का आपका पक्ष है; इससे उनके बारे में कोई पक्की बात तय नहीं होती।",
      "Yeh aapki kundali se rishte ka aapka paksh hai; isse unke baare mein koi pakki baat tay nahi hoti."],
    step: ["ask him about one decision he's proud of, and just listen.",
      "उनसे किसी ऐसे फ़ैसले के बारे में पूछिए जिस पर उन्हें गर्व है, और बस सुनिए।",
      "unse kisi aise faisle ke baare mein poochhiye jis par unhe garv hai, aur bas suniye."],
    question: ["Is there something between you two that you'd like to understand better?",
      "क्या आप दोनों के बीच कोई बात है जिसे आप बेहतर समझना चाहते हैं?",
      "Kya aap dono ke beech koi baat hai jise aap behtar samajhna chahte hain?"],
  },
  home: {
    name: ["your family and home life", "परिवार और घर", "family aur ghar"],
    houses: [[4, ["home and peace at home", "घर और घर का सुकून", "ghar aur ghar ka sukoon"]],
      [2, ["family and the people you live with", "परिवार और साथ रहने वाले लोग", "family aur saath rehne wale log"]]],
    planet: ["Moon", ["comfort and belonging", "अपनापन और सुकून", "apnapan aur sukoon"]],
    step: ["pick one small thing at home that keeps causing friction and talk it through calmly with the person involved.",
      "घर की एक छोटी बात चुनिए जिस पर बार-बार खटपट होती है, और उससे जुड़े इंसान से आराम से बात कीजिए।",
      "ghar ki ek chhoti baat chuniye jis par baar-baar khatpat hoti hai, aur usse jude insaan se aaram se baat kijiye."],
    question: ["Is there one family situation you'd like to look at more closely?",
      "क्या परिवार की कोई एक बात है जिसे आप और ध्यान से देखना चाहेंगे?",
      "Kya family ki koi ek baat hai jise aap aur dhyan se dekhna chahenge?"],
  },
  children: {
    name: ["children", "बच्चों", "bachchon"],
    houses: [[5, ["children and creativity", "बच्चे और क्रिएटिविटी", "bachche aur creativity"]]],
    planet: ["Jupiter", ["children and growth", "बच्चे और बढ़त", "bachche aur badhat"]],
    limit: ["A chart can't say whether or when you'll have children; for anything medical, a doctor is the right person to ask.",
      "कुंडली यह नहीं बता सकती कि बच्चे होंगे या कब होंगे; इससे जुड़ी किसी भी मेडिकल बात के लिए डॉक्टर से पूछिए।",
      "Kundali yeh nahi bata sakti ki bachche honge ya kab honge; isse judi kisi bhi medical baat ke liye doctor se poochhiye."],
    step: ["spend fifteen minutes a day on something your child chooses, with the phone away.",
      "रोज़ पंद्रह मिनट बच्चे की पसंद का कोई काम उनके साथ कीजिए, फ़ोन दूर रखकर।",
      "roz pandrah minute bachche ki pasand ka koi kaam unke saath kijiye, phone door rakh kar."],
    question: ["Are you asking about children you have now, or thinking about the future?",
      "क्या आप अभी के बच्चों के बारे में पूछ रहे हैं, या आगे के बारे में सोच रहे हैं?",
      "Kya aap abhi ke bachchon ke baare mein pooch rahe hain, ya aage ke baare mein soch rahe hain?"],
  },
  studies: {
    name: ["your studies", "पढ़ाई", "padhai"],
    houses: [[5, ["learning and how your mind takes in new things", "सीखना और नई बातें समझना", "seekhna aur nayi baatein samajhna"]],
      [4, ["schooling and a settled place to study", "स्कूली पढ़ाई और पढ़ने का माहौल", "schooling aur padhne ka mahaul"]]],
    planet: ["Mercury", ["focus and how you learn", "ध्यान और सीखने का तरीका", "focus aur seekhne ka tareeka"]],
    step: ["study in 25-minute blocks with a 5-minute break, phone in another room, and count how many blocks you manage each day this week.",
      "25 मिनट पढ़िए, 5 मिनट का ब्रेक लीजिए, फ़ोन दूसरे कमरे में रखिए, और इस हफ़्ते गिनिए कि रोज़ ऐसे कितने हिस्से हो पाते हैं।",
      "25 minute padhiye, 5 minute ka break lijiye, phone doosre kamre mein rakhiye, aur is hafte giniye ki roz aise kitne round ho paate hain."],
    question: ["Which subject or exam is on your mind right now?",
      "अभी कौन-सा विषय या कौन-सी परीक्षा आपके मन में है?",
      "Abhi kaunsa subject ya kaunsa exam aapke mann mein hai?"],
  },
};

const EN_ORDINAL = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th", "9th", "10th", "11th", "12th"];
const HI_ORDINAL = ["पहले", "दूसरे", "तीसरे", "चौथे", "पाँचवें", "छठे", "सातवें", "आठवें", "नौवें", "दसवें", "ग्यारहवें", "बारहवें"];
const HI_DIRECT = ["पहला", "दूसरा", "तीसरा", "चौथा", "पाँचवाँ", "छठा", "सातवाँ", "आठवाँ", "नौवाँ", "दसवाँ", "ग्यारहवाँ", "बारहवाँ"];
const houseWord = (house: number, i: number) => [`${EN_ORDINAL[house - 1]} house`, `${HI_ORDINAL[house - 1]} घर`, `${EN_ORDINAL[house - 1]} house`][i]!;
const topicOf = (house: number, i: number) => HOUSE_TOPICS[house - 1]?.[i] ?? "";
const STEP: Tri = ["One small step: ", "एक छोटा कदम: ", "Ek chhota kadam: "];
// The mind's opening acknowledges the feeling before any chart talk.
const FEELING: Tri = ["Feeling tense so much of the time is draining, so let's look at it gently.",
  "इतना तनाव रहना सच में थका देता है, तो चलिए इसे आराम से देखते हैं।",
  "Itni tension rehna sach mein thaka deta hai, to chaliye ise aaram se dekhte hain."];

/** The answer to a chart question about one area of life, read only from the verified snapshot. */
export function lifeAreaReading(snapshot: PrivateKundaliChart, area: LifeArea, i: number, chartLabel: string,
  show: "hidden" | "shown" | "only" | "plain" = "hidden") {
  const config = CONFIG[area];
  // "D1 · Rashi" or "Western natal · Tropical": the method itself is in the method note, once per conversation.
  const chartName = chartLabel.split(" · ").slice(0, 2).join(" · ");
  const chart = snapshot.chart;
  const [[primary, primaryMeaning], second] = [config.houses[0]!, config.houses[1]];
  const main = houseFacts(chart, primary);
  if (!main?.lord) return undefined;
  const lord = main.lord;
  const lordName = planetLabel(lord.planet);
  const ownHouse = lord.house === primary;

  // 1. The answer: the area's house and where its ruler sits.
  const opening = [
    `Your chart reads ${config.name[0]} through the house of ${primaryMeaning[0]}. Its ruling planet, ${lordName}, ${ownHouse
      ? "sits right there, which is read as this part of life standing on its own feet"
      : `sits where your chart shows ${topicOf(lord.house, 0)}, so the two are tied together for you`}.`,
    `${config.name[1]} के लिए कुंडली में '${primaryMeaning[1]}' वाला घर देखा जाता है। इसका मालिक ${lordName} ${ownHouse
      ? "उसी घर में बैठा है, यानी ज़िंदगी का यह हिस्सा अपने दम पर चलता है"
      : `वहाँ बैठा है जहाँ कुंडली ${topicOf(lord.house, 1)} दिखाती है, तो आपके लिए ये दोनों बातें जुड़ी हैं`}।`,
    `${config.name[2].charAt(0).toUpperCase() + config.name[2].slice(1)} ke liye kundali mein '${primaryMeaning[2]}' wala house dekha jata hai. Iska malik ${lordName} ${ownHouse
      ? "usi house mein baitha hai, yaani zindagi ka yeh hissa apne dum par chalta hai"
      : `wahan baitha hai jahan kundali ${topicOf(lord.house, 2)} dikhati hai, to aapke liye yeh dono baatein judi hain`}.`,
  ][i]!;

  // 2. Planets in that house, if any (the nodes too: they are part of the verified chart).
  const [planetName, planetRole] = config.planet;
  const occupants = main.occupants.filter((p) => p.planet !== lord.planet && p.planet !== planetName).map((p) => planetLabel(p.planet));
  const inHouse = occupants.length ? [
    `${list(occupants, 0)} ${occupants.length > 1 ? "also sit" : "also sits"} in this house, so ${occupants.length > 1 ? "they colour" : "it colours"} this area too.`,
    `इस घर में ${list(occupants, 1)} भी ${occupants.length > 1 ? "बैठे हैं, जो इस हिस्से पर अपना असर डालते हैं" : "बैठा है, जो इस हिस्से पर अपना असर डालता है"}।`,
    `Is house mein ${list(occupants, 2)} bhi ${occupants.length > 1 ? "baithe hain, jo is hisse par apna asar daalte hain" : "baitha hai, jo is hisse par apna asar daalta hai"}.`,
  ][i]! : "";

  // 3. The planet the area is linked with, with a plain note on its strength when it is at either extreme.
  const planet = chart.planets.find(({ planet }) => planet === planetName);
  const state = planet ? dignity(planet.planet, planet.sign) : undefined;
  const strength: Tri | undefined = state === "debilitated"
    ? [`${planet!.sign} is its weakest sign, so this is something you build with care rather than something that comes easily`,
      `${planet!.sign} इसकी सबसे कमज़ोर राशि है, इसलिए यह अपने आप नहीं आता, इसे ध्यान से बनाना पड़ता है`,
      `${planet!.sign} iski sabse kamzor rashi hai, isliye yeh apne aap nahi aata, ise dhyan se banana padta hai`]
    : state === "exalted" || state === "own"
      ? [`${planet!.sign} is one of its strongest signs, so this is a natural strength for you`,
        `${planet!.sign} इसकी मज़बूत राशियों में से है, इसलिए यह आपकी एक स्वाभाविक ताक़त है`,
        `${planet!.sign} iski mazboot rashiyon mein se hai, isliye yeh aapki ek natural taqat hai`] : undefined;
  const planetLine = planet ? [
    `${planetLabel(planet.planet)}, the planet of ${planetRole[0]}, is in ${planet.sign}${planet.house === primary ? " in that same house" : `, where your chart shows ${topicOf(planet.house, 0)}`}${strength ? `; ${strength[0]}` : ""}.`,
    `${planetRole[1]} का ग्रह ${planetLabel(planet.planet)} ${planet.sign} में है${planet.house === primary ? ", उसी घर में" : `, जहाँ कुंडली ${topicOf(planet.house, 1)} दिखाती है`}${strength ? `; ${strength[1]}` : ""}।`,
    `${planetRole[2].charAt(0).toUpperCase() + planetRole[2].slice(1)} ka grah ${planetLabel(planet.planet)} ${planet.sign} mein hai${planet.house === primary ? ", usi ghar mein" : `, jahan kundali ${topicOf(planet.house, 2)} dikhati hai`}${strength ? `; ${strength[2]}` : ""}.`,
  ][i]! : "";

  // A second house (health, home, studies) is named in the details, not explained again: three factors are enough.
  const extra = second ? houseFacts(chart, second[0]) : undefined;
  const house: Tri = ["house", "घर", "house"];
  const ruler: Tri = ["ruler", "मालिक", "malik"];
  const factLine = (facts: NonNullable<ReturnType<typeof houseFacts>>) => `${house[i]} ${facts.house} — ${facts.sign}`
    + (facts.lord ? `; ${ruler[i]} ${planetLabel(facts.lord.planet)}, ${house[i]} ${facts.lord.house}` : "")
    + (facts.occupants.length ? `; ${["in it", "इसमें", "ismein"][i]}: ${list(facts.occupants.map((p) => planetLabel(p.planet)), i)}` : "");
  const details = [
    `- ${chartName}: ${factLine(main)}`,
    ...(extra ? [`- ${factLine(extra)} (${second![1][i]})`] : []),
    ...(planet ? [`- ${planetLabel(planet.planet)}: ${planet.sign}, ${house[i]} ${planet.house}`] : []),
  ];

  const detailBlock = `**${["Chart details", "चार्ट की जानकारी", "Chart details"][i]}**\n${details.join("\n")}`;
  if (show === "only") return detailBlock;
  // Normal consultation (owner review, 28 Dec 2026): what the chart shows for this area in everyday words, with no
  // house, ruler, planet or sign; those stay for "chart details".
  if (show === "plain") {
    const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
    const western = snapshot.provenance.method.startsWith("western-");
    // The part of life the chart reads the area from, and what it shows there.
    const plainOpening = [
      `Your chart reads ${config.name[0]} from the part about ${primaryMeaning[0]}, and ${ownHouse
        ? "there this part of life stands fairly well on its own"
        : `there it shows a close link with ${topicOf(lord.house, 0)}`}.`,
      `${western ? "आपके चार्ट" : "आपकी कुंडली"} में ${config.name[1]} को '${primaryMeaning[1]}' वाले हिस्से से देखा जाता है, और वहाँ ${ownHouse
        ? "ज़िंदगी का यह हिस्सा अपने दम पर चलता दिखता है"
        : `इसका गहरा जुड़ाव ${topicOf(lord.house, 1)} से दिखता है`}।`,
      `${western ? "Aapke chart" : "Aapki kundali"} mein ${config.name[2]} ko '${primaryMeaning[2]}' wale hisse se dekha jata hai, aur wahan ${ownHouse
        ? "zindagi ka yeh hissa apne dum par chalta dikhta hai"
        : `iska gehra judaav ${topicOf(lord.house, 2)} se dikhta hai`}.`,
    ][i]!;
    const plainPlanet = !planet ? "" : strength ? [
      `When it comes to ${planetRole[0]}, ${state === "debilitated" ? "this is something you build with care rather than something that comes easily" : "this is a natural strength for you"}.`,
      `${planetRole[1]} के मामले में ${state === "debilitated" ? "यह अपने आप नहीं आता, इसे ध्यान से बनाना पड़ता है" : "यह आपकी एक स्वाभाविक ताक़त है"}।`,
      `${cap(planetRole[2])} ke maamle mein ${state === "debilitated" ? "yeh apne aap nahi aata, ise dhyan se banana padta hai" : "yeh aapki ek natural taqat hai"}.`,
    ][i]! : planet.house === primary ? "" : [
      `Your chart also links ${planetRole[0]} with ${topicOf(planet.house, 0)}.`,
      `${western ? "चार्ट" : "कुंडली"} ${planetRole[1]} को ${topicOf(planet.house, 1)} से भी जोड़${western ? "ता" : "ती"} है।`,
      `${western ? "Chart" : "Kundali"} ${planetRole[2]} ko ${topicOf(planet.house, 2)} se bhi jod${western ? "ta" : "ti"} hai.`,
    ][i]!;
    const caution = ["Take this as a tendency, not a promise.", "इसे संकेत मानिए, वादा नहीं।", "Ise ishaara maaniye, vaada nahi."][i]!;
    return [
      (area === "mind" ? FEELING[i] + " " : "") + plainOpening + (plainPlanet ? " " + plainPlanet : ""),
      [config.limit?.[i] ?? "", caution].filter(Boolean).join(" "),
      STEP[i] + config.step[i],
      config.question[i],
    ].filter(Boolean).join("\n\n");
  }
  return [
    (area === "mind" ? FEELING[i] + " " : "") + opening,
    [inHouse, planetLine].filter(Boolean).join(" "),
    config.limit?.[i] ?? "",
    STEP[i] + config.step[i],
    config.question[i],
    show === "shown" ? detailBlock : "",
  ].filter(Boolean).join("\n\n");
}
