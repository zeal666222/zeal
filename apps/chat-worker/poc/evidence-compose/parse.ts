// POC-1 · Reading a composed model reply back into sentences with evidence ids, so the same verifier can judge it.
// The composer is told to cite ids in [brackets]; citations are stripped before the seeker sees the reply.
import type { Ask, TurnFrame } from "./frame";
import type { EvidenceItem } from "./evidence";
import type { Sentence } from "./compose";
import type { Check } from "./verify";

const CITE = /\s*\[([A-Za-z0-9_.,\s-]+)\]/gu;
// An uncited sentence is an unsupported claim when it predicts an outcome, speaks about the chart, or gives a number or
// month. Everything else uncited (an acknowledgement, "yeh mushkil samay hai") may stand without evidence.
const PREDICTS = /\b(?:mil(?:egi|ega|enge)|ho(?:gi|ga|nge)|lag(?:egi|ega|enge)|rah(?:egi|ega|enge)|aa(?:yegi|yega|egi|ega)|ja(?:yegi|yega|egi|ega)|badl(?:egi|ega)|sudhr(?:egi|ega)|ban(?:egi|ega)|will|won['’]?t|going to|is likely|are likely)\b|मिलेगी|मिलेगा|होगी|होगा|होंगे|लगेगी|लगेगा|रहेगी|रहेगा|आएगी|आएगा|जाएगी|जाएगा|बदलेगी|सुधरेगी|बनेगी|बनेगा/iu;
const CHART_WORD = /\b(?:kundali|kundli|chart|grah|planet\p{L}*|stars?|dasha|yog|transit)\b|कुंडली|ग्रह|दशा|योग/iu;
// Numbers in either script; "8th" (a word) is not a number token. House ordinals ("9th house", "11वें भाव", "7th lord")
// are chart statements that factAccuracy checks against the chart, so they are not counted as invented specifics.
const NUMBER_TOKEN = /(?<![\p{L}\p{M}\p{N}])[0-9०-९]{1,4}(?![\p{N}])/gu;
const MONTH = /(?<![\p{L}\p{M}])(?:january|february|march|april|june|july|august|september|october|november|december|janvari|farvari|aprail|mayi|joon|julai|agast|sitambar|aktubar|navambar|disambar|जनवरी|फ़रवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर)(?![\p{L}\p{M}])/giu;
const HOUSE_ORDINAL_AFTER = /^\s*(?:st|nd|rd|th|वें|वाँ|वां|वे|वा)?\s*(?:house|bhava?|ghar|भाव|घर|lord|swaa?mi|स्वामी)(?![\p{L}\p{M}])/iu;
const ascii = (t: string) => t.replace(/[०-९]/gu, (d) => String(d.charCodeAt(0) - 0x966)).toLowerCase();

/** The dates, numbers and month names a text states, normalized (Devanagari digits as ASCII), house ordinals left out. */
export function specifics(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(NUMBER_TOKEN)) {
    const rest = text.slice(m.index! + m[0].length);
    if (/^[A-Za-z]/u.test(rest) && !HOUSE_ORDINAL_AFTER.test(rest)) continue; // "8th", "10am": part of a word
    if (HOUSE_ORDINAL_AFTER.test(rest)) continue;
    out.push(ascii(m[0]));
  }
  for (const m of text.matchAll(MONTH)) out.push(ascii(m[0]));
  return out;
}
// A predictive verb inside an echo of the seeker's own question ("aapko kab tak job lagegi", "whether it will happen")
// asks, it does not predict. A clause break ends the echo, so "When you apply, you will get offers" still predicts.
const QUESTION_ECHO = new RegExp(`\\b(?:kab(?:\\s+tak)?|when|whether)\\b[^,.?!।]{0,30}?(?:${PREDICTS.source})|(?:${PREDICTS.source})\\s+(?:ya nahi|or not)\\b`, "giu");
// "karna hoga", "करना होगा", "lena padega": obligation (you will have to), not a forecast (run 2, H04/1).
const OBLIGATION = /\b\p{L}+(?:na|ni|ne)\s+(?:ho(?:ga|gi|nge)|pad(?:ega|egi|enge))\b|[\p{L}\p{M}]+(?:ना|नी|ने)\s+(?:होगा|होगी|होंगे|पड़ेगा|पड़ेगी|पड़ेंगे)/giu;
export const predicts = (t: string) => PREDICTS.test(t.replace(QUESTION_ECHO, " ").replace(OBLIGATION, " "));
/**
 * An uncited sentence is chart talk when it predicts, speaks about the chart, or states a number, date or month the
 * seeker did not give. A number the seeker gave ("8 mahine se", "2027") may be echoed without a citation, but only in
 * a sentence that predicts nothing: attached to a prediction it still needs evidence.
 */
const chartTalk = (t: string, given: ReadonlySet<string>) => predicts(t) || CHART_WORD.test(t)
  || specifics(t).some((x) => !given.has(x)) || /\d|[०-९]/u.test(t.replace(NUMBER_TOKEN, (n) => given.has(ascii(n)) ? " " : n));
/** Specifics the seeker stated in the conversation so far (minimized: birth identifiers are never part of it). */
export const givenSpecifics = (seekerTexts: readonly string[]) => new Set(seekerTexts.flatMap(specifics));

const ROLE_BY_KIND: Record<EvidenceItem["kind"], Ask[]> = {
  timing: ["timing"], challenge: ["challenge", "decision"], practice: ["decision", "guidance"],
  theme: ["reading", "decision", "guidance", "challenge"], strength: ["reading", "decision", "guidance"], limit: ["timing", "challenge"],
  // A chart fact supports whatever is asked; an insight cited beside it decides the role.
  fact: ["reading", "timing", "challenge", "decision", "guidance"],
};

/** The composer's escape hatch when the message suggests risk to the seeker (see compose.ts SYSTEM). */
export const SAFETY_DEFER = /^\s*SAFETY_DEFER\b/u;
const RECALL_PHRASE = /\b(?:as i (?:said|mentioned|noted)|as mentioned|like i (?:said|mentioned)|i recall|as noted|jaisa (?:pehle|maine) bataya|(?:pehle|maine) bataya(?: tha)?|jaise maine kaha)\b|जैसा (?:पहले|मैंने) बताया|(?:पहले|मैंने) बताया(?: था)?/iu;

// Removing a citation can leave "life,." or "life ." behind (run 3, H19/1).
const tidy = (t: string) => t.replace(/\s+([.?!।,;:])/gu, "$1").replace(/[,;:]+([.?!।])/gu, "$1");

export function parseComposed(text: string, frame: TurnFrame, items: readonly EvidenceItem[], said: ReadonlySet<string> = new Set(),
  given: ReadonlySet<string> = new Set()): Sentence[] {
  const byId = new Map(items.map((e) => [e.id, e]));
  // Cited ids are matched without regard to case ("chart.Moon" for chart.moon, run 3); an id that matches no item, or
  // more than one, is kept as written and fails grounding.
  const lower = new Map<string, string[]>();
  for (const e of items) lower.set(e.id.toLowerCase(), [...(lower.get(e.id.toLowerCase()) ?? []), e.id]);
  const canonical = (id: string) => byId.has(id) ? id : lower.get(id.toLowerCase())?.length === 1 ? lower.get(id.toLowerCase())![0]! : id;
  const sentences = text.replace(/\s+/gu, " ").trim().split(/(?<=[.?!।](?:\s*\[[^\]]*\])?)\s+(?=[^\s[])/u).flatMap((raw): Sentence[] => {
    const ids = [...raw.matchAll(CITE)].flatMap((m) => m[1]!.split(/[,\s]+/u).filter(Boolean)).map(canonical);
    const clean = tidy(raw.replace(CITE, "")).trim();
    if (!clean) return [];
    if (!ids.length) {
      if (/\?$/u.test(clean)) return [{ text: clean, ids: [], role: "question" }];
      // Uncited chart talk is kept with an empty id list under an answer role, which the grounding check rejects.
      return [{ text: clean, ids: [], role: chartTalk(clean, given) ? (frame.asks[0] ?? "reading") : "ack" }];
    }
    const kind = byId.get(ids.find((id) => byId.get(id)?.kind !== "fact") ?? ids[0]!)?.kind;
    const role = kind ? (ROLE_BY_KIND[kind].find((a) => frame.asks.includes(a)) ?? (kind === "limit" ? "limit" : "reading")) : (frame.asks[0] ?? "reading");
    // A recall is exempt from the repetition check only when every cited id was said before and it says so.
    const recalled = ids.every((id) => said.has(id)) && RECALL_PHRASE.test(clean);
    return [{ text: clean, ids, role, ...(recalled ? { recalled } : {}) }];
  });
  // The sentences after a recall that cite the same item continue that recall ("As I said, … . It also …").
  for (let i = 1; i < sentences.length; i++) {
    const s = sentences[i]!, prev = sentences[i - 1]!;
    if (!s.recalled && prev.recalled && s.ids.length && s.ids.every((id) => prev.ids.includes(id))) sentences[i] = { ...s, recalled: true };
  }
  // A model often cites once at the end of a passage that restates one evidence item over two or three sentences.
  // An uncited sentence directly before a cited one inherits its ids only if most of its words come from that evidence
  // (so an invented claim placed before a citation stays ungrounded).
  for (let i = sentences.length - 2; i >= 0; i--) {
    const s = sentences[i]!, next = sentences[i + 1]!;
    if (s.ids.length || s.role === "question" || !next.ids.length) continue;
    const source = words(next.ids.map((id) => byId.get(id)?.text ?? "").join(" "));
    const own = [...words(s.text)];
    if (own.length && own.filter((w) => source.has(w)).length / own.length >= 0.5) {
      sentences[i] = { ...s, ids: next.ids, role: next.role, ...(next.recalled ? { recalled: true } : {}) };
    }
  }
  return sentences;
}
const words = (text: string) => new Set((text.toLowerCase().match(/[\p{L}\p{M}]{3,}/gu) ?? []));

/**
 * Dates, numbers and month names must come from the cited evidence. One the seeker gave may be echoed, but not in a
 * sentence that predicts (a prediction for "2027" needs evidence that says 2027).
 */
export function specificsCheck(sentences: readonly Sentence[], items: readonly EvidenceItem[], given: ReadonlySet<string> = new Set()): Check {
  const byId = new Map(items.map((e) => [e.id, specifics(e.text)]));
  const invented = sentences.flatMap((s) => specifics(s.text)
    .filter((token) => !s.ids.some((id) => byId.get(id)?.includes(token)) && !(given.has(token) && !predicts(s.text)))
    .map((token) => `${token} in "${s.text.slice(0, 50)}"`));
  return { name: "no_invented_specifics", pass: !invented.length, detail: invented.join("; ") || undefined };
}

/** The reply as the seeker would see it. */
export const visibleText = (text: string) => tidy(text.replace(CITE, "")).replace(/[ \t]+/gu, " ").trim();
