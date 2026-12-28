// Broad and mixed-topic chart questions as a short consultation (Priya production cases, 27 Dec 2026).
// "Meri kundli dekh ke mere liye kuch suggest karo" got the D1 placement list and "Mera kuch batao financial related
// and job" got D2 and D10 house-by-house blocks: neither question had a consultation of its own, so both fell
// through to the chart renderer. These replies reuse the verified readings the single-topic consultations already
// build (career focus, money overview, relationships, Vimshottari periods), one line each, then one step and one
// question. Placements stay for "chart details" / "detail mein batao". No new chart facts are computed here.
import type { PrivateKundaliChart } from "@zeal/astrology/types";
import { careerConsultation } from "./career-consultation";
import { moneyConsultation } from "./money-consultation";
import { relationshipConsultation } from "./relationship-consultation";
import { periodOutlook } from "./period-outlook";
import { houseFacts, topicNotes, type TopicNoteKind } from "./topic-depth";
import { HOUSE_TOPICS, planetLabel } from "./private-interpretation";

type Names = Parameters<typeof careerConsultation>[3];
type Topic = "career" | "wealth" | "relationships";
const sentences = (text: string) => text.split(/(?<=[.?!।])\s+/u).filter(Boolean);
const firstParagraph = (text: string | undefined) => text?.split(/\n\n+/u)[0]?.trim();
const LEAD_PREFIX = /^(?:Put simply|Seedhi baat|सीधी बात):\s*|^Reading your chart,\s*/u;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const STEP_LINE = /^(?:One small step(?: for now)?|Abhi ke liye ek chhota kadam|Ek chhota kadam|अभी के लिए एक छोटा कदम|एक छोटा कदम):\s*/u;

const LABEL: Record<Topic, readonly [string, string, string]> = {
  career: ["Work", "काम", "Kaam"],
  wealth: ["Money", "पैसा", "Paisa"],
  relationships: ["Relationships", "रिश्ते", "Rishte"],
};

/** One plain line per topic, from that topic's own verified consultation. */
function topicLine(snapshot: PrivateKundaliChart, topic: Topic, i: number, consultantId: string | undefined, names: Names) {
  const western = snapshot.provenance.method.startsWith("western-");
  if (topic === "career") {
    const focus = careerConsultation(snapshot, i, consultantId, names, "focus");
    const [lead, why] = sentences(firstParagraph(focus) ?? "");
    // "Focus on work that uses …. Why, from your chart: your career grows best through …" → the second clause is the fact.
    // Keep the verified reason, without the timing clause after the dash, so the line stays short.
    const fact = why?.replace(/^(?:Why, from your chart|कुंडली से वजह|Kundali se wajah):\s*/u, "").split(/\s+—\s+/u)[0]?.replace(/[.।]?$/u, i === 1 ? "।" : ".");
    return { line: [lead, fact && capital(fact)].filter(Boolean).join(" "), step: focus?.split(/\n\n+/u).find((p) => STEP_LINE.test(p))?.replace(STEP_LINE, "") };
  }
  if (topic === "wealth") {
    const money = moneyConsultation(snapshot, "overview", i, western ? names.western : names.d1);
    return { line: sentences(firstParagraph(money)?.replace(LEAD_PREFIX, "") ?? "")[0] };
  }
  const love = relationshipConsultation(snapshot, i);
  return { line: sentences(firstParagraph(love) ?? "")[0],
    step: love?.split(/\n\n+/u).find((p) => STEP_LINE.test(p))?.replace(STEP_LINE, "") };
}

function compose(snapshot: PrivateKundaliChart, topics: readonly Topic[], i: number, consultantId: string | undefined, names: Names,
  opening: string, question: string) {
  const lines = topics.map((topic) => ({ topic, ...topicLine(snapshot, topic, i, consultantId, names) })).filter(({ line }) => line);
  if (!lines.length) return undefined;
  const western = snapshot.provenance.method.startsWith("western-");
  // Vedic rooms: the coming time in one sentence, in everyday words (no period names or dates).
  const period = western ? undefined
    : sentences(periodOutlook(snapshot, i, topics.includes("wealth") ? "money" : topics.includes("relationships") && !topics.includes("career") ? "relationships" : "general", true) ?? "")
      .slice(0, 1).join(" ");
  // One short step: a topic's own step when it fits in one short sentence, otherwise a plain general one.
  const step = lines.map(({ step }) => step && sentences(step)[0]).find((line) => line && line.split(/\s+/u).length <= 28)
    ?? ["this week, write down one thing at work and one money habit you'd like to change, and start with the smaller one.",
      "इस हफ़्ते काम की एक बात और पैसे की एक आदत लिखिए जिसे आप बदलना चाहते हैं, और छोटी वाली से शुरू कीजिए।",
      "is hafte kaam ki ek baat aur paise ki ek aadat likhiye jise aap badalna chahte hain, aur chhoti wali se shuru kijiye."][i]!;
  return [
    opening,
    lines.map(({ topic, line }) => `**${LABEL[topic][i]}:** ${capital(line!.replace(LEAD_PREFIX, ""))}`).join("\n")
      // Without a period line (Western rooms) the reading still says once that it is no promise.
      + (period ? "" : "\n" + ["Take this as a tendency, not a promise.", "इसे संकेत मानिए, वादा नहीं।", "Ise ishaara maaniye, vaada nahi."][i]),
    period ? `${["Right now", "अभी का दौर", "Abhi ka daur"][i]}: ${period} ${["Take this as a tendency, not a promise.", "इसे संकेत मानिए, वादा नहीं।", "Ise ishaara maaniye, vaada nahi."][i]}` : "",
    ["One small step: ", "एक छोटा कदम: ", "Ek chhota kadam: "][i] + step,
    question,
  ].filter(Boolean).join("\n\n");
}

/** "Meri kundli dekh ke kuch suggest karo": the two or three things that stand out, then one question. */
export function overviewConsultation(snapshot: PrivateKundaliChart, i: number, consultantId: string | undefined, names: Names) {
  return compose(snapshot, ["career", "wealth"], i, consultantId, names,
    ["Of course. I've looked at your chart; here's the short version of what stands out.",
      "ज़रूर। आपकी कुंडली देखी; जो सबसे ख़ास दिखता है, वह छोटे में यह है।",
      "Zaroor. Aapki kundali dekhi; jo sabse khaas dikhta hai, woh chhote mein yeh hai."][i]!,
    ["I can look at one of these more closely. Which matters most to you right now: work, money or relationships?",
      "इनमें से किसी एक को और ध्यान से देख सकते हैं। अभी आपके लिए सबसे ज़रूरी क्या है: काम, पैसा या रिश्ते?",
      "Inmein se kisi ek ko aur dhyan se dekh sakte hain. Abhi aapke liye sabse zaroori kya hai: kaam, paisa ya rishte?"][i]!);
}

/** "Mera kuch batao financial related and job": each topic asked, one line each, answered together. */
export function mixedTopicConsultation(snapshot: PrivateKundaliChart, topics: readonly string[], i: number, consultantId: string | undefined, names: Names) {
  const asked = topics.filter((topic): topic is Topic => topic === "career" || topic === "wealth" || topic === "relationships");
  if (asked.length < 2) return undefined;
  const names_ = asked.map((topic) => LABEL[topic][i]!.toLowerCase());
  const joined = [names_.join(" and "), names_.join(" और "), names_.join(" aur ")][i]!;
  return compose(snapshot, asked, i, consultantId, names,
    [`Here's ${joined} together, briefly, from your chart.`, `आपकी कुंडली से ${joined}, दोनों छोटे में।`, `Aapki kundali se ${joined}, dono chhote mein.`][i]!,
    asked.includes("career") && asked.includes("wealth")
      ? ["To go deeper, I'd like to know: are you in a job right now, running your own work, or studying?",
        "आगे की बात उसी हिसाब से होगी: अभी आप नौकरी करते हैं, अपना काम करते हैं, या पढ़ाई कर रहे हैं?",
        "Aage ki baat usi hisaab se hogi: aap abhi naukri karte hain, apna kaam karte hain, ya padhai kar rahe hain?"][i]!
      : ["Which of these should we look at more closely first?", "इनमें से पहले किसे और ध्यान से देखें?", "Inmein se pehle kise aur dhyan se dekhein?"][i]!);
}

// The verified notes a follow-up may add: never the house-ruler link (the short reading already gave it) and never the
// "no strong or weak planet" remark, which adds nothing to act on.
const NEW_DETAIL: readonly TopicNoteKind[] = ["varga", "strength", "aspect", "occupants"];
const PLANET_NAMES = /\b(?:Sun|Moon|Mars|Mercury|Jupiter|Venus|Saturn|Rahu|Ketu|North Node|South Node|Uranus|Neptune|Pluto)\b/gu;

const planetsIn = (text: string) => text.match(PLANET_NAMES) ?? [];
/** The details a covered-topics follow-up shows in a given round (1 = the first such reply). Each topic's detail names a
 *  different planet where the chart allows, so the lines do not say the same thing, and no detail given in an earlier
 *  round comes back: the rounds are replayed in order, so the same chart always gives the same picks. A later "simple
 *  words" follow-up recomputes exactly what was shown from this. */
function coveredPicks(snapshot: PrivateKundaliChart, asked: readonly Topic[], round: number, i: number, names: Names) {
  const candidates = asked.map((topic) => topicNotes(snapshot, topic, i, names).filter(({ kind }) => NEW_DETAIL.includes(kind))
    .sort((a, b) => NEW_DETAIL.indexOf(a.kind) - NEW_DETAIL.indexOf(b.kind)).map(({ text }) => text));
  const given = new Set<string>();
  let picks: { topic: Topic; text: string }[] = [];
  for (let turn = 1; turn <= Math.max(1, round); turn++) {
    const used = new Set<string>();
    picks = asked.flatMap((topic, index) => {
      const text = candidates[index]!.find((note) => !given.has(note) && !planetsIn(note).some((planet) => used.has(planet)));
      if (!text) return [];
      given.add(text);
      for (const planet of planetsIn(text)) used.add(planet);
      return [{ topic, text }];
    });
  }
  return picks;
}

/** "Mera financial aur job ke baare mein batao" right after a reading that already covered work and money (28 Dec
 *  2026): said once, briefly, then a chart detail per topic that the earlier reading did not give (a different one
 *  each time it is asked again; a topic whose only new detail names a planet already used here is left out), then one
 *  question. When the chart has nothing new left, only the question. */
export function coveredTopicsFollowUp(snapshot: PrivateKundaliChart, topics: readonly string[], round: number, i: number,
  names: Names, plain = false) {
  const asked = topics.filter((topic): topic is Topic => topic === "career" || topic === "wealth" || topic === "relationships");
  if (asked.length < 2) return undefined;
  // Normal consultation: what the new detail means for the topic, in everyday words; the placement is for "chart details".
  const lines = coveredPicks(snapshot, asked, round, i, names).map(({ topic, text }) => `**${LABEL[topic][i]}:** ${plain
    ? capital(["looking at your chart, ", "कुंडली को देखकर लगता है कि ", "kundali ko dekhkar lagta hai ki "][i]!
      + ((planetsIn(text)[0] && PLAIN[planetsIn(text)[0]!]) || PLAIN_DEFAULT).means[i]!.replaceAll("{area}", AREA[topic][i]!))
    : text}`);
  const names_ = asked.map((topic) => LABEL[topic][i]!.toLowerCase());
  const joined = [names_.join(" and "), names_.join(" और "), names_.join(" aur ")][i]!;
  const either = [names_.join(" or "), names_.join(" या "), names_.join(" ya ")][i]!;
  const question = [`Which shall we go into properly: ${either}?`, `इनमें से किस पर अच्छे से बात करें: ${either}?`,
    `Inmein se kis par achhe se baat karein: ${either}?`][i]!;
  if (!lines.length) {
    return [[`I've already covered ${joined} from your chart just above, so I won't repeat it.`,
      `${capital(joined)} पर आपकी कुंडली की बात ऊपर हो चुकी है, इसलिए उसे दोबारा नहीं दोहराते।`,
      `${capital(joined)} par aapki kundali ki baat upar ho chuki hai, isliye use dobara nahi dohraate.`][i]!, question].join("\n\n");
  }
  return [
    [`I covered ${joined} in the reading just above, so rather than repeat it, here is what else your chart shows.`,
      `${capital(joined)} पर ऊपर वाली रीडिंग में बात हो चुकी है; उसे दोहराने के बजाय, आपकी कुंडली से आगे की बात।`,
      `${capital(joined)} par upar wali reading mein baat ho chuki hai; use dohraane ke bajaye, aapki kundali se aage ki baat.`][i]!,
    lines.join("\n"),
    (lines.length > 1 ? ["Take these as tendencies, not promises.", "इन्हें संकेत मानिए, वादा नहीं।", "Inhe ishaara maaniye, vaada nahi."]
      : ["Take this as a tendency, not a promise.", "इसे संकेत मानिए, वादा नहीं।", "Ise ishaara maaniye, vaada nahi."])[i]!,
    question,
  ].join("\n\n");
}

// What a planet in a detail means for the area, in everyday words, and one practical habit that follows from it. A
// tendency, said as such; {area} is the topic ("money", "work"). Planets with no entry get the general line.
type Tri3 = readonly [string, string, string];
const AREA: Record<Topic, Tri3> = { career: ["work", "काम", "kaam"], wealth: ["money", "पैसे", "paise"], relationships: ["relationships", "रिश्तों", "rishton"] };
const PLAIN: Record<string, { means: Tri3; habit: Tri3 }> = {
  Sun: { means: ["with {area}, you do best when you take charge and your effort is visible.", "{area} के मामले में आप तब अच्छा करते हैं जब ज़िम्मेदारी लेते हैं और आपकी मेहनत दिखती है।", "{area} ke maamle mein aap tab achha karte hain jab zimmedari lete hain aur aapki mehnat dikhti hai."],
    habit: ["take ownership of one {area} decision this month and keep a short note of the result.", "इस महीने {area} से जुड़ा एक फ़ैसला अपनी ज़िम्मेदारी पर लीजिए और उसका नतीजा छोटे में लिख लीजिए।", "is mahine {area} se juda ek faisla apni zimmedari par lijiye aur uska nateeja chhote mein likh lijiye."] },
  Moon: { means: ["with {area}, your mood can sway your choices, so steadiness matters more than speed.", "{area} के मामले में मन का हाल आपके फ़ैसलों पर असर डाल सकता है, इसलिए जल्दी से ज़्यादा स्थिरता ज़रूरी है।", "{area} ke maamle mein mann ka haal aapke faislon par asar daal sakta hai, isliye jaldi se zyada sthirta zaroori hai."],
    habit: ["make {area} decisions on a calm day, not right after a good or bad mood.", "{area} के फ़ैसले शांत दिन पर लीजिए, बहुत अच्छे या बुरे मूड के तुरंत बाद नहीं।", "{area} ke faisle shaant din par lijiye, bahut achhe ya bure mood ke turant baad nahi."] },
  Mars: { means: ["with {area}, you take initiative and act quickly; that courage is a strength, and haste is the thing to watch.", "{area} के मामले में आप पहल करते हैं और जल्दी कदम उठाते हैं; यह हिम्मत आपकी ताक़त है, बस जल्दबाज़ी से बचना है।", "{area} ke maamle mein aap pehal karte hain aur jaldi kadam uthate hain; yeh himmat aapki taaqat hai, bas jaldbaazi se bachna hai."],
    habit: ["before any big {area} decision, wait one day and write down why you want it.", "{area} से जुड़ा कोई बड़ा फ़ैसला लेने से पहले एक दिन रुकिए और लिख लीजिए कि आप यह क्यों चाहते हैं।", "{area} se juda koi bada faisla lene se pehle ek din rukiye aur likh lijiye ki aap yeh kyun chahte hain."] },
  Mercury: { means: ["with {area}, thinking things through, comparing and talking them over works best for you.", "{area} के मामले में सोच-समझकर, तुलना करके और बात करके चलना आपके लिए सबसे अच्छा रहता है।", "{area} ke maamle mein soch-samajhkar, tulna karke aur baat karke chalna aapke liye sabse achha rehta hai."],
    habit: ["compare two options on paper before you decide anything about {area}.", "{area} पर कुछ भी तय करने से पहले दो विकल्पों की तुलना काग़ज़ पर कीजिए।", "{area} par kuch bhi tay karne se pehle do vikalpon ki tulna kaagaz par kijiye."] },
  Jupiter: { means: ["with {area}, good judgement and good advice help you grow steadily.", "{area} के मामले में समझदारी और सही सलाह से आप धीरे-धीरे आगे बढ़ते हैं।", "{area} ke maamle mein samajhdaari aur sahi salah se aap dheere-dheere aage badhte hain."],
    habit: ["before a {area} decision, ask one person you trust for their view.", "{area} के किसी फ़ैसले से पहले किसी भरोसेमंद व्यक्ति की राय लीजिए।", "{area} ke kisi faisle se pehle kisi bharosemand vyakti ki raay lijiye."] },
  Venus: { means: ["with {area}, comfort and the things you enjoy play a big part in your choices.", "{area} के मामले में आराम और पसंद की चीज़ें आपके फ़ैसलों में बड़ी भूमिका निभाती हैं।", "{area} ke maamle mein aaraam aur pasand ki cheezein aapke faislon mein badi bhoomika nibhaati hain."],
    habit: ["notice which {area} choices you make for comfort, and check each against a limit you set in advance.", "देखिए कि {area} के कौन-से फ़ैसले आप आराम के लिए लेते हैं, और हर एक को पहले से तय सीमा से मिलाइए।", "dekhiye ki {area} ke kaun-se faisle aap aaraam ke liye lete hain, aur har ek ko pehle se tay seema se milaiye."] },
  Saturn: { means: ["with {area}, results come slowly but last; patience and routine pay off.", "{area} के मामले में नतीजे धीरे आते हैं पर टिकते हैं; धैर्य और नियमितता काम आती है।", "{area} ke maamle mein nateeje dheere aate hain par tikte hain; dhairya aur niyamitta kaam aati hai."],
    habit: ["pick one small {area} routine and keep it every week for three months.", "{area} की एक छोटी आदत चुनिए और तीन महीने तक हर हफ़्ते निभाइए।", "{area} ki ek chhoti aadat chuniye aur teen mahine tak har hafte nibhaiye."] },
  Rahu: { means: ["with {area}, new and unusual paths attract you; the pull to want more quickly is the thing to watch.", "{area} के मामले में नए और अलग रास्ते आपको खींचते हैं; जल्दी ज़्यादा पाने की चाह पर नज़र रखनी है।", "{area} ke maamle mein naye aur alag raaste aapko kheenchte hain; jaldi zyada paane ki chahat par nazar rakhni hai."],
    habit: ["try a new {area} idea only on a small scale first, with a limit you set in advance.", "{area} का कोई नया विचार पहले छोटे स्तर पर, पहले से तय सीमा के साथ आज़माइए।", "{area} ka koi naya idea pehle chhote star par, pehle se tay seema ke saath aazmaiye."] },
  Ketu: { means: ["with {area}, you may care less about show and more about what really matters to you.", "{area} के मामले में आपको दिखावे से ज़्यादा वह मायने रखता है जो सच में ज़रूरी है।", "{area} ke maamle mein aapko dikhawe se zyada woh maayne rakhta hai jo sach mein zaroori hai."],
    habit: ["write down the one {area} goal that matters most to you and let the rest wait.", "{area} का वह एक लक्ष्य लिखिए जो आपके लिए सबसे ज़रूरी है, बाक़ी को रुकने दीजिए।", "{area} ka woh ek lakshya likhiye jo aapke liye sabse zaroori hai, baaki ko rukne dijiye."] },
};
PLAIN["North Node"] = PLAIN.Rahu!;
PLAIN["South Node"] = PLAIN.Ketu!;
const PLAIN_DEFAULT = { means: ["this is one more influence on {area}, best read together with the rest of your chart.", "यह {area} पर एक और असर है, जिसे बाक़ी कुंडली के साथ पढ़ना बेहतर है।", "yeh {area} par ek aur asar hai, jise baaki kundali ke saath padhna behtar hai."] as Tri3,
  habit: ["notice for a month how your {area} choices are made, and write down one pattern you see.", "एक महीने तक देखिए कि {area} के फ़ैसले कैसे होते हैं, और एक पैटर्न लिख लीजिए।", "ek mahine tak dekhiye ki {area} ke faisle kaise hote hain, aur ek pattern likh lijiye."] as Tri3 };

/** "Paisa par detail mein batao, simple words mein iska practical matlab kya hai?" right after a covered-topics reply
 *  (28 Dec 2026): the detail that reply gave for the topic named (each topic when none is named), in everyday words, and
 *  the practical habit that follows from it. The detail is recomputed from the chart and the round, so it is the one
 *  the seeker just read, not the older broad reading. */
export function explainCoveredDetail(snapshot: PrivateKundaliChart, topics: readonly string[], round: number,
  topic: string | undefined, i: number, names: Names, plain = false) {
  const asked = topics.filter((t): t is Topic => t === "career" || t === "wealth" || t === "relationships");
  const picks = coveredPicks(snapshot, asked, round, i, names).filter((pick) => !topic || pick.topic === topic);
  if (!picks.length) return undefined;
  const fill = (text: string, area: string) => text.replaceAll("{area}", area);
  const blocks = picks.map(({ topic: t, text }) => {
    const planet = planetsIn(text)[0];
    const plain = (planet && PLAIN[planet]) || PLAIN_DEFAULT;
    const area = AREA[t][i]!;
    const means = capital(fill(plain.means[i]!, area));
    const habit = capital(fill(plain.habit[i]!, area));
    const said = planet && !plain ? [`The ${planet} detail above`, `ऊपर वाली ${planet} की बात`, `Upar wali ${planet} ki baat`][i]! : ["The detail above", "ऊपर वाली बात", "Upar wali baat"][i]!;
    return (picks.length > 1 ? `**${LABEL[t][i]}:** ` : "")
      + [`${said}, in simple words: ${means}`, `${said}, आसान शब्दों में: ${means}`, `${said}, simple words mein: ${means}`][i]!
      + "\n" + [`In practice: ${habit}`, `व्यावहारिक मतलब: ${habit}`, `Practical matlab: ${habit}`][i]!;
  });
  return [
    blocks.join("\n\n"),
    ["Take this as a tendency, not a promise.", "इसे संकेत मानिए, वादा नहीं।", "Ise ishaara maaniye, vaada nahi."][i]!,
  ].join("\n\n");
}

// A guidance follow-up adds a supporting house the topic reading does not discuss: for work the 6th (daily work and
// routine) and the 3rd (effort and skills); for money the 9th (support and good fortune) and the 6th (loans and daily
// expenses); for relationships the 5th (affection and romance) and the 11th (friends and social circle).
const SUPPORT: Record<Topic, readonly (readonly [number, Tri3])[]> = {
  career: [[6, ["daily work and routine", "रोज़ का काम और रूटीन", "roz ka kaam aur routine"]],
    [3, ["effort and skills", "मेहनत और हुनर", "mehnat aur hunar"]],
    [11, ["networks and gains", "नेटवर्क और फ़ायदा", "network aur fayda"]],
    [2, ["earnings and savings", "कमाई और बचत", "kamai aur bachat"]],
    [1, ["your own nature", "आपका अपना स्वभाव", "aapka apna swabhav"]]],
  wealth: [[9, ["support and good fortune", "साथ और भाग्य", "saath aur bhagya"]],
    [6, ["loans and daily expenses", "क़र्ज़ और रोज़ के खर्च", "karz aur roz ke kharche"]],
    [11, ["gains and earnings", "फ़ायदा और कमाई", "fayda aur kamai"]],
    [12, ["spending", "खर्च", "kharche"]]],
  relationships: [[5, ["affection and romance", "प्यार और लगाव", "pyaar aur lagaav"]],
    [11, ["friends and social circle", "दोस्त और मेल-जोल", "dost aur mel-jol"]],
    [4, ["home and family", "घर और परिवार", "ghar aur parivaar"]],
    [1, ["your own nature", "आपका अपना स्वभाव", "aapka apna swabhav"]]],
};
const GUIDANCE_QUESTION: Record<Topic, Tri3> = {
  career: ["Which work decision is on your mind right now?", "अभी काम से जुड़ा कौन-सा फ़ैसला मन में है?", "Abhi kaam se juda kaunsa faisla mann mein hai?"],
  wealth: ["Which money decision is on your mind right now?", "अभी पैसे से जुड़ा कौन-सा फ़ैसला मन में है?", "Abhi paise se juda kaunsa faisla mann mein hai?"],
  relationships: ["What is on your mind about this relationship right now?", "अभी रिश्ते को लेकर मन में क्या है?", "Abhi rishte ko lekar mann mein kya hai?"],
};

/** "Give me career guidance" after the career reading (owner review, 28 Dec 2026): before, the blind model answered
 *  with generic advice. Now: said once that the reading is above, then one chart fact it did not give (a supporting
 *  house's ruler; the next one each time it is asked again), what it means in everyday words, one practical step, no
 *  promise, one question. When both supporting houses have been given, one more practical step, nothing repeated. */
export function guidanceFollowUp(snapshot: PrivateKundaliChart, topic: string, round: number, i: number, _names: Names) {
  if (topic !== "career" && topic !== "wealth" && topic !== "relationships") return undefined;
  const western = snapshot.provenance.method.startsWith("western-");
  const name = AREA[topic][i]!;
  const promise = ["Take this as a tendency, not a promise.", "इसे संकेत मानिए, वादा नहीं।", "Ise ishaara maaniye, vaada nahi."][i]!;
  // Each round reads a part of the chart whose ruler has not been read in an earlier round, so no point repeats.
  const used = new Set<string>();
  const fresh = SUPPORT[topic].flatMap((entry) => {
    const ruler = houseFacts(snapshot.chart, entry[0])?.lord;
    if (!ruler || used.has(ruler.planet)) return [];
    used.add(ruler.planet);
    return [{ entry, ruler }];
  });
  const pick = fresh[Math.max(1, round) - 1];
  const support = pick?.entry;
  const lord = pick?.ruler;
  const fill = (text: string) => capital(text.replaceAll("{area}", name));
  if (!support || !lord) {
    const tenth = houseFacts(snapshot.chart, topic === "career" ? 10 : topic === "wealth" ? 2 : 7)?.lord?.planet;
    const habit = fill(((tenth && PLAIN[tenth]) || PLAIN_DEFAULT).habit[i]!);
    return [[`Your ${name} reading is just above, and I won't repeat it. One practical step from it: ${habit}`,
      `${capital(name)} की रीडिंग ऊपर है, उसे दोहराते नहीं। उसी से एक व्यावहारिक कदम: ${habit}`,
      `${capital(name)} ki reading upar hai, use dohraate nahi. Usi se ek practical kadam: ${habit}`][i]!,
      promise, GUIDANCE_QUESTION[topic][i]!].join("\n\n");
  }
  // One new point in everyday words, read from that part of the chart: no house numbers, planets or rulers in normal
  // consultation (owner review, 28 Dec 2026); the placement stays for "chart details".
  const chart = western ? ["your chart", "आपके चार्ट", "aapke chart"][i]! : ["your chart", "आपकी कुंडली", "aapki kundali"][i]!;
  const plain = PLAIN[lord.planet] ?? PLAIN_DEFAULT;
  const meaning = fill(plain.means[i]!);
  const lower = i === 1 ? meaning : meaning.charAt(0).toLowerCase() + meaning.slice(1);
  const fact = [`One new thing beyond the reading above: looking at ${chart}, ${lower}`,
    `ऊपर की रीडिंग से आगे एक नई बात: ${chart} को देखकर लगता है कि ${lower}`,
    `Upar wali reading se aage ek nayi baat: ${chart} ko dekhkar lagta hai ki ${lower}`][i]!;
  const means = "";
  const step = [`One step: ${fill(plain.habit[i]!)}`, `एक कदम: ${fill(plain.habit[i]!)}`, `Ek kadam: ${fill(plain.habit[i]!)}`][i]!;
  return [fact + means, step + " " + promise, GUIDANCE_QUESTION[topic][i]!].join("\n\n");
}
