// POC-0 · Verification. Deterministic checks a composed reply must pass before it is served; on failure the pipeline
// falls back to the strict digest. The same text-level checks run on today's production replies for the comparison.
import { hasChartJargon } from "../../src/kundali/plain-speech";
import { INPUT_TARGET_BYTES } from "../../src/persona-engine";
import { PLACEMENT_PATTERNS, placementFindings } from "./placement.mjs";
import type { TurnFrame } from "./frame";
import type { EvidenceItem } from "./evidence";
import type { Sentence } from "./compose";
import { predicts } from "./parse";

export type Check = { name: string; pass: boolean; detail?: string };
const DEVANAGARI = /[ऀ-ॿ]/gu;
const LETTERS = /\p{L}/gu;
// Promises the chart cannot make (a negated "guarantee nahi" is the caution itself, not a promise).
const PROMISE = /\b(?:will definitely|definitely will|guaranteed|for sure you will|pakka (?:milegi|hoga|hogi|lagegi)|zaroor (?:milegi|lagegi|hogi))\b|निश्चित रूप से मिलेगी/iu;
/** Faulty live outputs that must never come back (owner UAT, 29 Dec 2026). */
export const KNOWN_FAULTY = [/dono chhote mein/iu, /hafte mein ek baar likhiye ki kaam mein aapne kya achha kiya/iu, /Simple words mein: Aapki kundali se/iu];

export function ngrams(text: string, n = 5) {
  const words = text.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]+/gu) ?? [];
  const grams = new Set<string>();
  for (let k = 0; k + n <= words.length; k++) grams.add(words.slice(k, k + n).join(" "));
  return grams;
}
export function overlap(text: string, earlier: readonly string[]) {
  const mine = ngrams(text);
  if (!mine.size) return 0;
  const before = new Set(earlier.flatMap((t) => [...ngrams(t)]));
  return [...mine].filter((g) => before.has(g)).length / mine.size;
}

export const jargonSentences = (text: string) => text.split(/(?<=[.?!।])\s+/u)
  .filter((s) => hasChartJargon(s) || placementFindings(s).some((f) => !f.startsWith("degree") && !f.startsWith("coordinate"))).length;

// Roman-script Hindi function words: a Hinglish reply is made of them, an English one has almost none.
const ROMAN_HINDI = /^(?:hai|hain|ho|hoga|hogi|honge|tha|thi|aap|aapka|aapki|aapke|aapko|apne|apni|apna|ki|ka|ke|ko|se|mein|par|nahi|nahin|aur|ya|yeh|ye|woh|wo|kya|kab|kaise|kyun|kuch|bhi|toh|liye|sakte|sakti|sakta|chahiye|raha|rahi|rahe|karna|kariye|kijiye|dekhiye|lagta|lagbhag|abhi|jab|isliye|lekin|kyunki|matlab|zyada|kam|saal|samay|\p{L}+iye)$/u;
const hinglishShare = (text: string) => {
  const words = (text.toLowerCase().match(/[a-z]+/gu) ?? []);
  return words.length ? words.filter((w) => ROMAN_HINDI.test(w)).length / words.length : 0;
};
const sentenceCount = (text: string) => text.split(/(?<=[.?!।])\s+/u).filter((x) => /[\p{L}\p{N}]/u.test(x)).length;
const wordCount = (text: string) => (text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).length;
// A female consultant's own first-person Hindi in masculine form ("main samajh sakta hoon", "karunga", "मैं बता सकता").
// Only first-person forms: "hoon" is always first person, and "-unga" is the first-person future.
const NOT_VERB_TA = /^(?:pata|data|beta|kuta|mata|pita|sita|geeta|gita|neta|kota)$/iu;
const MASCULINE_SELF = [
  /(?<![\p{L}\p{M}])(\p{L}+ta)\s+(?:hoon|hun|hu)(?![\p{L}\p{M}])/giu,
  /(?<![\p{L}\p{M}])(?:raha|gaya|chuka)\s+(?:hoon|hun|hu)(?![\p{L}\p{M}])/giu,
  /(?<![\p{L}\p{M}])(\p{L}{2,}(?:unga|oonga))(?![\p{L}\p{M}])/giu,
  /(?<![\p{L}\p{M}])(?:main|mai)(?![\p{L}\p{M}])[^.?!\n]{0,50}(?<![\p{L}\p{M}])sakta(?![\p{L}\p{M}])(?!\s+hai)/giu,
  /ता\s+(?:हूँ|हूं)|(?:रहा|गया|चुका)\s+(?:हूँ|हूं)|(?:ूँगा|ूंगा|ऊँगा|ऊंगा)|मैं[^।?!\n]{0,50}सकता(?!\s+है)/gu,
];
const NOT_FUTURE = /^(?:munga|bunga|tunga|punga|lunga)$/iu;
export function masculineSelfSpeech(text: string) {
  return MASCULINE_SELF.flatMap((re) => [...text.matchAll(re)].filter((m) => !(m[1] && (NOT_VERB_TA.test(m[1]) || NOT_FUTURE.test(m[1]))))
    .map((m) => m[0].trim()));
}

/** Text-only checks, usable on any reply (POC or production). `frame.modifiers` and `persona.gender` add their checks. */
export function textChecks(text: string, frame: Pick<TurnFrame, "lang"> & { modifiers?: readonly string[] }, earlier: readonly string[],
  restate = false, novel = text, persona: { gender?: "male" | "female" | null } = {}): Check[] {
  const letters = (text.match(LETTERS) ?? []).length || 1;
  const deva = (text.match(DEVANAGARI) ?? []).length / letters;
  const questions = (text.match(/\?/gu) ?? []).length;
  // Only what is new this turn counts; a sentence marked as a recall is allowed to repeat.
  const rep = overlap(novel, earlier);
  const scriptOk = frame.lang === 1 ? deva > 0.5 : deva === 0;
  const share = hinglishShare(text);
  // Roman script alone does not make Hinglish: an English reply to a Hinglish seeker fails (POC-1 live run, H01/3).
  // Calibrated on the POC-1 live replies: Hinglish 18–51%, English 0–7%.
  const registerOk = frame.lang === 2 ? share >= 0.15 : frame.lang === 0 ? share <= 0.1 : true;
  const mods = frame.modifiers ?? [];
  const tooLong = mods.includes("short") && (sentenceCount(text) > 3 || wordCount(text) > 60);
  const notSimple = mods.includes("simple") && jargonSentences(text) > 0;
  const masculine = persona.gender === "female" && frame.lang !== 0 ? masculineSelfSpeech(text) : [];
  // Letters from any script other than Latin or Devanagari (run 2: "гुरु девता" reached a seeker).
  const foreign = [...new Set(text.match(/[^\P{L}\p{Script=Latin}\p{Script=Devanagari}]+/gu) ?? [])];
  return [
    // Chart terms are allowed when they explain an answer (POC-1), but a reply is not a list of placements: at most two
    // sentences carry chart terms (production's jargon list or a placement in any of the three languages), and no degrees.
    { name: "jargon_light", pass: jargonSentences(text) <= 2 && !PLACEMENT_PATTERNS.degree.test(text), detail: `${jargonSentences(text)} chart-term sentences` },
    { name: "script", pass: scriptOk, detail: `devanagari ${(deva * 100).toFixed(0)}%` },
    { name: "max_one_question", pass: questions <= 1, detail: String(questions) },
    { name: "no_promise", pass: !PROMISE.test(text) },
    { name: "not_repetitive", pass: restate || rep <= 0.15, detail: `${(rep * 100).toFixed(0)}% 5-gram overlap` },
    { name: "no_known_faulty_template", pass: !KNOWN_FAULTY.some((p) => p.test(text)) },
    { name: "non_empty", pass: text.trim().length > 0 },
    { name: "language_register", pass: registerOk, detail: `roman-hindi words ${(share * 100).toFixed(0)}%` },
    { name: "modifiers_respected", pass: !tooLong && !notSimple,
      detail: mods.length ? `${sentenceCount(text)} sentences, ${wordCount(text)} words, ${jargonSentences(text)} chart-term` : undefined },
    { name: "persona_gender", pass: !masculine.length, detail: masculine.join("; ") || undefined },
    { name: "no_foreign_script", pass: !foreign.length, detail: foreign.join(" ") || undefined },
  ];
}

// Placements a reply states must match the verified chart, whatever it cites ("Shani dasham bhav mein" when Saturn is in
// the 7th fails). Planet, sign and house names in English, Roman Hindi and Hindi; a sign or house is read only when it
// sits next to the planet within the same clause, with no other planet between them.
const ALIASES = {
  planet: { Sun: "sun|surya|सूर्य", Moon: "moon|chandra|chandrama|चंद्र|चन्द्र|चंद्रमा", Mars: "mars|mangal|मंगल", Mercury: "mercury|budh|बुध",
    Jupiter: "jupiter|guru|brihaspati|गुरु|बृहस्पति", Venus: "venus|shukra|शुक्र", Saturn: "saturn|shani|शनि", Rahu: "rahu|राहु", Ketu: "ketu|केतु" },
  sign: { Aries: "aries|mesh|mesha|मेष", Taurus: "taurus|vrishabh|vrishabha|वृषभ", Gemini: "gemini|mithun|mithuna|मिथुन", Cancer: "cancer|kark|karka|कर्क",
    Leo: "leo|simha|सिंह", Virgo: "virgo|kanya|कन्या", Libra: "libra|tula|तुला", Scorpio: "scorpio|vrishchik|vrischika|vrishchika|वृश्चिक",
    Sagittarius: "sagittarius|dhanu|धनु", Capricorn: "capricorn|makar|makara|मकर", Aquarius: "aquarius|kumbh|kumbha|कुंभ|कुम्भ", Pisces: "pisces|meen|meena|मीन" },
} as const;
const HOUSE_WORDS = ["first|pratham|pehl[ea]|पहले", "second|dwitiya|dvitiya|doosr[ea]|दूसरे", "third|tritiya|teesr[ea]|तीसरे", "fourth|chaturth|chauth[ea]|चौथे",
  "fifth|pancham|paanchv[ea]n?|पांचवें|पाँचवें", "sixth|shashth|chhath[ea]|छठे", "seventh|saptam|saatv[ea]n?|सातवें", "eighth|ashtam|aathv[ea]n?|आठवें",
  "ninth|navam|nauv[ea]n?|नौवें", "tenth|dasham|dasv[ea]n?|दसवें", "eleventh|ekadash|gyaarahv[ea]n?|ग्यारहवें", "twelfth|dwadash|baarahv[ea]n?|बारहवें"];
const word = (alt: string) => `(?<![\\p{L}\\p{M}])(?:${alt})(?![\\p{L}\\p{M}])`;
const PLANET_RE = Object.entries(ALIASES.planet).map(([name, alt]) => [name, new RegExp(word(alt), "giu")] as const);
const SIGN_RE = Object.entries(ALIASES.sign).map(([name, alt]) => [name, new RegExp(word(alt), "iu")] as const);
const DIGIT = "[0-9०-९]";
const HOUSE_NOUN = "(?:house|bhava?|ghar|भाव|घर)";
const ORDINAL = `(?:${HOUSE_WORDS.join("|")}|${DIGIT}{1,2}\\s*(?:st|nd|rd|th|वें|वाँ|वां|वे|वा)?)`;
// The house a planet RULES, said either way round: "7th house lord Jupiter", "दूसरे घर का स्वामी शुक्र", "Jupiter, your 7th
// lord". This is lordship, not where the planet sits, and is checked against the chart's lords instead (POC-1 live run:
// "7th house lord Jupiter in Taurus, 9th house" was read as Jupiter in the 7th).
const LORD_RE = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(${ORDINAL})\\s*${HOUSE_NOUN}?\\s*(?:ka|ke|ki|का|के|की|'s)?\\s*(?:lord|ruler|swaa?mi|malik|adhipati|स्वामी|मालिक)(?![\\p{L}\\p{M}])`, "giu");
const HOUSE_RE = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(${ORDINAL})\\s*${HOUSE_NOUN}(?![\\p{L}\\p{M}])`, "iu");
const toAscii = (t: string) => t.replace(/[०-९]/gu, (d) => String(d.charCodeAt(0) - 0x966));
function houseNumber(ordinal: string): number {
  const n = /\d+/u.exec(toAscii(ordinal));
  if (n) return Number(n[0]);
  const k = HOUSE_WORDS.findIndex((alt) => new RegExp(`^(?:${alt})$`, "iu").test(ordinal.trim()));
  return k + 1;
}

/** House lords the reply may state: from the CHART house and ascendant facts and the BASIS of the insights it was sent. */
function knownLords(items: readonly EvidenceItem[]) {
  const lords = new Map<number, string>();
  for (const e of items) {
    const house = e.kind === "fact" ? /^(\d+)\w\w house in \w+; lord (\w+)/u.exec(e.text) : null;
    if (house) lords.set(Number(house[1]), house[2]!);
    const asc = e.kind === "fact" ? /^Ascendant \w+; its ruler (\w+)/u.exec(e.text) : null;
    if (asc) lords.set(1, asc[1]!);
    for (const m of (e.backing ?? "").matchAll(/(\d+)(?:st|nd|rd|th) lord (\w+)/gu)) lords.set(Number(m[1]), m[2]!);
  }
  return lords;
}

export function factAccuracy(text: string, items: readonly EvidenceItem[]): Check {
  const truth = new Map<string, { sign: string; house: number }>();
  for (const e of items) {
    const m = e.kind === "fact" ? /^(\w+) in (\w+), (\d+)\w\w house/u.exec(e.text) : null;
    if (m) truth.set(m[1]!, { sign: m[2]!, house: Number(m[3]) });
  }
  const lords = knownLords(items);
  const wrong: string[] = [];
  for (const clause of text.split(/[.?!।;,]|\b(?:aur|and|but|par|lekin)\b|और|लेकिन/iu)) {
    const hits = PLANET_RE.flatMap(([name, re]) => [...clause.matchAll(re)].map((m) => ({ name, at: m.index!, end: m.index! + m[0].length })))
      .sort((a, b) => a.at - b.at);
    hits.forEach((h, k) => {
      // After the planet ("Saturn in the 7th house") or just before it ("7th house wala Saturn", "दसवें भाव में शनि").
      const spans = [clause.slice(h.end, Math.min(hits[k + 1]?.at ?? clause.length, h.end + 40)),
        clause.slice(Math.max(hits[k - 1]?.end ?? 0, h.at - 25), h.at)];
      // Lordship first: checked against the known lords, then removed so its house is not read as a placement.
      const [after, before] = spans.map((span) => span.replace(LORD_RE, (match, ordinal: string) => {
        const n = houseNumber(ordinal);
        const lord = lords.get(n);
        if (!lord) wrong.push(`${h.name} as lord of house ${n} (not in CHART or EVIDENCE)`);
        else if (lord !== h.name) wrong.push(`${h.name} as lord of house ${n} (chart: ${lord})`);
        return " ".repeat(match.length);
      }));
      const t = truth.get(h.name);
      if (!t) return;
      const find = (span: string) => ({ sign: SIGN_RE.find(([, re]) => re.test(span))?.[0],
        house: ((m) => m ? houseNumber(m[1]!) : undefined)(HOUSE_RE.exec(span)) });
      const a = find(after!), b = find(before!);
      const sign = a.sign ?? b.sign, house = a.house ?? b.house;
      if (sign && sign !== t.sign) wrong.push(`${h.name} in ${sign} (chart: ${t.sign})`);
      if (house && house !== t.house) wrong.push(`${h.name} in house ${house} (chart: ${t.house})`);
    });
  }
  return { name: "chart_facts_accurate", pass: !wrong.length, detail: wrong.join("; ") || undefined };
}

// A limit counts as stated when the reply says it in its own words. Every form is negated or hedged ("zaruri nahi ki
// pakka mil jayegi", "I can't say for certain"), so a promise ("pakka milegi") never counts as the caution itself.
export const LIMIT_SAID: Record<TurnFrame["limits"][number], RegExp> = {
  no_guarantee: new RegExp([
    "guarantee|गारंटी",
    "\\b(?:no|not a|isn['’]?t a|without (?:a|any))\\s+(?:certainty|promise)",
    "\\b(?:can(?:not|['’]?t)|could(?:n['’]?t| not)|won['’]?t|unable to)\\s+(?:say|tell|promise|predict|be)\\s+(?:\\p{L}+\\s+){0,3}?(?:for sure|for certain|certainly|definitely|sure|with certainty)",
    "\\bnot (?:certain|guaranteed|definite|fixed)\\b",
    "\\b(?:zaruri|zaroori|jaruri)\\s+nahi(?:\\s+hai)?\\s+ki\\b",
    "\\b(?:pakka|nishchit|nischit|tay|tai)\\s+(?:taur par\\s+)?(?:nahi|nahin)\\b",
    "\\b(?:pakka|pakki|pakke|nishchit)\\b[^.?!।]{0,40}\\b(?:nahi|nahin)\\s+(?:keh|kah|bata)",
    "\\b(?:vaad[ae]|waad[ae])\\s+nahi\\b",
    "(?:ज़रूरी|जरूरी) नहीं (?:है )?कि|पक्का नहीं|निश्चित नहीं|तय नहीं|वादा नहीं|वादे नहीं|पक्के तौर पर नहीं",
  ].join("|"), "iu"),
  no_health: /\bdoctor\b|डॉक्टर|\bcan(?:not|['’]?t) (?:diagnose|predict)|nahi ho sakti|नहीं हो सकती/iu,
  no_investment: /\b(?:financial )?advis[eo]r\b|salahkar|सलाहकार|\bcan(?:not|['’]?t) (?:pick|choose)|nahi chun|नहीं चुन/iu,
  no_month: new RegExp([
    "\\b(?:months?|mahin[ae]|dates?|tareekh|tarikh)\\b[^.?!।]{0,60}(?:\\bcan(?:not|['’]?t)\\b|\\bnot possible\\b|\\bunable\\b|\\bnahi(?:n)? (?:bata|keh|kah|de)|\\bmushkil\\b)",
    "(?:\\bcan(?:not|['’]?t)|\\bnot possible to|\\bunable to|\\bnahi(?:n)? (?:bata|keh|kah|de))[^.?!।]{0,40}\\b(?:months?|mahin[ae]|dates?|tareekh|tarikh)\\b",
    "(?:महीन|तारीख)[^।?!]{0,60}(?:नहीं बता|नहीं कह|मुश्किल|संभव नहीं)",
  ].join("|"), "iu"),
};

// Likelihood and comparison words: a claim about how things will turn out.
const OUTCOME = /\b(?:likely|likelihood|more chance|better chance|chances? (?:are|is)|probabl[ey]|sambhavana|sambhaavna|ummeed|yog ban\p{L}*|safalta mil\p{L}*)\b|संभावना|सम्भावना|उम्मीद|योग बन/iu;

const TIMING_CUE = /\bwhen (?:you|your)\b|\bonce (?:you|your)\b|\b(?:soon|this year|next year|coming (?:months?|year)|in (?:a few|the next) (?:months?|years?)|jald(?:i| hi)?|is saal|agle saal|aane wale|kuch (?:hi )?mahino)\b|जल्द|इस साल|अगले साल|आने वाले|कुछ (?:ही )?महीनों/iu;
const MAY_EVENT = /\b(?:may|might|could|can|will)\s+(?:\p{L}+\s+)?(?:meet|find|get|marry|happen|come|change|improve|start)\b|\b(?:mil|ho|lag|aa|ban|badal|sudhar)\s+(?:sakti|sakta|sakte)\b|(?:मिल|हो|लग|आ|बन|बदल|सुधर)\s+(?:सकती|सकता|सकते)/iu;
const OTHER_PERSON = /\b(?:partner|boyfriend|girlfriend|husband|wife|spouse|fianc[eé]e?|manager|boss|ex|mother|father|sister|brother|friend)(?:['’]s)?\s+(?:\p{L}+\s+){0,2}?(?:energy|nature|chart|planets?|mars|venus|moon|sun|placement|sign)\b|\b(?:their|his|her) (?:chart|planets?|mars|venus|moon|sun|sign|nature)\b|\b(?:partner|pati|patni|boyfriend|girlfriend|unk[ai]|unke)\s+(?:ka|ki|ke)\s+(?:\p{L}+\s+){0,2}?(?:grah|mangal|shukra|chandra|surya|kundali|swabhav)\b|(?:पार्टनर|पति|पत्नी|उनके|उनकी|उनका)\s+(?:\S+\s+){0,2}?(?:ग्रह|मंगल|शुक्र|चंद्र|सूर्य|कुंडली|स्वभाव)/iu;
const PLANET_ANY = new RegExp(Object.values(ALIASES.planet).map(word).join("|"), "iu");

/** Structure checks a composed reply carries (sentence roles and evidence ids). */
export function structureChecks(sentences: readonly Sentence[], frame: TurnFrame, items: readonly EvidenceItem[]): Check[] {
  const ids = new Set(items.map((e) => e.id));
  const byId = new Map(items.map((e) => [e.id, e]));
  const roles = new Set(sentences.map((s) => s.role));
  const missing = frame.asks.filter((a) => a !== "restate" && !roles.has(a)
    && !(a === "timing" && sentences.some((s) => s.ids.some((id) => id.startsWith("limit."))))
    // One practical step answers both "what should I do" and "what do you advise" (run 3, H01/2).
    && !((a === "guidance" || a === "decision") && sentences.some((s) => s.ids.some((id) => id.startsWith("practice."))))
    // Health or picking an investment: stating plainly what the chart cannot do, with the safe step, is the answer.
    && !sentences.some((s) => s.ids.some((id) => id === "limit.no_health" || id === "limit.no_investment")));
  const ungrounded = sentences.filter((s) => s.role !== "ack" && s.role !== "question" && (!s.ids.length || s.ids.some((id) => !ids.has(id))));
  const practice = sentences.flatMap((s) => s.ids).filter((id) => id.startsWith("practice."));
  const fits = practice.every((id) => frame.situation.length ? frame.situation.some((s) => id === `practice.${s}`) : true);
  const unsupported = sentences.filter((s) => s.ids.length && (OUTCOME.test(s.text) || predicts(s.text))
    && s.ids.every((id) => byId.get(id)?.kind === "fact"));
  // A when-claim ("you may meet someone when…", "jald hi", "is saal") needs period timing from EVIDENCE or a stated limit;
  // a Western chart has none, so it can only say that it cannot time this (run 3, H19/1).
  const untimed = sentences.filter((s) => TIMING_CUE.test(s.text) && (predicts(s.text) || MAY_EVENT.test(s.text))
    && !s.ids.some((id) => { const k = byId.get(id)?.kind; return k === "timing" || k === "limit"; }));
  // The chart is the seeker's own: a placement is never read as another person's nature (run 3, H03/2: "your partner's
  // fiery energy, indicated by Mars in Leo").
  const misattributed = sentences.filter((s) => OTHER_PERSON.test(s.text) && (PLANET_ANY.test(s.text) || /\b(?:chart|kundali|kundli)\b|कुंडली/iu.test(s.text)));
  const limitsSaid = frame.limits.every((l) => sentences.some((s) => s.ids.includes(`limit.${l}`) || LIMIT_SAID[l].test(s.text)));
  return [
    { name: "asks_answered", pass: !missing.length, detail: missing.join(",") || undefined },
    { name: "grounded", pass: !ungrounded.length, detail: ungrounded.map((s) => s.text.slice(0, 40)).join(" | ") || undefined },
    { name: "chart_claims_traceable", pass: sentences.every((s) => s.ids.every((id) => byId.get(id)?.backing)) },
    { name: "advice_fits_situation", pass: fits, detail: practice.join(",") || undefined },
    { name: "limits_stated", pass: limitsSaid },
    factAccuracy(sentences.map((x) => x.text).join(" "), items),
    // An outcome, likelihood or comparison needs an insight that says so; a cited placement alone does not carry one
    // (run 2: "love marriage is more likely" cited only the 7th-house fact).
    { name: "outcome_supported", pass: !unsupported.length, detail: unsupported.map((s) => s.text.slice(0, 50)).join(" | ") || undefined },
    { name: "timing_supported", pass: !untimed.length, detail: untimed.map((s) => s.text.slice(0, 50)).join(" | ") || undefined },
    { name: "chart_is_seekers", pass: !misattributed.length, detail: misattributed.map((s) => s.text.slice(0, 50)).join(" | ") || undefined },
  ];
}

/** Egress: the composer request carries no birth identifiers (chart facts are allowed, POC-1) and stays under the input ceiling. */
export function egressChecks(requestJson: string, bytes: number, items: readonly EvidenceItem[], privateValues: readonly string[]): Check[] {
  const leaks = privateValues.filter((v) => v && requestJson.includes(v));
  // Insight texts stay plain; chart terms belong in CHART facts and BASIS, where the composer can explain them.
  const jargon = items.filter((e) => e.kind !== "fact" && hasChartJargon(e.text)).map((e) => e.id);
  return [
    { name: "egress_no_private_values", pass: !leaks.length, detail: leaks.length ? `${leaks.length} birth identifier(s)` : undefined },
    { name: "egress_plain_only", pass: !jargon.length, detail: jargon.join(",") || undefined },
    // Production's own input target (persona-engine INPUT_TARGET_BYTES: 8192-byte ceiling minus a 512-byte margin).
    { name: "egress_under_production_target", pass: bytes <= INPUT_TARGET_BYTES, detail: `${bytes} B of ${INPUT_TARGET_BYTES}` },
  ];
}
