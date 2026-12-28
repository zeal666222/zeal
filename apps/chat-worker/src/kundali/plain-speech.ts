import type { InterpretationIntent } from "./interpretation-intent";

/**
 * Normal consultation speaks in everyday words (owner review, 28 Dec 2026): the saved chart is read in the background
 * and the seeker hears the takeaway, not the chart report. Divisional charts, house numbers, house rulers, planets,
 * signs, period names and dates, and terms such as combust or debilitated stay for an explicit request for the chart
 * details, a named chart, planet or period, or the deeper "detail mein" reading.
 */

const PLANETS = "Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Uranus|Neptune|Pluto|North Node|South Node";
const SIGNS = "Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces";
const HI_TERMS = "सूर्य|चंद्र|चन्द्र|चंद्रमा|बुध|शुक्र|मंगल|गुरु|बृहस्पति|शनि|राहु|केतु|मेष|वृषभ|मिथुन|कर्क|सिंह|कन्या|तुला|वृश्चिक|धनु|मकर|कुंभ|मीन|लग्न|भाव|दशा|महादशा|अंतर्दशा|विंशोत्तरी|नवांश|दशमांश|अस्त|नीच|उच्च|नक्षत्र|अयनांश";
// Planets and signs are matched with their capital letter, so "sun lijiye" or "cancer" in a health question are not taken
// for chart terms; the rest of the vocabulary in any case.
const CASED = new RegExp(String.raw`\b(?:${PLANETS}|${SIGNS})\b|\bD-?\d{1,2}\b|\d{1,2}(?:वाँ|वें|वां)(?![\p{L}\p{M}])|(?:घर|भाव) \d{1,2}|(?<![\p{L}\p{M}])(?:${HI_TERMS})(?![\p{L}\p{M}])|का मालिक|के मालिक|\b\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w* \d{4}\b|\d{1,2} (?:जन|फ़र|फर|मार्च|अप्रै|मई|जून|जुला|अग|सित|अक्टू|नव|दिस)\S* \d{4}`, "u");
const TERMS = /\b(?:houses?|ghar|bhava?) \d{1,2}\b|\b\d{1,2}(?:st|nd|rd|th) (?:house|ghar|bhava?)\b|\b(?:lagna|ascendant|rising sign|dasha|mahadasha|antardasha|vimshottari|combust(?:ion)?|debilitat\w*|exalt(?:ed|ation)|neech\w*|ucch\w*|navam[sś]a|dashamsha|rashi|nakshatra|kendra|trikona|upachaya|dusthana|ayanamsa|sidereal|tropical zodiac|whole-sign|placidus|lord of|ruler of|ka malik|ke malik|grahon ke daur)\b/iu;
/** Chart jargon that normal consultation never shows. */
export const hasChartJargon = (text: string) => CASED.test(text) || TERMS.test(text);

const LEADS: [string, string, string] = ["From your chart: ", "आपकी कुंडली को देखकर: ", "Aapki kundali ko dekhkar: "];
const LEADS_WESTERN: [string, string, string] = ["From your chart: ", "आपके चार्ट को देखकर: ", "Aapke chart ko dekhkar: "];

/** The request asks for the chart itself: its details, a named chart, planet, house, period or degrees, the D1/D9
 *  contrast, or the deeper reading. Everything else is normal consultation in everyday words. */
export function technicalRequest(intent: InterpretationIntent | undefined) {
  if (!intent) return false;
  // A decision ("Should I change my job?") is marked as asking for depth, but it is a personal question, not a chart one.
  return Boolean(intent.showDetails || intent.detailsOnly || intent.asksDetail && intent.stage !== "decision" || intent.planets.length
    || intent.stage === "deep" || intent.stage === "placements" || intent.stage === "navamsa" || intent.stage === "areas"
    || intent.explicitTools?.length || intent.includeAscendant || intent.degrees || intent.contrast || intent.transitDate !== undefined
    || intent.money === "details" || intent.chartNamed
    || intent.tools?.some((tool) => tool === "periods" || tool === "nakshatra" || tool === "transit" || tool === "panchang")
    || intent.topic === "placement");
}

const DANGLING = /(?:\b(?:to|toh|of|for|ki|ke|ka|aur|and|with|se|mein|par|the|a|an|kind of work|baat karein to)|(?<![\p{L}\p{M}])(?:तो|की|के|का|और|से|में|पर))$/iu;
const CUTS = /,\s*(?:kyunki|because|since|क्योंकि|jo|जो|which|where|jahan|जहाँ)\s|;\s|\s[—–]\s|:\s/gu;

/** One sentence in plain words: brackets with chart terms go, then a trailing clause that holds them; a sentence that is
 *  chart jargon through and through is dropped. */
function plainSentence(sentence: string): string | undefined {
  const text = sentence.replace(/\s*\(([^()]*)\)/gu, (whole, inner: string) => hasChartJargon(inner) ? "" : whole);
  if (!hasChartJargon(text)) return text;
  const end = /[.?!।]$/u.exec(text)?.[0] ?? ".";
  // Keep the opening of the sentence up to the first clause that holds a chart term, with its own punctuation.
  let cut = 0;
  let start = 0;
  for (const match of text.matchAll(CUTS)) {
    if (hasChartJargon(text.slice(start, match.index))) break;
    cut = match.index!;
    start = match.index! + match[0].length;
  }
  const kept = text.slice(0, cut).replace(/[\s,;:—–-]+$/u, "");
  // A lead-in such as "Seedhi baat" or "Wajah" alone is no sentence, nor is an opening that stops mid-phrase
  // ("kaam ki baat karein to", "for the kind of work").
  if (kept.split(/\s+/u).length < 5 || hasChartJargon(kept) || DANGLING.test(kept)) return undefined;
  return kept.replace(/[.?!।]$/u, "") + end;
}

/**
 * The reply in everyday words: the chart header stays, structured headings, placement lists and detail blocks go, and
 * every sentence keeps only what it says without chart jargon. At most one question remains (the last). When nothing
 * the seeker can use is left, undefined, so the caller keeps its own fallback.
 */
export function plainConsultation(reply: string, i: number, western = false): string | undefined {
  const [header, ...rest] = reply.split("\n");
  // A reply already in everyday words is left as its builder wrote it (bar a doubled or a missing caution).
  if (!hasChartJargon(rest.join("\n"))) return withCaution(singleCaution(reply), i);
  const kept: string[] = [];
  for (const block of rest.join("\n").split(/\n{2,}/u)) {
    const lines: string[] = [];
    for (const line of block.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      // A bold heading ("**D1 · Rashi …**", "**Chart details**", "**Iska matlab**") or a placement list item.
      if (/^\*\*[^*]+\*\*$/u.test(trimmed)) continue;
      if (/^(?:[-•*]|\d+\.)\s/u.test(trimmed) && hasChartJargon(trimmed)) continue;
      const body = trimmed.replace(/^\*\*[^*]+\*\*\s*/u, "");
      const sentences = body.split(/(?<=[.?!।])\s+/u).map(plainSentence).filter((s): s is string => Boolean(s));
      if (sentences.length) lines.push(sentences.join(" "));
    }
    if (lines.length) kept.push(lines.join("\n"));
  }
  // At most one question: the last one asked. Lines (a numbered list) keep their own line breaks.
  let seen = false;
  for (let b = kept.length - 1; b >= 0; b--) {
    const lines = kept[b]!.split("\n");
    for (let l = lines.length - 1; l >= 0; l--) {
      const parts = lines[l]!.split(/(?<=[.?!।])\s+/u).reverse().filter((s) => {
        if (!s.trim().endsWith("?")) return true;
        if (seen) return false;
        seen = true;
        return true;
      }).reverse();
      lines[l] = parts.join(" ");
    }
    kept[b] = lines.filter((line) => line.trim()).join("\n");
  }
  const blocks = kept.filter((block) => block.trim());
  const insight = blocks.filter((block) => !/\?$/u.test(block.trim()));
  if (!insight.length || insight.join(" ").length < 60) return undefined;
  // The answer says it is read from the chart when no sentence already does.
  if (!blocks.some((block) => /\b(?:chart|kundali|kundli)\b|कुंडली|चार्ट/iu.test(block))) {
    const lead = (western ? LEADS_WESTERN : LEADS)[i]!;
    const first = blocks[0]!;
    blocks[0] = lead + (i === 1 ? first : first.charAt(0).toLowerCase() + first.slice(1));
  }
  return withCaution(singleCaution([header, blocks.join("\n\n")].join("\n")), i);
}

const STEP_LEAD = /^(?:One (?:small|practical) step|One step|Ek (?:chhota|practical) kadam|Ek kadam|Abhi ke liye ek chhota kadam|एक (?:छोटा|व्यावहारिक) कदम|अभी के लिए एक छोटा कदम)/u;
const CAUTION_LINE: [string, string, string] = ["Take this as a tendency, not a promise.", "इसे संकेत मानिए, वादा नहीं।", "Ise ishaara maaniye, vaada nahi."];

/** Every chart answer says once that it reads a tendency, not a promise: when the builder said nothing of the kind, the
 *  line goes at the end of the reading, before the step and the closing question. */
function withCaution(reply: string, i: number) {
  if (CAUTION.test(reply)) return reply;
  const [header, ...rest] = reply.split("\n");
  const blocks = rest.join("\n").split(/\n{2,}/u);
  let at = blocks.findIndex((block) => STEP_LEAD.test(block.trim()));
  if (at < 0) at = blocks.length - (/\?/u.test(blocks.at(-1) ?? "") ? 1 : 0);
  if (at <= 0) return reply;
  blocks[at - 1] = blocks[at - 1]!.trimEnd() + " " + CAUTION_LINE[i];
  return [header, blocks.join("\n\n")].join("\n");
}

const TRADITION_NOTE = /^(?:This is what your chart shows and how astrology reads it|यह आपके चार्ट की बात है|Yeh aapke chart ki baat hai)[^\n]*$/u;
const CAUTION = /ishaar|tendenc|not a (?:promise|guarantee|verdict)|guarantee nahi|vaad[ae] nahi|वादा नहीं|गारंटी नहीं|संकेत|jhukaav|leaning|pakke faisle nahi|पक्के फ़ैसले नहीं/iu;

/** The closing tradition note goes when the reply already says, in its own words, that it is no promise. */
function singleCaution(reply: string) {
  const blocks = reply.split(/\n{2,}/u);
  const last = blocks.at(-1)?.trim() ?? "";
  if (blocks.length > 1 && TRADITION_NOTE.test(last) && CAUTION.test(blocks.slice(0, -1).join("\n"))) return blocks.slice(0, -1).join("\n\n");
  return reply;
}
