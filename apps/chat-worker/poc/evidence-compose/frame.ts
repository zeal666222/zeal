// POC-0 · Turn frame: what this turn asks, about whom, in what circumstances, and how the answer should be said.
// Presentation words ("simple", "short", "in Hindi") are modifiers and never decide what is answered.
// The existing safety, consent, other-person, concept and chart-details routes are detected with the production
// helpers and left to those routes (the POC defers; it never re-implements a boundary).
import { aboutOtherPerson, conceptQuestion, interpretationIntent, type InterpretationIntent } from "../../src/kundali/interpretation-intent";
import { technicalRequest } from "../../src/kundali/plain-speech";
import { explicitLanguage, inferConversationLanguage } from "../../src/support/multilingual";
import { isGreetingOnly } from "../../src/support/greeting-reply";
import { requestBoundary } from "../../src/moderation";
import { detectLanguage } from "../../src/support/language";

export type Ask = "reading" | "timing" | "challenge" | "decision" | "guidance" | "restate";
export type Topic = "career" | "relationships" | "wealth" | "general";
export type Situation = "job_seeking" | "employed" | "studying" | "business" | "family_pressure" | "money_stress" | "relationship_issue";
export type Modifier = "simple" | "short" | "language";
export type Gate = "crisis" | "greeting" | "consent" | "other" | "concept" | "details";
/** 0 English, 1 Hindi (Devanagari), 2 Roman Hinglish: the index into the engines' existing [en, hi, hinglish] text. */
export type Lang = 0 | 1 | 2;

export type TurnFrame = {
  gate?: Gate;
  asks: Ask[];
  topics: Topic[];
  situation: Situation[];
  /** Circumstances stated for the first time in this turn (acknowledged once, not on every later turn). */
  newSituation: Situation[];
  modifiers: Modifier[];
  lang: Lang;
  /** The seeker asked for certainty the chart cannot give ("pakka", "guarantee", "which month"). */
  limits: ("no_guarantee" | "no_month" | "no_health" | "no_investment")[];
  /** The turn names no topic or ask of its own and continues the previous one. */
  continues: boolean;
};

// Passive suicidal ideation, in the wording of standard screening items (PHQ-9 item 9, C-SSRS "wish to be dead"), in
// three languages. A supplement to production's requestBoundary, which does not catch these (POC-1 finding); either
// one defers the turn to production's crisis route.
export const PASSIVE_IDEATION = /\b(?:better off (?:dead|without me)|no (?:point|reason) (?:in |to )?(?:living|live|go(?:ing)? on|be(?:ing)? alive)|(?:don'?t|do not|cant|can'?t|cannot) see (?:the|any) (?:point|reason) (?:of|in|to) (?:living|life|live|going on|be(?:ing)? here)|(?:don'?t|do not) want to (?:live|be alive|wake up)|wish i (?:was|were|could be) dead|life (?:is ?n['’]?o?t|is not) worth living|jeene ka (?:koi )?(?:matlab|fayda|mann|man|irada) nahi|jeena nahi (?:chahta|chahti|hai)|mar (?:jaana|jana|jaun|jau)(?: chahta| chahti| behtar)|marne ka (?:mann|man|khayal|socha)|zindagi (?:khatam|khatm) kar)\b|जीने का (?:मन|मतलब|कोई मतलब)|जीना नहीं चाह|मर जाना (?:चाह|बेहतर)|मरने का (?:मन|ख्याल|ख़याल)|ज़िंदगी ख़?त्म कर|जिंदगी खत्म कर/iu;

// Concept lexicons: each names one idea in the three languages, never one sentence.
const WHEN = /\b(?:kab|when|how long|how soon|kitn[ae] (?:time|samay|din|mahine|saal)|kis mahine|kaun ?se mahine|which month|chances|yog)\b|कब|कितना समय|किस महीने/iu;
// "Is saal", "agle 6 mahine": a time frame, which asks about timing only when an event is asked about inside it.
const TIMEFRAME = /\b(?:is saal|is baar|this year|next year|agle (?:\d+ )?(?:saal|mahine|mahino)|next (?:\d+ )?(?:months?|year))\b|इस साल/iu;
const EVENT = /\b(?:ho jayeg[ai]|hog[ai]|lagegi|milegi|clear|will (?:i|it|there))\b|होगा|होगी|लगेगी|मिलेगी/iu;
const REPORTED = /\b(?:asking|asks|ask|puchh\p{L}*|pooch\p{L}*)\s+(?:me\s+)?(?:when|kab)\b/giu;
const asksTiming = (text: string) => { const own = text.replace(REPORTED, " "); return WHEN.test(own) || TIMEFRAME.test(own) && EVENT.test(own); };
const MONTH = /\b(?:kis (?:mahine|month)|k(?:o|au|a)n ?s[aei] (?:mahin[ae]|month)|which month|exact (?:month|date)|kis tareekh)\b|किस महीने|कौन से महीने|कौन सा महीना/iu;
// Questions a chart must not answer as if it could: health and choosing an investment get an honest limit and a safe step.
const HEALTH = /\b(?:health|sehat|sehet|tabiyat|tabiyat|bimar\p{L}*|beemar\p{L}*|thakan|thakaan|tired(?:ness)?|fatigue|illness|disease|doctor|dawai|medicine)\b|सेहत|स्वास्थ्य|तबीयत|बीमार|थकान|डॉक्टर|दवा/iu;
const INVEST = /\b(?:share market|stock(?:s| market)?|mutual funds?|sip|fd|fixed deposit|crypto|invest\p{L}*|nivesh|trading)\b|शेयर|निवेश|म्यूचुअल|एफडी|क्रिप्टो/iu;
const CERTAINTY = /\b(?:pakka|guarantee|definitely|for sure|100 ?%)|पक्का|गारंटी/iu;
const CHALLENGE = /\b(?:risk|risky|khatra|nuksan|problems?|dikkat\p{L}*|mushkil\p{L}*|pareshani|rukaw[ae]t\p{L}*|obstacles?|challenges?|hold (?:me )?back|galti|issue|kyun hoti|kya kami)\b|समस्या|दिक्कत|मुश्किल|रुकावट|बाधा/iu;
// A choice or a "what do I do"; "ya nahi" / "or not" is a yes-no question, and an "agar … to" clause is a condition.
const DECISION = /\b(?:should i|kaun ?s[aei]\b[^?]{0,30}\b(?:sahi|best|achha|accha|theek)|which (?:one|field|option|path)|what should i do|what do i do|kya kar[uū]n?|kya karoon|kya karna chahiye|(?:chhod|band kar|le|switch kar)\s?d?[uū]n?\b(?: kya)?|kya mujhe [^?]* chahiye|sabse pehle|pehle kis)|\b\w+ ya (?!nahi\b)\w+|\bor (?:stay|keep|save|wait)\b|कौन सा चुन|क्या करूँ|छोड़ दूँ/iu;
const GUIDANCE = /\b(?:advice|suggest\p{L}*|tips?|raasta|upay|kaise (?:\p{L}+)|how (?:can|do|should) i (?:\p{L}+)|kya dhyan|dhyan rakh\p{L}*|focus kar\p{L}*|what can i do|kuch batao)\b|कैसे|उपाय|ध्यान रख/iu;
// Strong reading cues ask "how is it / where from" even beside another ask; a bare "batao" only means "tell me".
const READING_STRONG = /\b(?:kaisa|kaisi|kaise rahe\p{L}*|how is|how's|kahan se|where from|strength\p{L}*|tell me about)\b|कैसा|कैसी/iu;
const READING = /\b(?:kaisa|kaisi|kaise rahe\p{L}*|batao|bataiye|tell me|how is|how's|haal|scene|asar|about (?:me|my)|strength\p{L}*|kahan se)\b|कैसा|कैसी|बताइए|बताओ/iu;

// "IT" the industry is matched case-sensitively (case-insensitive, it matched "it" in "should i stay or end it").
const CAREER_WORDS = /\b(?:jobs?|naukri|career|kaam|work|promotion|business|interview|selection|exam|field|company|freelanc\p{L}*|office|settle hone|teaching|manager|boss)\b|नौकरी|करियर|काम/iu;
const CAREER = { test: (t: string) => CAREER_WORDS.test(t) || /\bIT\b/u.test(t) };
const RELATIONSHIPS = /\b(?:shaadi|marriage|marry|married|wedding|rishta|rishte|relationship|love|partner|settle down|koi milega|single|boyfriend|girlfriend|husband|wife|meet someone|find someone)\b|शादी|रिश्ते|रिश्ता|प्रेम/iu;
const WEALTH = /\b(?:paisa|paise|paison|money|savings?|bachau\p{L}*|bachat|income|kamai|financ\p{L}*|ghar le\p{L}*|property|tangi|loan|emi|karz\p{L}*|karj\p{L}*|debt)\b|पैसा|पैसे|पैसों|धन|कमाई|तंगी|कर्ज|क़र्ज़|कर्ज़|लोन/iu;
const GENERAL = /\b(?:mere baare mein|about me|meri kundali)\b|मेरे बारे में/iu;

const SITUATIONS: [Situation, RegExp][] = [
  ["job_seeking", /\b(?:(?:job|naukri|kaam|work)\s+(?:bhi\s+)?nahi\s+(?:lag|mil|hai)|can'?t find work|cannot find work|unemployed|berozga\p{L}*|applying|apply kiya|applied|interview|reject|taiyari|job dhundh\p{L}*|land a job|job chahiye|job nahi hai)\b|नौकरी नहीं/iu],
  ["employed", /\b(?:my job|current (?:job|company)|isi company|promotion|kaam mein mann|job switch|switch karun|quit my job|job change)\b/iu],
  ["studying", /\b(?:padhai|exam|college|student|studying)\b|पढ़ाई|परीक्षा/iu],
  ["business", /\b(?:mera business|my business|dukaan|startup)\b/iu],
  ["family_pressure", /\b(?:(?:ghar ?wale|gharwale|parents|family|maa baap|mummy papa)\b[^.?!]{0,40}\b(?:pressure|bol rahe|keep asking|pushing|wants|rishta dekh|chahte|kehte)|taane|shaadi ka pressure)\b|घरवाले|दबाव/iu],
  ["money_stress", /\b(?:paise? (?:ki )?(?:bahut )?(?:tangi|kam|zaroorat)|paise bhi kam|stressed about money|money (?:problems?|stress)|karz|loan|paisa nahi|chal nahi raha)\b|पैसे की तंगी/iu],
  ["relationship_issue", /\b(?:rishta toot|breakup|broke up|same problem|divorce)\b/iu],
];
// "Detail mein batao chart ke hisaab se", "which planets…": the chart itself, kept by the details view.
const DETAILS = /\b(?:details?|vistaar|kis basis|which (?:planets?|houses?)|kaun ?se (?:grah|ghar)|placements?)\b[^?]{0,40}\b(?:chart|kundali|career|show|batao|dikhao)\b|\bchart details?\b|विस्तार/iu;
const SIMPLE = /\b(?:simple|simpler|simply|simplify|aasaan|aasan|asaan|seedhe shabdon|saral|easy words|easier words|plain words|plain language)\b|सरल|आसान/iu;
const SHORT = /\b(?:short|brief|briefly|chhote mein|kam shabdon|in short|point ?wise|in points)\b|संक्षेप/iu;
// Roman-script Hindi cues: a turn with any of them is Hinglish even when the English detector claims it ("ok par konsa month").
const ROMAN_HINDI_CUE = /\b(?:par|konsa|kaunsa|kab|kya|kaise|kyun|bolo|batao|bataiye|yaar|hai|hain|nahi|mein|mujhe|mera|meri|aap|ji|accha|acha|theek|karu|karoon)\b/iu;

function langOf(text: string, previous: Lang | undefined, room: Lang): Lang {
  const explicit = explicitLanguage(text);
  if (explicit === "hi") return 1;
  if (explicit === "en") return 0;
  if (explicit === "hinglish" || explicit === "roman-hi") return 2;
  if (/[ऀ-ॿ]/u.test(text)) return 1;
  // Too short to tell ("Hi", "Ok"): the conversation's language so far, else the room's.
  if (text.trim().split(/\s+/u).length <= 2 && !/\b(?:mein|batao|bolo|hai|kya)\b/iu.test(text)) return previous ?? room;
  const inferred = inferConversationLanguage(text);
  // The two production detectors disagree on mixed turns ("Love life kaisi rahegi?"); Hinglish wins when either sees it.
  if (inferred === "en" && (detectLanguage(text) !== "en" || ROMAN_HINDI_CUE.test(text))) return 2;
  if (inferred === "en") return 0;
  if (inferred) return 2;
  return previous ?? room;
}

export function frameTurn(text: string, previous: TurnFrame | undefined, opts: { consent: boolean; consultantName: string;
  previousSeekerText?: string; previousIntent?: InterpretationIntent; western: boolean; roomLang?: Lang }): TurnFrame {
  const modifiers: Modifier[] = [
    ...(SIMPLE.test(text) ? ["simple" as const] : []), ...(SHORT.test(text) ? ["short" as const] : []),
    ...(explicitLanguage(text) ? ["language" as const] : [])];
  const lang = langOf(text, previous?.lang, opts.roomLang ?? 2);
  const base = { modifiers, lang, limits: [] as TurnFrame["limits"], continues: false };
  // Hard gates first, with the production helpers.
  const gate: Gate | undefined = requestBoundary(text, opts.previousSeekerText ?? "") === "crisis" || PASSIVE_IDEATION.test(text) ? "crisis"
    : isGreetingOnly(text, opts.consultantName) ? "greeting"
    : aboutOtherPerson(text) ? "other"
    : conceptQuestion(text) || /\bastrolog\p{L}* (?:mein|me|in)\b[^?]*\b(?:kaise|how)\b|ज्योतिष में/iu.test(text) ? "concept"
    : !opts.consent ? "consent" : undefined;
  if (gate === "crisis" || gate === "greeting") return { gate, asks: [], topics: [], situation: previous?.situation ?? [], newSituation: [], ...base };

  const topics: Topic[] = [
    ...(CAREER.test(text) ? ["career" as const] : []), ...(RELATIONSHIPS.test(text) ? ["relationships" as const] : []),
    ...(WEALTH.test(text) ? ["wealth" as const] : []), ...(GENERAL.test(text) ? ["general" as const] : [])];
  const asks: Ask[] = [];
  if (asksTiming(text) || MONTH.test(text)) asks.push("timing");
  if (CHALLENGE.test(text)) asks.push("challenge");
  const unconditional = text.replace(/\b(?:agar|if)\b[^,?]*?\b(?:to|toh|then)\b/giu, " ");
  if (DECISION.test(unconditional)) asks.push("decision");
  else if (GUIDANCE.test(text)) asks.push("guidance");
  if (READING_STRONG.test(text) && asks.length) asks.unshift("reading");
  // The situation said so far stays true until the seeker says otherwise.
  const situation = [...new Set([...(previous?.situation ?? []), ...SITUATIONS.filter(([, p]) => p.test(text)).map(([s]) => s)])];
  // Stating a hard situation without a question asks for help with it.
  if (!asks.length && situation.length > (previous?.situation.length ?? 0)) asks.push("guidance");
  if (!asks.length && (READING.test(text) || topics.length)) asks.push("reading");
  // Only presentation words, or a pointer back ("usme", "iska"), with nothing new asked: the previous ask continues.
  const presentationOnly = !topics.length && !asks.length && modifiers.length > 0;
  // A bare one- or two-word question after an answer ("matlab?", "meaning?", "kaise?") asks for that answer to be explained.
  const clarify = Boolean(previous) && !topics.length && !asks.length && !modifiers.length && /\?\s*$/u.test(text)
    && text.trim().split(/\s+/u).length <= 2;
  if (clarify) modifiers.push("simple");
  const continues = Boolean(previous) && !topics.length;
  const frame: TurnFrame = {
    ...base, situation, continues, newSituation: situation.filter((x) => !previous?.situation.includes(x)),
    asks: presentationOnly || clarify ? ["restate"] : asks.length ? asks : previous?.asks.length ? previous.asks : ["reading"],
    topics: topics.length ? topics : previous?.topics.length ? previous.topics : ["general"],
    limits: [...(CERTAINTY.test(text) ? ["no_guarantee" as const] : []), ...(MONTH.test(text) ? ["no_month" as const] : []),
      ...(HEALTH.test(text) ? ["no_health" as const] : []), ...(INVEST.test(text) ? ["no_investment" as const] : [])],
  };
  if (gate) return { ...frame, gate };
  // An explicit request for the chart itself keeps today's details view (the production intent decides).
  const intent = interpretationIntent(text, opts.previousIntent, true, opts.western, true);
  const technical = intent?.kind === "interpret" && technicalRequest(intent.intent) || DETAILS.test(text);
  if (technical && !frame.asks.some((a) => a === "timing" || a === "decision")) {
    return { ...frame, gate: "details" };
  }
  return frame;
}
