// A money question in a room with a verified chart ("meri kundli ke hisaab se paison aur kamai mein kya dikh raha hai?")
// and its usual follow-ups: how to raise income, savings and spending, stability ahead, and "simple words mein, pehla
// step kya?". Live (zealer.co.in, Dec 2026) the first question got long D2 and D1 placement lists and every follow-up
// went to the model, which never sees the chart and so answered with the same generic budgeting checklist each time.
// Here each turn is one short consultant's answer read from the verified snapshot: the 11th house (income), the 2nd
// (what you keep), the 12th (spending), the 10th lord (the kind of work), and, in Vedic rooms, the current Vimshottari
// periods with the engine's own dates. Each follow-up adds what the earlier ones did not say. No amount, outcome, date
// of gain or investment product is ever named: where to invest is left to a registered adviser.
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import { dignity } from "./chart-comparison";
import { houseIn } from "./career-consultation";
import { planetLabel } from "./private-interpretation";
import { type Tri, combustGap, day, houseFacts, list } from "./topic-depth";

export type MoneyFacet = "overview" | "income" | "savings" | "stability" | "step";

/** What money is tied to when a money house's ruler sits in each house, in everyday words. */
const MONEY_HOUSE: Tri[] = [
  ["your own effort and how you present yourself", "आपकी अपनी मेहनत और पहचान", "aapki apni mehnat aur pehchaan"],
  ["family and money you have put aside", "परिवार और जोड़ा हुआ पैसा", "family aur joda hua paisa"],
  ["your skills, communication and short trips", "हुनर, बातचीत और छोटे सफ़र", "hunar, baatcheet aur chhote safar"],
  ["home, property and vehicles", "घर, प्रॉपर्टी और गाड़ी", "ghar, property aur gaadi"],
  ["learning, creative work and giving advice", "पढ़ाई, क्रिएटिव काम और सलाह देने वाले काम", "padhai, creative kaam aur salah dene wale kaam"],
  ["your job, daily expenses and loans", "नौकरी, रोज़ के ख़र्च और क़र्ज़", "naukri, roz ke kharch aur karz"],
  ["partners and business deals", "पार्टनर और बिज़नेस डील", "partner aur business deals"],
  ["shared money, insurance and sudden changes", "साझा पैसा, बीमा और अचानक बदलाव", "saajha paisa, insurance aur achanak badlav"],
  ["higher studies, travel and mentors", "आगे की पढ़ाई, सफ़र और राह दिखाने वाले लोगों", "aage ki padhai, travel aur raah dikhane wale logon"],
  ["your work and position", "काम और पद", "kaam aur pad"],
  ["friends, your network and income", "दोस्तों, जान-पहचान और कमाई", "doston, jaan-pehchaan aur kamai"],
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
/** The role a period lord plays for money in this chart, when it has one. */
const ROLE: Record<"second" | "eleventh" | "tenth" | "jupiter", Tri> = {
  second: ["the ruler of your savings house (2nd)", "आपके बचत वाले घर (दूसरे) का मालिक", "aapke bachat wale ghar (2nd house) ka malik"],
  eleventh: ["the ruler of your income house (11th)", "आपके कमाई वाले घर (ग्यारहवें) का मालिक", "aapke kamai wale ghar (11th house) ka malik"],
  tenth: ["the ruler of your work house (10th)", "आपके काम वाले घर (दसवें) का मालिक", "aapke kaam wale ghar (10th house) ka malik"],
  jupiter: ["the planet astrology links with growth in money", "ज्योतिष में पैसे की बढ़त से जुड़ा ग्रह", "astrology mein paise ki badhat se juda grah"],
};
const STEP: Tri = ["One small step: ", "एक छोटा कदम: ", "Ek chhota kadam: "];
const DETAILS: Tri = ["Chart details", "चार्ट की जानकारी", "Chart details"];
const RULER: Tri = ["ruler", "मालिक", "malik"];
const IN_IT: Tri = ["in it", "इसमें", "ismein"];
// Where to put money depends on facts a chart does not hold: this is said whenever stability or investing comes up.
const ADVISER: Tri = [
  "Where to save or invest depends on your income, loans and goals, which a chart doesn't show, so for that a registered financial adviser is the right person.",
  "पैसा कहाँ बचाएँ या लगाएँ, यह आपकी कमाई, क़र्ज़ और लक्ष्यों पर निर्भर है, जो कुंडली में नहीं दिखते; इसके लिए किसी रजिस्टर्ड फ़ाइनेंशियल एडवाइज़र से बात कीजिए।",
  "Paisa kahan bachayein ya lagayein, yeh aapki kamai, karz aur goals par depend karta hai, jo kundali mein nahi dikhte; iske liye kisi registered financial adviser se baat kijiye.",
];


/** One answer about money from the verified chart; `asked` lists the money answers the room has already given. */
export function moneyConsultation(snapshot: PrivateKundaliChart, facet: MoneyFacet, i: number, chartLabel: string,
  asked: readonly MoneyFacet[] = []) {
  const chart = snapshot.chart;
  const second = houseFacts(chart, 2);
  const eleventh = houseFacts(chart, 11);
  const twelfth = houseFacts(chart, 12);
  const tenth = houseFacts(chart, 10);
  if (!second?.lord || !eleventh?.lord || !twelfth?.lord || !tenth?.lord) return undefined;
  const chartName = chartLabel.split(" · ").slice(0, 2).join(" · ");
  const name = (p: { planet: string }) => planetLabel(p.planet);
  // Chart details stay short: one line per house the answer used, the chart named once, nothing the answer did not use.
  const ord = (house: number) => houseIn(house, i);
  const at = (house: number) => [`${ord(house)}`, `घर ${house}`, `${ord(house)}`][i]!;
  const fact = (facts: NonNullable<ReturnType<typeof houseFacts>>, label: Tri, first = false) =>
    `- ${label[i]}, ${at(facts.house)}${first ? ` (${chartName})` : ""}: ${facts.sign}; ${RULER[i]} ${name(facts.lord!)}, ${at(facts.lord!.house)}`
    + (facts.occupants.length ? `; ${IN_IT[i]} ${list(facts.occupants.map(name), i)}` : "");
  const details = (lines: string[]) => `**${DETAILS[i]}**\n${lines.join("\n")}`;
  const INCOME: Tri = ["Income", "कमाई", "Kamai"];
  const SAVINGS: Tri = ["Savings", "बचत", "Bachat"];
  const SPENDING: Tri = ["Spending", "ख़र्च", "Kharch"];
  const WORKS: Tri = ["Work", "काम", "Kaam"];
  const work = WORK[tenth.lord.planet] ?? WORK.Mercury!;
  const leaky = [6, 8, 12].includes(second.lord.house);
  const incomeTheme = MONEY_HOUSE[eleventh.lord.house - 1]!;
  const spendTheme = SPEND_HOUSE[twelfth.lord.house - 1]!;
  const periods = snapshot.summaries?.periods;
  // The period line in the answer and in the details is the same text: the same lords and the same engine dates.
  const periodText = periods?.antardashaEnds ? [
    `${planetLabel(periods.mahadasha)}–${planetLabel(periods.antardasha)} until ${day(periods.antardashaEnds, 0)}${periods.next ? `, then ${planetLabel(periods.next.mahadasha)}–${planetLabel(periods.next.antardasha)} until ${day(periods.next.ends, 0)}` : ""}`,
    `${planetLabel(periods.mahadasha)}–${planetLabel(periods.antardasha)} ${day(periods.antardashaEnds, 1)} तक${periods.next ? `, फिर ${planetLabel(periods.next.mahadasha)}–${planetLabel(periods.next.antardasha)} ${day(periods.next.ends, 1)} तक` : ""}`,
    `${planetLabel(periods.mahadasha)}–${planetLabel(periods.antardasha)} ${day(periods.antardashaEnds, 2)} tak${periods.next ? `, phir ${planetLabel(periods.next.mahadasha)}–${planetLabel(periods.next.antardasha)} ${day(periods.next.ends, 2)} tak` : ""}`,
  ][i]! : undefined;

  const replies: Record<MoneyFacet, () => string[]> = {
    overview: () => {
      const others = eleventh.occupants.filter((p) => p.planet !== eleventh.lord!.planet);
      return [
        [`Put simply: astrology reads income from the 11th house and savings from the 2nd. In your chart the ruler of the income house is ${name(eleventh.lord!)}, in your ${ord(eleventh.lord!.house)}, which astrology links with ${incomeTheme[0]}.`,
          `सीधी बात: ज्योतिष में कमाई ग्यारहवें घर से और बचत दूसरे घर से देखी जाती है। आपकी कुंडली में कमाई वाले घर का मालिक ${name(eleventh.lord!)} आपके ${ord(eleventh.lord!.house)} में है, जिसे ज्योतिष ${incomeTheme[1]} से जोड़ता है।`,
          `Seedhi baat: astrology kamai ko 11th house se aur bachat ko 2nd house se dekhti hai. Aapki kundali mein kamai wale ghar ka malik ${name(eleventh.lord!)} aapke ${ord(eleventh.lord!.house)} mein hai, jise astrology ${incomeTheme[2]} se jodti hai.`][i]!
        + (others.length ? [` ${list(others.map(name), 0)} also ${others.length > 1 ? "sit" : "sits"} in the income house, which astrology reads as an active place for earning.`,
          ` कमाई वाले घर में ${list(others.map(name), 1)} भी ${others.length > 1 ? "हैं" : "है"}, इसलिए ज्योतिष इस घर को कमाई के लिए सक्रिय मानता है।`,
          ` Kamai wale ghar mein ${list(others.map(name), 2)} bhi ${others.length > 1 ? "hain" : "hai"}, isliye astrology is ghar ko kamai ke liye active maanti hai.`][i]! : ""),
        [`The ruler of your savings house is ${name(second.lord!)}, in your ${ord(second.lord!.house)}, which astrology links with ${MONEY_HOUSE[second.lord!.house - 1]![0]}`,
          `बचत वाले घर का मालिक ${name(second.lord!)} आपके ${ord(second.lord!.house)} में है, जिसे ज्योतिष ${MONEY_HOUSE[second.lord!.house - 1]![1]} से जोड़ता है`,
          `Bachat wale ghar ka malik ${name(second.lord!)} aapke ${ord(second.lord!.house)} mein hai, jise astrology ${MONEY_HOUSE[second.lord!.house - 1]![2]} se jodti hai`][i]!
        + (leaky ? ["; that is read as money that can leave as easily as it comes, so setting savings aside first may help.",
          "; यानी पैसा जितनी आसानी से आए, उतनी आसानी से जा भी सकता है, इसलिए बचत पहले अलग रखना मदद कर सकता है।",
          "; yaani paisa jitni aasani se aaye, utni aasani se ja bhi sakta hai, isliye bachat pehle alag rakhna madad kar sakta hai."][i]!
          : [".", "।", "."][i]!),
        STEP[i] + ["write down every source your money comes from right now, even small ones, so you can see which one is worth growing.",
          "अभी पैसा जहाँ-जहाँ से आता है, छोटे से छोटा भी, एक जगह लिख लीजिए, ताकि दिखे कि किसे बढ़ाना है।",
          "abhi paisa jahan-jahan se aata hai, chhote se chhota bhi, ek jagah likh lijiye, taaki dikhe ki kise badhana hai."][i]!,
        ["Would you like to start with raising your income or with saving?", "आप पहले कमाई बढ़ाने पर बात करना चाहेंगे या बचत पर?",
          "Aap pehle kamai badhane par baat karna chahenge ya bachat par?"][i]!,
        details([fact(eleventh, INCOME, true), fact(second, SAVINGS)]),
      ];
    },
    income: () => {
      const gap = combustGap(chart, tenth.lord!);
      const direct = tenth.lord!.house === 11;
      return [
        [`Now the kind of work. Astrology looks at the ruler of the 10th house (work) for this: in your chart that is ${name(tenth.lord!)}, in your ${ord(tenth.lord!.house)}${direct ? ", the income house itself, which astrology reads as a close link between your work and your earnings" : ""}. ${name(tenth.lord!)} is linked with ${work[0]}.`,
          `अब काम की बात। किस तरह का काम ठीक रहेगा, यह ज्योतिष दसवें घर (काम) के मालिक से देखता है: आपकी कुंडली में यह ${name(tenth.lord!)} है, जो आपके ${ord(tenth.lord!.house)} में है${direct ? ", यानी सीधे कमाई वाले घर में, जिसे ज्योतिष काम और कमाई का नज़दीकी जुड़ाव मानता है" : ""}। ${name(tenth.lord!)} ${work[1]} से जुड़ा ग्रह है।`,
          `Ab kaam ki baat. Kis tarah ka kaam theek rahega, yeh astrology 10th house (kaam ka ghar) ke malik se dekhti hai: aapki kundali mein yeh ${name(tenth.lord!)} hai, jo aapke ${ord(tenth.lord!.house)} mein hai${direct ? ", yaani seedhe kamai wale ghar mein, jise astrology kaam aur kamai ka kareebi jod maanti hai" : ""}. ${name(tenth.lord!)} ${work[2]} se juda grah hai.`][i]!,
        [`With your income ruler, ${name(eleventh.lord!)}, in the ${ord(eleventh.lord!.house)}, the chart points towards ${work[0]}, especially where it connects with ${incomeTheme[0]}. Treat this as a direction to test, not a rule.`,
          `कमाई का मालिक ${name(eleventh.lord!)} ${ord(eleventh.lord!.house)} में है, इसलिए कुंडली ${work[1]} की तरफ़ इशारा करती है, ख़ासकर जहाँ उसका नाता ${incomeTheme[1]} से हो। इसे आज़माने लायक दिशा मानिए, कोई तय नियम नहीं।`,
          `Kamai ka malik ${name(eleventh.lord!)} ${ord(eleventh.lord!.house)} mein hai, isliye kundali ${work[2]} ki taraf ishara karti hai, khaaskar jahan uska naata ${incomeTheme[2]} se ho. Ise aazmaane layak disha maniye, koi fixed niyam nahi.`][i]!
        + (gap ? [` One thing astrology flags: ${name(tenth.lord!)} is very close to the Sun (combust), which is read as work that can go unnoticed, so make what you do visible.`,
          ` ज्योतिष एक बात पर ध्यान दिलाता है: ${name(tenth.lord!)} Sun के बहुत पास (अस्त) है, जिसे ऐसे पढ़ा जाता है कि आपका काम नज़र से छूट सकता है; इसलिए अपना काम लोगों तक पहुँचाइए।`,
          ` Astrology ek baat par dhyan dilati hai: ${name(tenth.lord!)} Sun ke bahut paas (asta) hai, jise aise padha jata hai ki aapka kaam nazar se chhoot sakta hai; isliye apna kaam logon tak pahunchaiye.`][i]! : ""),
        STEP[i] + [`this month, try one small paid task in ${work[0]}, and note what it brings in.`,
          `इस महीने ${work[1]} वाला एक छोटा पेड काम आज़माइए, और देखिए उससे कितना आया।`,
          `is mahine ${work[2]} wala ek chhota paid kaam try kijiye, aur dekhiye usse kitna aaya.`][i]!,
        ["Are you in a job right now, or do you work for yourself?", "अभी आप नौकरी में हैं या अपना काम करते हैं?",
          "Abhi aap naukri mein hain ya apna kaam karte hain?"][i]!,
        details([fact(tenth, WORKS, true), fact(eleventh, INCOME)]),
      ];
    },
    savings: () => [
      [`Now savings. The ruler of your savings house (2nd), ${name(second.lord!)}, sits in your ${ord(second.lord!.house)}, linked with ${MONEY_HOUSE[second.lord!.house - 1]![0]}. Your spending house (12th) is ${twelfth.sign}, and its ruler ${name(twelfth.lord!)} is in your ${ord(twelfth.lord!.house)}, which astrology connects with spending on ${spendTheme[0]}.`,
        `अब बचत की बात। बचत वाले घर (दूसरे) का मालिक ${name(second.lord!)} आपके ${ord(second.lord!.house)} में है, जो ${MONEY_HOUSE[second.lord!.house - 1]![1]} से जुड़ा है। ख़र्च वाला घर (बारहवाँ) ${twelfth.sign} है और उसका मालिक ${name(twelfth.lord!)} आपके ${ord(twelfth.lord!.house)} में है, जिसे ज्योतिष ${spendTheme[1]} होने वाले ख़र्च से जोड़ता है।`,
        `Ab bachat ki baat. Bachat wale ghar (2nd house) ka malik ${name(second.lord!)} aapke ${ord(second.lord!.house)} mein hai, jo ${MONEY_HOUSE[second.lord!.house - 1]![2]} se juda hai. Kharch wala ghar (12th house) ${twelfth.sign} hai aur uska malik ${name(twelfth.lord!)} aapke ${ord(twelfth.lord!.house)} mein hai, jise astrology ${spendTheme[2]} hone wale kharch se jodti hai.`][i]!,
      [`It's worth checking whether that matches your actual spending. ${leaky ? "With the savings ruler in a house of outgoings, astrology suggests a simple rule: save first, spend after." : "Astrology reads money as staying best when it has a clear place to go."}`,
        `देखिए कि यह आपके असली ख़र्च से मेल खाता है या नहीं। ${leaky ? "बचत का मालिक ख़र्च वाले घर में हो, तो ज्योतिष एक सीधा नियम सुझाता है: पहले बचाइए, फिर ख़र्च कीजिए।" : "ज्योतिष के हिसाब से पैसा तब टिकता है जब उसकी जगह तय हो।"}`,
        `Dekhiye ki yeh aapke asli kharch se mel khata hai ya nahi. ${leaky ? "Bachat ka malik kharch wale ghar mein ho, to astrology ek seedha niyam sujhati hai: pehle bachaiye, phir kharch kijiye." : "Astrology ke hisaab se paisa tab tikta hai jab uski jagah tay ho."}`][i]!,
      STEP[i] + ["the day money comes in, move a fixed part of it, whatever feels comfortable, into a separate account before spending anything.",
        "जिस दिन पैसा आए, उसी दिन उसका एक तय हिस्सा, जितना आराम से हो सके, अलग खाते में डाल दीजिए, ख़र्च उसके बाद।",
        "jis din paisa aaye, usi din uska ek tay hissa, jitna aaram se ho sake, alag account mein daal dijiye, kharch uske baad."][i]!,
      ["Where does most of your money go right now?", "अभी आपका सबसे ज़्यादा पैसा कहाँ जाता है?", "Abhi aapka sabse zyada paisa kahan jaata hai?"][i]!,
      details([fact(second, SAVINGS, true), fact(twelfth, SPENDING)]),
    ],
    stability: () => {
      const role = (planet: string) => planet === second.lord!.planet ? ROLE.second : planet === eleventh.lord!.planet ? ROLE.eleventh
        : planet === tenth.lord!.planet ? ROLE.tenth : planet === "Jupiter" ? ROLE.jupiter : undefined;
      const timing = periods && periodText ? (() => {
        const lords = [...new Set([periods.mahadasha, periods.antardasha, ...(periods.next ? [periods.next.antardasha] : [])])];
        const roles = lords.flatMap((planet) => { const value = role(planet); return value ? [`${planetLabel(planet)} ${[`is ${value[0]}`, `${value[1]} है`, `${value[2]} hai`][i]}`] : []; });
        const { mahadasha, antardasha, next } = periods;
        const antardashaEnds = periods.antardashaEnds!;
        const sameMain = next && next.mahadasha === mahadasha;
        const after = next ? [
          sameMain ? `, then ${planetLabel(next.antardasha)}'s sub-period until ${day(next.ends, 0)}` : `, then ${planetLabel(next.mahadasha)}–${planetLabel(next.antardasha)} until ${day(next.ends, 0)}`,
          sameMain ? `, फिर ${planetLabel(next.antardasha)} का छोटा दौर ${day(next.ends, 1)} तक` : `, फिर ${planetLabel(next.mahadasha)}–${planetLabel(next.antardasha)} ${day(next.ends, 1)} तक`,
          sameMain ? `, phir ${planetLabel(next.antardasha)} ka chhota daur ${day(next.ends, 2)} tak` : `, phir ${planetLabel(next.mahadasha)}–${planetLabel(next.antardasha)} ${day(next.ends, 2)} tak`,
        ][i]! : "";
        return [`For the years ahead, the dates your chart gives are its periods (dasha): you are in ${planetLabel(mahadasha)}'s main period, with ${planetLabel(antardasha)}'s sub-period until ${day(antardashaEnds, 0)}${after}.`,
          `आने वाले समय के लिए कुंडली जो तारीख़ें देती है, वे दशा की हैं: अभी ${planetLabel(mahadasha)} का बड़ा दौर है, और उसमें ${planetLabel(antardasha)} का छोटा दौर ${day(antardashaEnds, 1)} तक${after}।`,
          `Aane wale samay ke liye kundali jo tareekhein deti hai, woh dasha ki hain: abhi ${planetLabel(mahadasha)} ka bada daur hai, aur usmein ${planetLabel(antardasha)} ka chhota daur ${day(antardashaEnds, 2)} tak${after}.`][i]!
          + (roles.length ? ` ${roles.join("; ")}${[".", "।", "."][i]}` : "")
          + [" These dates come from the chart calculation; they don't promise any gain or loss.",
            " ये तारीख़ें चार्ट से निकली हैं; इनसे किसी फ़ायदे या नुक़सान का वादा नहीं होता।",
            " Yeh tareekhein chart ke calculation se hain; inse kisi fayde ya nuksaan ka vaada nahi hota."][i]!;
      })() : ["A Western chart has no dasha periods, so this reading gives no dates.", "Western चार्ट में दशा नहीं होती, इसलिए इसमें कोई तारीख़ नहीं दी जाती।",
        "Western chart mein dasha nahi hoti, isliye ismein koi tareekh nahi di jaati."][i]!;
      return [
        timing,
        [`Practically, three things usually help: money for a few months of essential expenses kept aside, costly debt paid off first, and one income source made stronger; from your chart, ${work[0]} is a good one to try.`,
          `व्यावहारिक रूप से तीन बातें आम तौर पर मदद करती हैं: कुछ महीनों के ज़रूरी ख़र्च जितना पैसा अलग, महँगा क़र्ज़ पहले ख़त्म, और कमाई का एक ज़रिया मज़बूत; आपकी कुंडली के हिसाब से ${work[1]} आज़माने लायक है।`,
          `Practical taur par teen cheezein aksar madad karti hain: kuch mahinon ke zaroori kharch jitna paisa alag, mehnga karz pehle khatam, aur kamai ka ek source mazboot; aapki kundali ke hisaab se ${work[2]} aazmaane layak hai.`][i]!,
        ADVISER[i]!,
        details([fact(tenth, WORKS, true), ...(periodText ? [`- ${["Periods (dasha)", "दशा", "Dasha"][i]}: ${periodText}`] : [])]),
      ];
    },
    step: () => [
      [`In simple words: astrology links your income with ${incomeTheme[0]}, and suggests spending may go on ${spendTheme[0]}; see how far that fits your life.`,
        `आसान शब्दों में: ज्योतिष आपकी कमाई को ${incomeTheme[1]} से जोड़ता है, और यह भी दिखाता है कि ख़र्च ${spendTheme[1]} हो सकता है; देखिए यह आपकी ज़िंदगी से कितना मेल खाता है।`,
        `Simple words mein: astrology aapki kamai ko ${incomeTheme[2]} se jodti hai, aur yeh bhi dikhati hai ki kharch ${spendTheme[2]} ho sakta hai; dekhiye yeh aapki zindagi se kitna mel khata hai.`][i]!,
      [`Your first step: for the next 30 days, note every expense on your phone. At the end of the month, pick the one biggest expense you can cut, and put that money into savings.`,
        `आपका पहला कदम: अगले 30 दिन हर ख़र्च फ़ोन में लिखिए। महीने के आख़िर में सबसे बड़ा एक ख़र्च चुनिए जिसे कम कर सकें, और उतना पैसा बचत में डाल दीजिए।`,
        `Aapka pehla step: agle 30 din har kharch phone mein likhiye. Mahine ke end mein sabse bada ek kharch chuniye jise kam kar sakein, aur utna paisa bachat mein daal dijiye.`][i]!,
      ...(asked.includes("income") ? [[`Once that is running, the next step is the small paid task in ${work[0]} we talked about.`,
        `यह चल पड़े, तो अगला कदम वही छोटा पेड काम है जिसकी बात हुई थी: ${work[1]}।`,
        `Yeh chal pade, to agla step wahi chhota paid kaam hai jiski baat hui thi: ${work[2]}.`][i]!] : []),
    ],
  };
  return replies[facet]().filter(Boolean).join("\n\n");
}
