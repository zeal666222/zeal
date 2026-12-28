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
import { topicNotes, type TopicNoteKind } from "./topic-depth";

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
  // Vedic rooms: the current and next period in one or two sentences, with the engine's dates.
  const period = western ? undefined
    : sentences(periodOutlook(snapshot, i, topics.includes("wealth") ? "money" : topics.includes("relationships") && !topics.includes("career") ? "relationships" : "general") ?? "")
      .slice(0, 1).join(" ");
  // One short step: a topic's own step when it fits in one short sentence, otherwise a plain general one.
  const step = lines.map(({ step }) => step && sentences(step)[0]).find((line) => line && line.split(/\s+/u).length <= 28)
    ?? ["this week, write down one thing at work and one money habit you'd like to change, and start with the smaller one.",
      "इस हफ़्ते काम की एक बात और पैसे की एक आदत लिखिए जिसे आप बदलना चाहते हैं, और छोटी वाली से शुरू कीजिए।",
      "is hafte kaam ki ek baat aur paise ki ek aadat likhiye jise aap badalna chahte hain, aur chhoti wali se shuru kijiye."][i]!;
  return [
    opening,
    lines.map(({ topic, line }) => `**${LABEL[topic][i]}:** ${capital(line!.replace(LEAD_PREFIX, ""))}`).join("\n"),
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
const PLANET_NAMES = /\b(?:Sun|Moon|Mars|Mercury|Jupiter|Venus|Saturn|Rahu|Ketu|Uranus|Neptune|Pluto)\b/gu;

/** "Mera financial aur job ke baare mein batao" right after a reading that already covered work and money (28 Dec
 *  2026): said once, briefly, then a chart detail per topic that the earlier reading did not give (a different one
 *  each time it is asked again; a topic whose only new detail names a planet already used here is left out), then one
 *  question. When the chart has nothing new left, only the question. */
export function coveredTopicsFollowUp(snapshot: PrivateKundaliChart, topics: readonly string[], round: number, i: number,
  names: Names) {
  const asked = topics.filter((topic): topic is Topic => topic === "career" || topic === "wealth" || topic === "relationships");
  if (asked.length < 2) return undefined;
  // Each topic's detail names a different planet where the chart allows, so the two lines do not say the same thing, and
  // no detail given in an earlier round comes back: the rounds are replayed in order (the same chart gives the same picks).
  const planetsIn = (text: string) => text.match(PLANET_NAMES) ?? [];
  const candidates = asked.map((topic) => topicNotes(snapshot, topic, i, names).filter(({ kind }) => NEW_DETAIL.includes(kind))
    .sort((a, b) => NEW_DETAIL.indexOf(a.kind) - NEW_DETAIL.indexOf(b.kind)).map(({ text }) => text));
  const given = new Set<string>();
  let lines: string[] = [];
  for (let turn = 1; turn <= Math.max(1, round); turn++) {
    const used = new Set<string>();
    lines = asked.flatMap((topic, index) => {
      const note = candidates[index]!.find((text) => !given.has(text) && !planetsIn(text).some((planet) => used.has(planet)));
      if (!note) return [];
      given.add(note);
      for (const planet of planetsIn(note)) used.add(planet);
      return [`**${LABEL[topic][i]}:** ${note}`];
    });
  }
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
