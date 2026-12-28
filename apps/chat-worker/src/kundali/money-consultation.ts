// A money question in a room with a verified chart ("meri kundli ke hisaab se paison aur kamai mein kya dikh raha hai?")
// and its usual follow-ups: how to raise income, savings and spending, stability ahead, and "simple words mein, pehla
// step kya?". Live (zealer.co.in, Dec 2026) the first question got long D2 and D1 placement lists and every follow-up
// went to the model, which never sees the chart and so answered with the same generic budgeting checklist each time.
// After production feedback (26 Dec 2026: long, templated, "astrology" and house numbers in every line, a repeated
// paid-work suggestion) each reply is a short, warm answer that reads the combinations, with no chart-details block,
// method note or disclaimer unless the seeker asks for chart details; advice about work waits for, or is conditional
// on, the seeker's situation; and "simple words" is two or three sentences with one new step.
// Here each turn is one short consultant's answer read from the verified snapshot: the 11th house (income), the 2nd
// (what you keep), the 12th (spending), the 10th lord (the kind of work), and, in Vedic rooms, the current Vimshottari
// periods with the engine's own dates. Each follow-up adds what the earlier ones did not say. No amount, outcome, date
// of gain or investment product is ever named: where to invest is left to a registered adviser.
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import { dignity } from "./chart-comparison";
import { houseIn } from "./career-consultation";
import { planetLabel } from "./private-interpretation";
import { periodDetail, periodOutlook } from "./period-outlook";
import { type Tri, combustGap, houseFacts, list } from "./topic-depth";

export type MoneyFacet = "overview" | "income" | "savings" | "stability" | "step" | "context" | "details";
/** What the seeker said about their situation: advice about work or money waits for it, or is given conditionally. */
export type MoneyContext = "job" | "self" | "student" | "none";

/** What money is tied to when a money house's ruler sits in each house, in everyday words. */
const MONEY_HOUSE: Tri[] = [
  ["your own effort and how you present yourself", "आपकी अपनी मेहनत और पहचान", "aapki apni mehnat aur pehchaan"],
  ["family and money you have put aside", "परिवार और जोड़े हुए पैसे", "family aur jode hue paise"],
  ["your skills, communication and short trips", "हुनर, बातचीत और छोटे सफ़र", "hunar, baatcheet aur chhote safar"],
  ["home, property and vehicles", "घर, प्रॉपर्टी और गाड़ी", "ghar, property aur gaadi"],
  ["learning, creative work and giving advice", "पढ़ाई, क्रिएटिव काम और सलाह देने वाले काम", "padhai, creative kaam aur salah dene wale kaam"],
  ["your job, daily expenses and loans", "नौकरी, रोज़ के ख़र्च और क़र्ज़", "naukri, roz ke kharch aur karz"],
  ["partners and business deals", "पार्टनर और बिज़नेस डील", "partner aur business deals"],
  ["shared money, insurance and sudden changes", "साझा पैसा, बीमा और अचानक बदलाव", "saajha paisa, insurance aur achanak badlav"],
  ["higher studies, travel and mentors", "आगे की पढ़ाई, सफ़र और राह दिखाने वाले लोगों", "aage ki padhai, travel aur raah dikhane wale logon"],
  ["your work and position", "काम और पद", "kaam aur pad"],
  ["friends and your network", "दोस्तों और जान-पहचान", "doston aur jaan-pehchaan"],
  ["spending, comfort and faraway places", "ख़र्च, आराम और दूर की जगहों", "kharch, aaram aur door ki jagahon"],
];
/** Where spending tends to go when the 12th ruler sits in each house. */
const SPEND_HOUSE: Tri[] = [
  ["yourself and how you look", "अपने ऊपर और अपने रख-रखाव पर", "khud par aur apne rakh-rakhaav par"],
  ["family and food", "परिवार और खाने-पीने पर", "family aur khaane-peene par"],
  ["gadgets, short trips and siblings", "गैजेट, छोटे सफ़र और भाई-बहनों पर", "gadgets, chhote safar aur bhai-behnon par"],
  ["home and vehicles", "घर और गाड़ी पर", "ghar aur gaadi par"],
  ["hobbies, fun and children", "शौक़, मनोरंजन और बच्चों पर", "shauk, entertainment aur bachchon par"],
  ["health, loans and daily needs", "सेहत, क़र्ज़ और रोज़ की ज़रूरतों पर", "sehat, karz aur roz ki zarooraton par"],
  ["your partner and joint plans", "पार्टनर और साथ की योजनाओं पर", "partner aur saath ke plans par"],
  ["sudden costs and shared obligations", "अचानक के ख़र्च और साझा ज़िम्मेदारियों पर", "achanak ke kharch aur saajhi zimmedariyon par"],
  ["travel, studies and faith", "सफ़र, पढ़ाई और धर्म-कर्म पर", "travel, padhai aur dharm-karm par"],
  ["work and keeping up your position", "काम और अपने पद को बनाए रखने पर", "kaam aur apne pad ko banaye rakhne par"],
  ["friends and your social circle", "दोस्तों और मेल-जोल पर", "doston aur mel-jol par"],
  ["comfort, rest and faraway places", "आराम और दूर की जगहों पर", "aaram aur door ki jagahon par"],
];
/** The kind of work astrology links with each planet ruling the 10th house. */
const WORK: Record<string, Tri> = {
  Sun: ["leading, managing or a role where you are in charge", "नेतृत्व, मैनेज करना या ज़िम्मेदारी वाला पद", "leadership, manage karna ya zimmedari wala pad"],
  Moon: ["work with people, care or the public", "लोगों से जुड़ा, देखभाल या पब्लिक का काम", "logon se juda, dekhbhaal ya public ka kaam"],
  Mars: ["technical, hands-on or fast-moving work", "टेक्निकल, हाथ से किया या तेज़ फ़ैसलों वाला काम", "technical, haath se kiya ya tez faislon wala kaam"],
  Mercury: ["communication, analysis, writing or trade", "बातचीत, एनालिसिस, लिखना या व्यापार", "baatcheet, analysis, likhna ya business"],
  Jupiter: ["teaching, advising or guiding others", "पढ़ाना, सलाह देना या दूसरों को राह दिखाना", "padhana, salah dena ya doosron ko raah dikhana"],
  Venus: ["design, arts, hospitality or work with clients", "डिज़ाइन, कला, हॉस्पिटैलिटी या क्लाइंट के साथ काम", "design, art, hospitality ya clients ke saath kaam"],
  Saturn: ["steady, structured work that builds over years", "धीरे-धीरे बढ़ने वाला, व्यवस्थित काम", "dheere-dheere badhne wala, systematic kaam"],
};
/** A house named by what it stands for, for the answer's body (the numbers stay in chart details). */
const HOUSE_NAME: Tri[] = [
  ["your house of self", "पहचान वाले घर", "pehchaan wale ghar"],
  ["your house of family and savings", "परिवार और बचत वाले घर", "family aur bachat wale ghar"],
  ["your house of skills", "हुनर वाले घर", "hunar wale ghar"],
  ["your house of home", "घर-सुख वाले घर", "ghar-sukh wale ghar"],
  ["your house of learning and advice", "पढ़ाई और सलाह वाले घर", "padhai aur salah wale ghar"],
  ["your house of daily work and loans", "रोज़ के काम और क़र्ज़ वाले घर", "roz ke kaam aur karz wale ghar"],
  ["your house of partnership", "साझेदारी वाले घर", "partnership wale ghar"],
  ["your house of sudden change", "अचानक बदलाव वाले घर", "achanak badlav wale ghar"],
  ["your house of luck and mentors", "किस्मत और गुरु वाले घर", "kismat aur guru wale ghar"],
  ["your house of career", "करियर वाले घर", "career wale ghar"],
  ["your income house", "कमाई वाले घर", "kamai wale ghar"],
  ["your spending house", "ख़र्च वाले घर", "kharch wale ghar"],
];
const DETAILS: Tri = ["Chart details", "चार्ट की जानकारी", "Chart details"];
const RULER: Tri = ["ruler", "मालिक", "malik"];
const IN_IT: Tri = ["in it", "इसमें", "ismein"];
// Where to put money depends on facts a chart does not hold: said once, when stability comes up.
const ADVISER: Tri = [
  "Where to save or invest depends on your income, loans and goals, which a chart doesn't show, so that's one for a registered financial adviser.",
  "पैसा कहाँ बचाएँ या लगाएँ, यह आपकी कमाई, क़र्ज़ और लक्ष्यों पर निर्भर है, जो कुंडली में नहीं दिखते; इसके लिए किसी रजिस्टर्ड फ़ाइनेंशियल एडवाइज़र से बात कीजिए।",
  "Paisa kahan bachayein ya lagayein, yeh aapki kamai, karz aur goals par depend karta hai, jo kundali mein nahi dikhte; iske liye kisi registered financial adviser se baat kijiye.",
];
const ASK_CONTEXT: Tri = ["Are you working a job right now, running something of your own, or studying? I'll take it from there.",
  "अभी आप नौकरी करते हैं, अपना काम करते हैं, या पढ़ाई कर रहे हैं? उसी हिसाब से आगे बात करते हैं।",
  "Aap abhi naukri karte hain, apna kaam karte hain, ya padhai kar rahe hain? Usi hisaab se aage baat karte hain."];

/** One answer about money from the verified chart. `asked`: the money answers the room already gave; `context`: the
 *  seeker's situation if they said it; `showDetails`: they asked which chart facts the answers come from. */
export function moneyConsultation(snapshot: PrivateKundaliChart, facet: MoneyFacet, i: number, chartLabel: string,
  asked: readonly MoneyFacet[] = [], context?: MoneyContext, showDetails = false) {
  const chart = snapshot.chart;
  const second = houseFacts(chart, 2);
  const eleventh = houseFacts(chart, 11);
  const twelfth = houseFacts(chart, 12);
  const tenth = houseFacts(chart, 10);
  if (!second?.lord || !eleventh?.lord || !twelfth?.lord || !tenth?.lord) return undefined;
  const chartName = chartLabel.split(" · ").slice(0, 2).join(" · ");
  const name = (p: { planet: string }) => planetLabel(p.planet);
  const home = (house: number) => HOUSE_NAME[house - 1]![i]!;
  const work = WORK[tenth.lord.planet] ?? WORK.Mercury!;
  const leaky = [6, 8, 12].includes(second.lord.house);
  const incomeTheme = MONEY_HOUSE[eleventh.lord.house - 1]!;
  const spendTheme = SPEND_HOUSE[twelfth.lord.house - 1]!;
  const said = new Set(asked);

  // Chart details, only on request: one line per house the answers use, the chart named once, and the periods.
  const at = (house: number) => [houseIn(house, 0), `घर ${house}`, houseIn(house, 2)][i]!;
  const fact = (facts: NonNullable<ReturnType<typeof houseFacts>>, label: Tri) =>
    `- ${label[i]}, ${at(facts.house)}: ${facts.sign}; ${RULER[i]} ${name(facts.lord!)}, ${at(facts.lord!.house)}`
    + (facts.occupants.length ? `; ${IN_IT[i]} ${list(facts.occupants.map(name), i)}` : "");
  const detailBlock = () => `**${DETAILS[i]}** (${chartName})\n` + [
    fact(eleventh, ["Income", "कमाई", "Kamai"]), fact(second, ["Savings", "बचत", "Bachat"]),
    fact(twelfth, ["Spending", "ख़र्च", "Kharch"]), fact(tenth, ["Work", "काम", "Kaam"]),
    ...(periodDetail(snapshot, i) ? [periodDetail(snapshot, i)!] : []),
  ].join("\n");

  const incomeRead = () => {
    const others = eleventh.occupants.filter((p) => p.planet !== eleventh.lord!.planet);
    const lordHome = eleventh.lord!.house === 11 ? ["its own house", "अपने ही घर", "apne hi ghar"][i]! : home(eleventh.lord!.house);
    return [`Put simply: your chart ties earning to ${incomeTheme[0]}, because the ruler of your income house, ${name(eleventh.lord!)}, sits in ${lordHome}.`,
      `सीधी बात: आपकी कुंडली में कमाई ${incomeTheme[1]} से जुड़ती दिखती है, क्योंकि कमाई वाले घर का मालिक ${name(eleventh.lord!)} ${lordHome} में है।`,
      `Seedhi baat: aapki kundali mein kamai ${incomeTheme[2]} se judti dikhti hai, kyunki kamai wale ghar ka malik ${name(eleventh.lord!)} ${lordHome} mein hai.`][i]!
      + (others.length > 1 ? [` ${list(others.map(name), 0)} also sit in the income house, a sign that money can come from more than one source.`,
        ` ${list(others.map(name), 1)} भी कमाई वाले घर में हैं, जो कमाई के एक से ज़्यादा ज़रियों का इशारा है।`,
        ` ${list(others.map(name), 2)} bhi kamai wale ghar mein baithe hain, jo kamai ke ek se zyada zariyon ka ishara hai.`][i]!
        : others.length ? [` ${name(others[0]!)} in the income house keeps earning an active part of your life.`,
          ` कमाई वाले घर में ${name(others[0]!)} होने से कमाई ज़िंदगी का सक्रिय हिस्सा रहती है।`,
          ` Kamai wale ghar mein ${name(others[0]!)} hone se kamai zindagi ka active hissa rehti hai.`][i]! : "");
  };
  const savingsRead = () => leaky ? [
    `Saving takes a bit more effort: the ruler of your savings house, ${name(second.lord!)}, sits in ${home(second.lord!.house)}, so money can leave as easily as it comes.`,
    `बचत थोड़ी मेहनत माँगती है: बचत वाले घर का मालिक ${name(second.lord!)} ${home(second.lord!.house)} में है, तो पैसा जितनी आसानी से आता है, उतनी आसानी से जा भी सकता है।`,
    `Bachat thodi mehnat maangti hai: bachat wale ghar ka malik ${name(second.lord!)} ${home(second.lord!.house)} mein hai, to paisa jitni aasani se aata hai, utni aasani se ja bhi sakta hai.`][i]! : [
    `For savings the chart is supportive: the ruler of your savings house, ${name(second.lord!)}, sits in ${home(second.lord!.house)}, linking what you keep with ${MONEY_HOUSE[second.lord!.house - 1]![0]}.`,
    `बचत के लिए कुंडली साथ देती है: बचत वाले घर का मालिक ${name(second.lord!)} ${home(second.lord!.house)} में है, जो जमा पैसे को ${MONEY_HOUSE[second.lord!.house - 1]![1]} से जोड़ता है।`,
    `Bachat ke liye kundali saath deti hai: bachat wale ghar ka malik ${name(second.lord!)} ${home(second.lord!.house)} mein hai, jo jama paise ko ${MONEY_HOUSE[second.lord!.house - 1]![2]} se jodta hai.`][i]!;
  // Work advice for the seeker's own situation; with none known, both cases in one line, never a bare "take paid work".
  const workAdvice = (): string => ({
    job: [`In a job, ask for the work that uses ${work[0]}, and keep a short note of what it achieved, so it is linked to you.`,
      `नौकरी में वह ज़िम्मेदारी माँगिए जिसमें ${work[1]} लगे, और उसका नतीजा लिखकर रखिए, ताकि काम आपके नाम से जुड़े।`,
      `Naukri mein woh zimmedari maangiye jismein ${work[2]} lage, aur uska result likh kar rakhiye, taaki kaam aapke naam se jude.`][i]!,
    self: [`With your own work, test one offer built on ${work[0]} with a few clients before putting more into it.`,
      `अपने काम में, ${work[1]} पर बनी एक सर्विस पहले कुछ क्लाइंट के साथ परखिए, उसके बाद ही उसमें ज़्यादा लगाइए।`,
      `Apne kaam mein, ${work[2]} par bani ek service pehle kuch clients ke saath parakhiye, uske baad hi usmein zyada lagaiye.`][i]!,
    student: [`While you're studying, building skill in ${work[0]} matters more than earning; a project or internship is a good start.`,
      `पढ़ाई के दौरान कमाई से ज़्यादा ${work[1]} वाला हुनर बनाना ज़रूरी है; कोई प्रोजेक्ट या इंटर्नशिप अच्छी शुरुआत है।`,
      `Padhai ke dauraan kamai se zyada ${work[2]} wala hunar banana zaroori hai; koi project ya internship achhi shuruaat hai.`][i]!,
    none: [`While you look for work, aim for roles that use ${work[0]}; that is where your chart points.`,
      `काम ढूँढते हुए ऐसे काम पर ध्यान दीजिए जिसमें ${work[1]} लगे; कुंडली उसी तरफ़ इशारा करती है।`,
      `Kaam dhoondhte hue aise kaam par dhyan dijiye jismein ${work[2]} lage; kundali usi taraf ishara karti hai.`][i]!,
  } as const)[context ?? "none"];

  const replies: Record<MoneyFacet, () => string[]> = {
    overview: () => [incomeRead(), savingsRead(), context ? workAdvice() : ASK_CONTEXT[i]!],
    income: () => {
      const gap = combustGap(chart, tenth.lord!);
      const direct = tenth.lord!.house === 11;
      return [
        [`For the kind of work: your career ruler, ${name(tenth.lord!)}, ${direct ? "sits right in your income house, so your work and your earnings are closely tied" : `sits in ${home(tenth.lord!.house)}`}. ${name(tenth.lord!)} is linked with ${work[0]}, so that's the direction worth trying.`,
          `काम की बात करें तो: करियर वाले घर का मालिक ${name(tenth.lord!)} ${direct ? "सीधे कमाई वाले घर में है, यानी काम और कमाई आपस में जुड़े हैं" : `${home(tenth.lord!.house)} में है`}। ${name(tenth.lord!)} ${work[1]} से जुड़ा है, तो यही दिशा आज़माने लायक है।`,
          `Kaam ki baat karein to: career wale ghar ka malik ${name(tenth.lord!)} ${direct ? "seedhe kamai wale ghar mein hai, yaani kaam aur kamai aapas mein jude hain" : `${home(tenth.lord!.house)} mein hai`}. ${name(tenth.lord!)} ${work[2]} se juda hai, to yahi disha aazmaane layak hai.`][i]!
        + (gap !== undefined ? [` It sits very close to the Sun (combust), so your work can go unnoticed at first; make it visible.`,
          ` यह Sun के बहुत पास (अस्त) है, तो काम पहले नज़र से छूट सकता है; उसे लोगों तक पहुँचाइए।`,
          ` Yeh Sun ke bahut paas (asta) hai, to kaam pehle nazar se chhoot sakta hai; use logon tak pahunchaiye.`][i]! : ""),
        // Advice waits for the seeker's situation: asked once, then given for both cases rather than asked again.
        context ? workAdvice() : said.has("overview") ? [
          `If you're in a job, ask for work that uses ${work[0]}; if you run your own, test one such offer with a few clients first.`,
          `नौकरी में हैं तो ऐसी ज़िम्मेदारी माँगिए जिसमें ${work[1]} लगे; अपना काम है तो ऐसी एक सर्विस पहले कुछ क्लाइंट के साथ परखिए।`,
          `Naukri mein hain to aisi zimmedari maangiye jismein ${work[2]} lage; apna kaam hai to aisi ek service pehle kuch clients ke saath parakhiye.`][i]! : ASK_CONTEXT[i]!,
      ];
    },
    savings: () => [
      (said.has("overview") ? "" : savingsRead() + " ") + [
        `Spending looks likely to go on ${spendTheme[0]}; see whether that matches your actual spending.`,
        `ख़र्च का रुख़ ${spendTheme[1]} दिखता है; देखिए यह आपके असली ख़र्च से मेल खाता है या नहीं।`,
        `Kharch ka rukh ${spendTheme[2]} dikhta hai; dekhiye yeh aapke asli kharch se mel khata hai ya nahi.`][i]!,
      leaky ? [`One simple rule may help: ${context === "student" ? "whenever money comes in, even pocket money" : "the day money comes in"}, set a small part aside first and spend after.`,
        `एक सीधा नियम काम आ सकता है: ${context === "student" ? "जब भी पैसा आए, पॉकेट मनी भी" : "जिस दिन पैसा आए"}, पहले थोड़ा अलग रखिए, ख़र्च बाद में।`,
        `Ek seedha niyam kaam aa sakta hai: ${context === "student" ? "jab bhi paisa aaye, pocket money bhi" : "jis din paisa aaye"}, pehle thoda alag rakhiye, kharch baad mein.`][i]!
        : ["Money tends to stay when it has a set place to go, so give your savings one.", "पैसा तब टिकता है जब उसकी जगह तय हो, तो बचत की जगह तय कर लीजिए।",
          "Paisa tab tikta hai jab uski jagah tay ho, to bachat ki jagah tay kar lijiye."][i]!,
      ["Where does most of your money go right now?", "अभी सबसे ज़्यादा पैसा कहाँ जाता है?", "Abhi sabse zyada paisa kahan jaata hai?"][i]!,
    ],
    stability: () => [
      snapshot.provenance.method.startsWith("western-") ? ["A Western chart has no calculation of life periods, so this reading gives no time frame.",
        "Western चार्ट में समय के दौर का हिसाब नहीं होता, इसलिए इसमें कोई समय नहीं दिया जाता।", "Western chart mein samay ke daur ka hisaab nahi hota, isliye ismein koi samay nahi diya jaata."][i]!
        : periodOutlook(snapshot, i, "money", !showDetails) ?? "",
      context === "student" ? [`For now, stability mostly means building a skill and keeping spending small.`,
        `अभी के लिए स्थिरता का मतलब है हुनर बनाना और ख़र्च छोटा रखना।`, `Abhi ke liye stability ka matlab hai hunar banana aur kharch chhota rakhna.`][i]!
        : [`Practically: keep a few months of essential expenses aside, and if you have costly debt, clear that first.`,
          `व्यावहारिक रूप से: कुछ महीनों के ज़रूरी ख़र्च जितना पैसा अलग रखिए, और महँगा क़र्ज़ हो तो पहले उसे उतारिए।`,
          `Practically: kuch mahinon ke zaroori kharch jitna paisa alag rakhiye, aur mehnga karz ho to pehle use utaariye.`][i]!,
      ADVISER[i]!,
    ],
    // "In simple words, what's my first step?": two or three sentences and one step the room has not given yet.
    step: () => [
      (leaky ? [`In simple words: your chart shows ways to earn; keeping the money may need more care.`,
        `आसान शब्दों में: कुंडली में कमाई के रास्ते दिखते हैं; पैसा टिकाने पर थोड़ा ज़्यादा ध्यान देना पड़ सकता है।`,
        `Simple words mein: kundali mein kamai ke raaste dikhte hain; paisa tikane par thoda zyada dhyan dena pad sakta hai.`]
        : [`In simple words: your chart shows ways both to earn and to save; it may just need a routine.`,
          `आसान शब्दों में: कुंडली में कमाई और बचत दोनों के रास्ते दिखते हैं; बस एक नियम बनाना पड़ सकता है।`,
          `Simple words mein: kundali mein kamai aur bachat dono ke raaste dikhte hain; bas ek routine banana pad sakta hai.`])[i]!
      + " " + [`First step: for the next 30 days, note every expense on your phone. That's all for now.`,
        `पहला कदम: अगले 30 दिन हर ख़र्च फ़ोन में लिखिए। अभी के लिए बस इतना।`,
        `Pehla step: agle 30 din har kharch phone mein likhiye. Abhi ke liye bas itna.`][i]!,
    ],
    // The seeker said what they do: advice for that situation, without repeating what was read before.
    context: () => [["Got it.", "अच्छा।", "Achha."][i]! + " " + workAdvice()],
    details: () => [[`Here are the chart facts behind these answers.`, `ये जवाब कुंडली की इन बातों पर आधारित हैं।`,
      `Yeh jawab kundali ki in baaton par based hain.`][i]!, detailBlock()],
  };
  const parts = replies[facet]().filter(Boolean);
  if (showDetails && facet !== "details") parts.push(detailBlock());
  return parts.join("\n\n");
}
