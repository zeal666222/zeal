// Repeat questions and "simple words" follow-ups in the same chat (offline audit, 26 Dec 2026).
// Before: asking an astrologer the same question again produced a long house-by-house list; a repeated money or
// numerology question returned the identical full reply; and "simple words mein samjhao" after a chart reading went
// to the model, which cannot see the chart, so it answered generically.
// A repeat of a question the app answered locally now gets one brief line that points to the answer above and offers
// to go deeper or to simplify; a repeat the model answered tells the model to do the same. "Simple words" after a
// chart reading restates that reading's own first sentence and its small step, nothing new.
import type { ConversationLanguage } from "./multilingual";

type Row = { sender_id: string; content: string };
type Tri = readonly [string, string, string];
const index = (language: ConversationLanguage) => language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;
const norm = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The consultant's answer when the seeker repeats their last question word for word, if there is one. Only an
 *  immediate repeat counts: after another turn (a consent change, a correction) the same words are a new request. */
export function repeatedQuestion(rows: readonly Row[], userId: string, consultantId: string, text: string) {
  const asked = norm(text);
  // Short acknowledgements ("ok", "haan", "thanks") are not repeat questions.
  if (asked.split(" ").length < 3 || asked.length < 10) return undefined;
  let last = rows.length - 1;
  while (last >= 0 && rows[last]!.sender_id !== userId) last--;
  // The question, then the consultant's answer, and nothing since (no consent prompt or other turn in between).
  if (last < 0 || last !== rows.length - 2 || norm(rows[last]!.content) !== asked) return undefined;
  const answer = rows[last + 1]!;
  return answer.sender_id === consultantId ? answer.content : undefined;
}

/** "Read my kundli", "compare my Vedic and Western charts", "kundali dikhao": a request for the chart itself. */
export const asksForChart = (text: string) => /\b(?:read|show|make|draw|cast|compare|generate|open|dikhao|dikhaiye|banao|banaiye|padho)\b[^.?!]*\b(?:kundli|kundali|charts?)\b|\b(?:kundli|kundali|charts?)\b[^.?!]*\b(?:dikhao|dikhaiye|banao|banaiye|padho)\b|कुंडली (?:दिखाइए|दिखाओ|बनाइए|बनाओ)/iu.test(text);

/** An answer that gave a result (a chart reading, a numerology number), not a consent or input request. */
export const answeredWithResult = (reply: string) => isConsultationReading(reply)
  || reply.startsWith("**Private numerology**") && /\n- [^\n]+ — \d/u.test(reply);

const TOPICS: [RegExp, Tri][] = [
  [/\b(?:money|paisa|paise|paison|kamai|income|finances?|savings?|bachat)\b|पैस|कमाई|बचत/iu, ["money ", "पैसे का ", "paise ka "]],
  [/\b(?:careers?|jobs?|naukri|work|business)\b|करियर|नौकरी/iu, ["career ", "करियर का ", "career ka "]],
  [/\b(?:marriage|shaadi|relationships?|rishte|rishton|love|partner)\b|शादी|रिश्त/iu, ["relationship ", "रिश्तों का ", "rishton ka "]],
  [/\b(?:health|sehat)\b|सेहत|स्वास्थ्य/iu, ["health ", "सेहत का ", "sehat ka "]],
  [/\b(?:life path|personal year|expression|naam ka|name number)\b|नामांक|साल कैसा/iu, ["number ", "नंबर का ", "number ka "]],
];

/** One brief line for a question the app already answered just above. */
export function repeatReply(text: string, language: ConversationLanguage) {
  const label = TOPICS.find(([pattern]) => pattern.test(text))?.[1] ?? ["", "", ""] as const;
  return [
    `You asked this ${label[0]}question just above, and my answer is there. Would you like me to go deeper into one part of it, or put it more simply?`,
    `यह ${label[1]}सवाल आपने अभी ऊपर पूछा था, और जवाब वहीं है। किसी एक बात को और गहराई से देखना चाहेंगे, या मैं उसे आसान शब्दों में छोटा करके बताऊँ?`,
    `Yeh ${label[2]}sawaal aapne abhi upar pucha tha, aur jawab wahin hai. Kisi ek baat ko aur detail mein dekhna chahenge, ya main use simple words mein chhota karke bataun?`,
  ][index(language)]!;
}

/** The brief line above: follow-ups after it ("haan, detail mein batao") continue the answer before it. */
export const isRepeatReply = (text: string) => /question just above, and my answer is there|सवाल आपने अभी ऊपर पूछा था, और जवाब वहीं है|sawaal aapne abhi upar pucha tha, aur jawab wahin hai/u.test(text);

/** A "simple words" or "first step" reply built from a reading: later follow-ups refer to that reading, not to it. */
export const isFollowUpReply = (text: string) =>
  /^\*\*[^\n]+\*\*\n(?:In simple words: |आसान शब्दों में: |Simple words mein: |Your first step: |आपका पहला कदम: |Aapka pehla kadam: )/u.test(text);

/** For the model: the same question was answered above, so the reply is brief and adds one new angle. */
export const REPEAT_NOTE = "\nTHIS TURN: The seeker asked this same question earlier in this chat, and your answer is above. Reply in two or three sentences: recall the main point of that answer briefly, then offer one new angle or ask which part to go deeper into. Do not repeat the earlier answer.";

// "Simple words mein samjhao", "explain that simply", "samajh nahi aaya": a request to restate, not a new question.
const SIMPLER = /\b(?:simple|simply|simpler|aasaan|aasan|asaan|easy words|plain words|seedhe shabdon|short mein|in short|samajh nahi aaya|samjha nahi|didn'?t (?:understand|get it)|too (?:long|complicated))\b|आसान|सरल|समझ नहीं आया|छोटे में/iu;
// "Explain in simple Hinglish" asks for a language, not a shorter reading.
const LANGUAGE_ASK = /\b(?:hinglish|hindi|english|roman|devanagari|script)\b|हिंदी|हिन्दी|अंग्रेज़ी/iu;
export const asksSimpler = (text: string) => SIMPLER.test(text) && !LANGUAGE_ASK.test(text) && text.trim().split(/\s+/u).length <= 12;
// "Mera pehla step kya ho?", "what should I do next?", "is reading ke hisaab se kya karun?": the step the reading gave.
const STEP_ASK = /\b(?:(?:pehla|pahla|first|next|agla|practical) (?:step|kadam|move)|what (?:should|do|can) i do(?: (?:next|now|first|about it))?|where (?:do|should) i (?:start|begin)|kya kar(?:u|un|oon|na chahiye|na hai)|shuru(?:aat)? kahan|kahan se shuru|(?:is|iss|us) (?:reading|card|jawab) ke (?:hisaab|hisab) se|based on (?:this|that|the|your) (?:reading|card|cards|answer)|according to (?:this|that|the) (?:reading|card))\b|पहला कदम|क्या करूँ|क्या करना चाहिए|कहाँ से शुरू|इस रीडिंग के हिसाब से/iu;
/** A follow-up on the reading just given: restate it simply, or give its first step. */
export function readingFollowUp(text: string): "simple" | "step" | undefined {
  if (LANGUAGE_ASK.test(text) || text.trim().split(/\s+/u).length > 16) return undefined;
  return SIMPLER.test(text) ? "simple" : STEP_ASK.test(text) ? "step" : undefined;
}
/** For the model: a follow-up on its own previous answer (and the cards already drawn, in a tarot room). */
export const followUpNote = (kind: "simple" | "step", tarot: boolean) => kind === "simple"
  ? `\nTHIS TURN: The seeker asks you to put your previous answer (the last assistant message above${tarot ? ", about the cards already drawn" : ""}) in simple everyday words. Restate its main point in two or three short sentences and end with one practical step. Add no new claims, and do not treat this as a new question.`
  : `\nTHIS TURN: The seeker asks what to do next, based on your previous answer (the last assistant message above${tarot ? " and the cards already drawn" : ""}). Give one concrete first step that follows from that answer, in two to four sentences, naming its key point${tarot ? " or card" : ""} once. Do not repeat the earlier explanation, start a new reading or treat this as a new question.`;
/** "Simple words" / "is number ke hisaab se kya karun?" after a numerology result: the result's own numbers and meaning
 *  lines, restated locally (the model never sees these private values), with one small step. */
export function numberFollowUpReply(previous: string, kind: "simple" | "step", language: ConversationLanguage) {
  const [header, ...lines] = previous.split("\n");
  if (header !== "**Private numerology**") return undefined;
  const results: { label: string; number: string; note?: string }[] = [];
  for (const [at, line] of lines.entries()) {
    const match = /^- (.+?) — (?:[\d/ ]+→ )*(\d+)\s*$/u.exec(line);
    if (match) results.push({ label: match[1]!, number: match[2]!, note: /^\s{2,}\S/u.test(lines[at + 1] ?? "") ? lines[at + 1]!.trim().split(/(?<=[.?!।])\s+/u)[0] : undefined });
  }
  if (!results.length) return undefined;
  const i = index(language);
  const said = results.map(({ label, number, note }) => [`Your ${label} is ${number}.`, `आपका ${label} ${number} है।`, `Aapka ${label} ${number} hai.`][i] + (note ? ` ${note}` : "")).join(" ");
  const step = ["this week, pick one small task that fits that theme and notice how it feels; it's a prompt for reflection, not a rule.",
    "इस हफ़्ते उस बात से मेल खाता एक छोटा काम चुनिए और देखिए कैसा लगता है; यह सोचने का इशारा है, नियम नहीं।",
    "is hafte us baat se mel khaata ek chhota kaam chuniye aur dekhiye kaisa lagta hai; yeh sochne ka ishara hai, niyam nahi."][i];
  return kind === "simple"
    ? `${header}\n${["In simple words: ", "आसान शब्दों में: ", "Simple words mein: "][i]}${said} ${["Start with this", "शुरुआत ऐसे कीजिए", "Shuruaat aise kijiye"][i]}: ${step}`
    : `${header}\n${["Your first step", "आपका पहला कदम", "Aapka pehla kadam"][i]}: ${step}\n\n${["Why this step", "यही कदम क्यों", "Yahi kadam kyun"][i]}: ${said}`;
}
/** A consultation reading (not a raw chart tool block), which "simple words" can restate. */
export const isConsultationReading = (reply: string) => /^\*\*(?:Your chart|आपका चार्ट|Aapka chart)\*\*\n/u.test(reply);

const STEP_START = /^(?:One small step(?: for now| from this)?|Abhi ke liye ek chhota kadam|Ek chhota kadam|अभी के लिए एक छोटा कदम|एक छोटा कदम|Isse ek chhota kadam|इससे एक छोटा कदम|First step|Pehla step|पहला कदम):\s*/u;
const LEAD_PREFIX = /^(?:Put simply|Seedhi baat|सीधी बात):\s*|^Reading your chart,\s*/u;

/** The parts a follow-up reuses: the header, the reading's main point, and its small step (if it has one). */
function readingParts(previous: string, language: ConversationLanguage) {
  const [header, ...rest] = previous.split("\n");
  const paragraphs = rest.join("\n").split(/\n\n+/u).map((p) => p.trim()).filter((p) => p && !p.startsWith("**") && !p.startsWith("- "));
  const first = paragraphs[0]?.split(/(?<=[.?!।])\s+/u)[0]?.replace(LEAD_PREFIX, "");
  if (!header || !first) return undefined;
  const core = first.replace(/\s+—\s+[^—]*$/u, (match: string, offset: number) => offset > 40 ? "" : match).replace(/[,;]$/u, "");
  const i = index(language);
  const lead = (core.charAt(0).toUpperCase() + core.slice(1)).replace(/([^.?!।])$/u, i === 1 ? "$1।" : "$1.");
  const step = paragraphs.flatMap((p) => p.split(/(?<=[.?!।])\s+(?=\S)/u)).find((sentence) => STEP_START.test(sentence))?.replace(STEP_START, "");
  return { header, lead, step, i };
}

/** "Mera pehla step kya ho?" after a chart reading: that reading's own step, tied back to its main point. */
export function stepChartReply(previous: string, language: ConversationLanguage) {
  const parts = readingParts(previous, language);
  if (!parts?.step) return undefined;
  const { header, lead, step, i } = parts;
  return `${header}\n${["Your first step", "आपका पहला कदम", "Aapka pehla kadam"][i]}: ${step}\n\n${["Why this step", "यही कदम क्यों", "Yahi kadam kyun"][i]}: ${lead}`
}

/** "Simple words" for the latest chart reading: its own first sentence and small step, under the same chart header. */
export function simplerChartReply(previous: string, language: ConversationLanguage) {
  const parts = readingParts(previous, language);
  if (!parts) return undefined;
  const { header, lead, step, i } = parts;
  const stepLine = step ? ` ${["Start with this", "शुरुआत ऐसे कीजिए", "Shuruaat aise kijiye"][i]}: ${step}` : "";
  return `${header}\n${["In simple words: ", "आसान शब्दों में: ", "Simple words mein: "][i]}${lead}${stepLine}`;
}
