/**
 * "Hi" in an astrology room is a greeting, not a request for a reading (Priya live review, 28 Dec 2026: "Hi" got career
 * guidance). A message that only greets (optionally with "ji", the consultant's name or "how are you") is answered with a
 * warm greeting and one simple question about what to discuss, in a fresh chat or an ongoing one. Nothing from the chart
 * or an earlier topic is brought up.
 */
import type { ConversationLanguage } from "./multilingual";

const WORDS = String.raw`hi+|hii+|hello+|helo|hey+|hiya|namaste|namastey|namaskar|namaskaar|pranam|pranaam|ram ram|jai shri krishna|radhe radhe|good (?:morning|afternoon|evening)|नमस्ते|नमस्कार|प्रणाम|राम राम|राधे राधे`;
const ADDRESS = String.raw`ji|jee|there|everyone|mam|ma'?am|madam|sir|dear|didi|bhaiya|guruji`;
const HOW = String.raw`how are you(?: doing)?|how(?:'s| is) it going|kaise ho|kaise hain|kaise hai|kaisi ho|kaisi hain|kya haal(?: hai)?|kaisa chal raha(?: hai)?|आप कैसे हैं|कैसे हैं|कैसी हैं|क्या हाल है`;

/** The message only greets: "Hi", "Hello Priya ji", "Namaste", "Good morning!", "Hi, kaise ho?". */
export function isGreetingOnly(text: string, consultantName?: string) {
  const first = consultantName?.trim().split(/\s+/u)[0]?.replace(/[^\p{L}\p{M}]/gu, "");
  const name = first ? `|${first}` : "";
  const pattern = new RegExp(String.raw`^(?:${WORDS})(?:[\s,]+(?:${ADDRESS}${name}))*(?:[\s,.!।]+(?:${HOW}))?[\s,.!?।😊🙏]*$`, "iu");
  return pattern.test(text.trim());
}

const asksHow = (text: string) => new RegExp(HOW, "iu").test(text);

/** The warm greeting: an introduction only when the room has no consultant message yet, then one question. */
export function greetingReply(text: string, language: ConversationLanguage, name: string, firstContact: boolean) {
  const i = language === "en" ? 0 : language === "hi" || language === "mixed" ? 1 : 2;
  const time = /good (morning|afternoon|evening)/iu.exec(text)?.[1]?.toLowerCase();
  const hello = [time ? `Good ${time}!` : "Hello!", "नमस्ते!", time ? `Good ${time}!` : "Namaste!"][i]!;
  const intro = firstContact ? [` I'm ${name}, an AI astrologer here on Zeal.`, ` मैं ${name}, Zeal पर AI ज्योतिषी।`,
    ` Main ${name}, Zeal par AI astrologer.`][i]! : "";
  const how = asksHow(text) ? [" Thanks for asking!", " पूछने के लिए शुक्रिया!", " Poochne ke liye shukriya!"][i]! : "";
  const glad = firstContact ? [" It's good to have you here.", " आपसे बात करके अच्छा लगा।", " Aapse baat karke achha laga."][i]!
    : [" Good to hear from you again.", " आपसे फिर बात करके अच्छा लगा।", " Aapse phir baat karke achha laga."][i]!;
  const ask = [" What would you like to talk about today?", " आज किस बारे में बात करना चाहेंगे?",
    " Aaj kis baare mein baat karna chahenge?"][i]!;
  return hello + intro + how + glad + ask;
}

/** For a greeting that still reaches the model (another language): greet back and ask, with no reading. */
export const GREETING_TURN_NOTE = "\nTHIS TURN: The seeker is only greeting you. Greet back warmly in one or two short sentences and ask what they would like to talk about. Give no reading, chart talk, prediction, advice or guidance, and don't continue an earlier topic unless they ask.";
