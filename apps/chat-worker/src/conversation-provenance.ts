// Value-free records of replies the app showed privately (BUG-008).
//
// Verified chart readings and calculator results carry the seeker's private values, so they never reach the provider.
// Dropping them outright left the model unaware that it had answered at all: after a D10 career reading, "Explain your
// previous answer" was met with "I did not give a previous answer". Each such reply is replaced in provider history by
// a record of what kind of answer it was and which tool produced it, built only from a fixed vocabulary of chart,
// method and topic names. No sign, house, degree, date, number or free text from the reply is ever copied.
//
// Callers decide eligibility: no record is made for a reply written before a consent withdrawal, and a seeker message
// that replays a tool reply is dropped, not summarised.

// Divisional and natal chart names, as the chart tool writes them in headings.
const CHART_NAMES: ReadonlyArray<[RegExp, string]> = [
  [/\bD1\b(?![0-9])[^\n]{0,12}(?:Rashi)?/u, "D1 · Rashi"],
  [/\bD2\b(?![0-9])/u, "D2 · Hora"],
  [/\bD3\b(?![0-9])/u, "D3 · Drekkana"],
  [/\bD4\b(?![0-9])/u, "D4 · Chaturthamsha"],
  [/\bD7\b(?![0-9])/u, "D7 · Saptamsha"],
  [/\bD9\b(?![0-9])/u, "D9 · Navamsha"],
  [/\bD10\b/u, "D10 · Dashamsha"],
  [/\bD12\b/u, "D12 · Dwadashamsha"],
  [/\bWestern natal\b/u, "Western natal chart"],
];
// Topic words the chart tool's own headings use. Only these are carried, translated to English.
const TOPICS: ReadonlyArray<[RegExp, string]> = [
  [/\b(?:software|technology)\b/iu, "software and technology"],
  [/\b(?:career|kariyar)\b|करियर/iu, "career"],
  [/\b(?:marriage|relationship|vivah|shaadi)\b|विवाह|रिश्ते/iu, "relationships"],
  [/\b(?:wealth|money|finance|dhan)\b|धन/iu, "wealth"],
  [/\b(?:health|swasthya)\b|स्वास्थ्य/iu, "health themes"],
  [/\b(?:education|study|shiksha)\b|शिक्षा/iu, "education"],
  [/\bcomparison\b|\bvs\b/iu, "comparison"],
  [/\b(?:personality|about you|nature|swabhav)\b|स्वभाव/iu, "personality"],
  [/\b(?:dasha|transit|gochar)\b|दशा|गोचर/iu, "timing themes"],
];
const NUMEROLOGY_METHODS = ["Life Path", "Expression", "Soul Urge", "Personality", "Birth Day", "Personal Year", "Lo Shu",
  "Maturity", "Pinnacle", "Challenge", "Name number"];

const headings = (text: string) => text.split("\n").filter((line) => /^\*\*[^*\n]{1,120}\*\*$/u.test(line.trim()));
const found = <T>(table: ReadonlyArray<[RegExp, T]>, text: string) => [...new Set(table.filter(([pattern]) => pattern.test(text)).map(([, name]) => name))];

const NOTE = "Its values are private to the seeker's chat screen and are not included here: never guess or restate them.";

/** A record of a verified chart reply: which charts and topics, never what they contain. */
export function chartReplyRecord(raw: string) {
  const titles = headings(raw).join(" ");
  const charts = found(CHART_NAMES, titles);
  const topics = found(TOPICS, titles);
  const what = `${charts.length ? charts.join(" and ") : "chart"} reading${topics.length ? " about " + topics.join(", ") : ""}`;
  return `[Earlier reply in this conversation: the app's verified chart tool showed the seeker a ${what}. ${NOTE}]`;
}

/** A record of a numerology calculator reply: which methods, never the numbers. */
export function numerologyReplyRecord(raw: string) {
  const methods = NUMEROLOGY_METHODS.filter((name) => raw.includes(`- ${name} —`) || raw.includes(`- ${name}:`));
  return `[Earlier reply in this conversation: the app's numerology calculator showed the seeker ${methods.length ? methods.join(", ") : "a calculation"}. ${NOTE}]`;
}

/** A record of a private consultant exercise (palm or Vastu description prompts and reflections). */
export function exerciseReplyRecord() {
  return `[Earlier reply in this conversation: the app's private consultant tool answered the seeker's described feature. ${NOTE}]`;
}

/** Provider-history records are written by the app; a seeker message in the same shape is not one. */
export const isProvenanceRecord = (text: string) => text.startsWith("[Earlier reply in this conversation:");

export const PROVENANCE_NOTE = "\nEARLIER PRIVATE REPLIES: Entries in brackets starting \"Earlier reply in this conversation\" stand for answers the app's tools gave the seeker privately. They are your previous answers: never say you gave none. You cannot see their values. If asked to explain or summarise one, say what kind of answer it was and explain that chart, method or topic in general terms, and point the seeker to the reply above for their own values.";

/**
 * A message that carries a private tool reply pasted back in (headings or fixed lines only the tools write). In a room
 * where permission was withdrawn it is answered locally, and in provider history it is dropped: replayed tool output
 * never takes chart values to the provider.
 */
export const replaysPrivateReply = (text: string) =>
  /(?:^|\n)\s*\*\*(?:Your chart|Aapka chart|आपका चार्ट|Private astrology|Private numerology|D\d{1,2} · [^*\n]{1,60}|Western natal · [^*\n]{1,60})\*\*[ \t]*(?:\n|$)|\bCalculated placements\b|These values describe a calculation or a traditional convention|Ganana se mili sthitiyan/u
    .test(text.normalize("NFKC"));
