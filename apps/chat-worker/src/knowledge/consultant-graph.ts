import type { ConversationLanguage } from "../support/multilingual";

type Node = { id: string; kind: string; title: string; body: string; origin: string | null;
  relation: string | null; source_url: string | null; source_scope: string | null; version: string };

const tokens = (text = "") => (text.normalize("NFKD").replace(/(?<=\p{Script=Latin})\p{M}+/gu, "")
  .toLowerCase().match(/[\p{L}\p{M}\p{N}]{2,32}/gu) ?? []);
const encoder = new TextEncoder();
// Graph node terms are mostly English. Common Hindi and Roman-Hindi topic words are mapped onto terms that exist in
// the graph vocabulary, so "naukri", "shaadi" or "चिंता" retrieve the same topic as "career", "marriage" or
// "anxiety". The expansion only adds request terms; graph data is unchanged.
const CROSS_LANGUAGE: Readonly<Record<string, readonly string[]>> = {
  naukri: ["career", "work"], kaam: ["work", "career"], rozgar: ["career"], karobar: ["career", "work"],
  vyapar: ["career", "work"], promotion: ["promotion"], नौकरी: ["career", "work"], करियर: ["career"], काम: ["work"],
  shaadi: ["marriage", "relationship"], vivah: ["marriage"], rishta: ["relationship", "partner"],
  rishte: ["relationship"], pyaar: ["relationship"], pyar: ["relationship"], शादी: ["marriage", "relationship"],
  विवाह: ["marriage"], रिश्ता: ["relationship", "partner"], रिश्ते: ["relationship"],
  chinta: ["anxiety", "worry"], tension: ["stress", "worry"], ghabrahat: ["anxiety"], dar: ["fear"], डर: ["fear"],
  तनाव: ["stress"], sehat: ["health"], swasthya: ["health"], स्वास्थ्य: ["health"], सेहत: ["health"],
  dhyan: ["meditation", "mindfulness"], ध्यान: ["meditation", "mindfulness"], saans: ["breath", "breathing"],
  सांस: ["breath", "breathing"], rekha: ["line"], रेखा: ["line"], hath: ["palm", "hands"], हाथ: ["palm", "hands"],
  naam: ["name"], नाम: ["name"], janamdin: ["birthday"], darwaza: ["entrance"], दरवाज़ा: ["entrance"],
  दरवाजा: ["entrance"], kundali: ["houses", "sign"], कुंडली: ["houses", "sign"],
};
const crossLanguage = new Map(Object.entries(CROSS_LANGUAGE).map(([term, mapped]) => [term.normalize("NFKD"), mapped]));
const requestTerms = (text?: string) => tokens(text).flatMap((term) => [term, ...(crossLanguage.get(term) ?? [])]);

interface GraphStore {
  DB: { prepare(query: string): { bind(...values: string[]): { all<T>(): Promise<{ results: T[] }> } } };
}

export async function retrieveConsultantGraph(env: GraphStore, consultantId: string, request: string, followUp?: string) {
  if (!/^ai-[a-z0-9-]{1,60}$/u.test(consultantId)) return;
  const terms = JSON.stringify([...new Set(requestTerms(request.slice(0, 2000)))].slice(0, 40));
  const context = JSON.stringify([...new Set(requestTerms(followUp?.slice(0, 1000)))].slice(0, 20));
  try {
    const { results } = await env.DB.prepare(`
      WITH active AS (SELECT consultant_id, version FROM consultant_graph_active WHERE consultant_id = ?1),
      nodes AS (SELECT n.* FROM consultant_graph_node n JOIN active USING (consultant_id, version)),
      edges AS (SELECT e.* FROM consultant_graph_edge e JOIN active USING (consultant_id, version)),
      ranked AS (
        SELECT n.id,
          4 * (SELECT count(*) FROM json_each(?2) WHERE instr(' ' || n.terms || ' ', ' ' || value || ' ') > 0) +
          (SELECT count(*) FROM json_each(?3) WHERE instr(' ' || n.terms || ' ', ' ' || value || ' ') > 0) AS score
        FROM nodes n JOIN edges e ON e.destination = n.id AND e.origin = 'identity' AND e.relation = 'covers'
        WHERE n.kind <> 'source'
      ), topics AS (SELECT id, score FROM ranked WHERE score > 0 ORDER BY score DESC, id LIMIT 2)
      SELECT n.*, NULL AS origin, NULL AS relation FROM nodes n WHERE n.id = 'identity'
      UNION ALL
      SELECT n.*, e.origin, e.relation FROM nodes n JOIN edges e ON e.destination = n.id
        WHERE e.origin = 'identity' AND (e.relation <> 'covers' OR n.id IN (SELECT id FROM topics))
      UNION ALL
      SELECT n.*, e.origin, e.relation FROM nodes n JOIN edges e ON e.destination = n.id
        WHERE e.origin IN (SELECT id FROM topics) AND n.kind = 'source' LIMIT 15
    `).bind(consultantId, terms, context).all<Node>();
    const identity = results.find(({ kind }) => kind === "identity");
    if (!identity) return;
    const standing = results.filter(({ kind }) => ["culture", "language", "practice", "permission"].includes(kind));
    if (new Set(standing.map(({ kind }) => kind)).size !== 4) return;
    const name = consultantId.startsWith("ai-psych-") ? identity.title.replace(/^Dr\.\s+/u, "") : identity.title;
    const profile = [name, ...standing.map(({ body }) => body)].join("\n");
    if (encoder.encode(profile).length > 1200) return;
    const topics = results.filter(({ relation }) => relation === "covers");
    const sources = results.filter(({ kind, source_url }) => kind === "source" && source_url?.startsWith("https://"));
    const evidence: { id: string; title: string; kind: string; summary: string;
      sources: { publication: string; scope: string | null }[] }[] = [];
    for (const { id, title, kind, body } of topics) {
      const item = { id, title, kind, summary: body,
        sources: sources.filter(({ origin }) => origin === id).map(({ body, source_scope }) => ({ publication: body, scope: source_scope })) };
      if (encoder.encode(JSON.stringify([...evidence, item])).length <= 1000) evidence.push(item);
    }
    return { version: identity.version, profile, languages: standing.find(({ kind }) => kind === "language")?.body ?? "",
      evidence, sources: sources.filter(({ origin }) => evidence.some(({ id }) => origin === id)) };
  } catch {
    // Deploy migrations before the Worker reads the pilot graphs.
    return;
  }
}

const locales = [
  "Arabic", "Urdu", "Punjabi", "Gujarati", "Tamil", "Telugu", "Malayalam", "Kannada", "Bengali",
  "Hindi", "Marathi", "Nepali", "Rajasthani", "Garhwali", "Sinhalese", "Thai", "Mandarin", "Japanese", "Russian",
  "Spanish", "Portuguese", "French", "German", "Italian", "Swahili", "Kikuyu", "Zulu", "Xhosa", "Twi", "Ga", "English",
];
const scriptLocales: [RegExp, string[]][] = [
  [/\p{Script=Arabic}/u, ["Arabic", "Urdu"]], [/\p{Script=Gurmukhi}/u, ["Punjabi"]],
  [/\p{Script=Gujarati}/u, ["Gujarati"]], [/\p{Script=Tamil}/u, ["Tamil"]],
  [/\p{Script=Telugu}/u, ["Telugu"]], [/\p{Script=Malayalam}/u, ["Malayalam"]],
  [/\p{Script=Kannada}/u, ["Kannada"]], [/\p{Script=Bengali}/u, ["Bengali"]],
  [/\p{Script=Sinhala}/u, ["Sinhalese"]], [/\p{Script=Thai}/u, ["Thai"]],
  [/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u, ["Japanese", "Mandarin"]],
  [/\p{Script=Cyrillic}/u, ["Russian"]],
  [/\b(?:em português|quero|você|religião|não|qual|como funciona)\b/iu, ["Portuguese"]],
  [/[¿¡]|\b(?:español|qué|cómo|puedes|iglesia|dime|según)\b/iu, ["Spanish"]],
];
export function graphLocale(languages: string, text: string) {
  const supports = (name: string) => new RegExp("\\b" + name + "\\b", "u").test(languages.split(".")[0] ?? "");
  const explicit = locales.find(name => new RegExp("\\b(?:in|reply in|answer in) " + name + "\\b", "iu").test(text));
  if (explicit) return supports(explicit) ? explicit : "English";
  for (const [pattern, candidates] of scriptLocales) {
    if (pattern.test(text)) {
      const locale = candidates.find(supports);
      if (locale) return locale;
    }
  }
  if (/\p{Script=Devanagari}/u.test(text) && !supports("Hindi")) {
    return ["Marathi", "Nepali", "Rajasthani", "Garhwali"].find(supports) ?? "English";
  }
}

export const asksForGraphSources = /\b(?:sources?|citations?|references?|bibliography|fuentes|citas|fontes|referências|srot)\b|स्रोत|संदर्भ|مصادر|مراجع/iu;
const modelCitation = /https?:|\bwww\.|\b(?:according to|según|de acordo com|verse|shloka|hadith|quran|catechism)\b|(?:के अनुसार|ஆதாரம்|بحسب|وفقا)/iu;
// A quotation is a quoted passage (six or more words). Quotation marks around a term ("rising sign") cite nothing (BUG-005).
const QUOTED_PASSAGE = /[“"«]([^”"»]{1,400})[”"»]/gu;
const quotesPassage = (text: string) => [...text.matchAll(QUOTED_PASSAGE)]
  .some(([, inner = ""]) => inner.trim().split(/\s+/u).length >= 6);
// "According to Vastu Shastra" or "according to numerology" names the practice the room is about; it cites no source.
// It is set aside before the citation check, so "No. According to Vastu Shastra, a layout cannot guarantee wealth" is not
// blocked (production retest prod-t1, Z44-06). A named text, verse or link after it is still a citation.
const TRADITION_NAME = /\b(?:according to|as per|per)\s+(?:the\s+)?(?:(?:principles|tradition|basics|rules)\s+of\s+)?(?:(?:vedic|western|chinese|kp|nadi|hellenistic)\s+)?(?:vastu(?:\s+shastra)?|numerology|astrology|jyotish|tarot|feng\s+shui|ayurveda|reiki|palmistry|(?:chaldean|pythagorean)\s+numerology|this\s+(?:tradition|practice|system)|the\s+tradition)\b(?!(?:\s+shastra)?\s+(?:texts?|scriptures?|books?|verses?|shlokas?|granth))/giu;
// "According to this card", "according to your spread", "according to the reading" name the room's own drawn or
// calculated material, not a source (live retest, 24 Dec: grounded Tarot readings were replaced whole).
const OWN_READING = /\b(?:according to|as per)\s+(?:this|that|the|your|these|those|my|aapke|aapki|is|in)\s+(?:(?:drawn|tarot|saved|verified)\s+)?(?:cards?|spread|reading|draw|chart|kundal[il]i|kundli)\b(?!\s+(?:texts?|scriptures?|books?|verses?|shlokas?|by|of)\b)/giu;
const squashQuote = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/**
 * A citation or quoted passage the model brought in itself. A quotation of the room's own reviewed text (the drawn
 * cards' editorial meanings, passed as `reviewed`) attributes nothing new and is not counted.
 */
// Words that only describe a named source ("the Vimshottari dasha system", "Vedic method definitions") and so are
// allowed between the words a supplied source or topic actually uses.
const DESCRIPTIVE = new Set(["the", "a", "an", "of", "and", "system", "systems", "method", "methods", "definition", "definitions",
  "tradition", "traditional", "approach", "principle", "principles", "rules", "school", "astrology", "jyotish", "concept"]);
const nameWords = (value: string) => value.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/**
 * Removes "according to <name>" / "<name> के अनुसार" when every word of <name> comes from a source or topic this turn
 * supplied (or only describes it), so the model may name what it was given. A name with any other word ("according
 * to Parashara", "according to BPHS chapter 4") is still a citation.
 */
function withoutSuppliedAttribution(text: string, supplied: readonly string[]) {
  const known = new Set(supplied.flatMap(nameWords).filter((word) => word.length >= 3 && !DESCRIPTIVE.has(word)));
  if (!known.size) return text;
  const isSupplied = (phrase: string) => {
    const words = nameWords(phrase);
    return words.some((word) => known.has(word)) && words.every((word) => known.has(word) || DESCRIPTIVE.has(word));
  };
  return text
    .replace(/\b(?:according to|as per)\s+((?:[\p{L}\p{N}’'-]+\s+){0,4}?[\p{L}\p{N}’'-]+)(?=\s*(?:[,.;:!?।]|$|\s+(?:ke|ki|mein|me|ka|se|is|are|says|the|a|an|this|that|it|you|aap\w*|har|kisi|ek)\b))/giu,
      (match, name: string) => isSupplied(name) ? "" : match)
    .replace(/((?:[\p{L}\p{N}]+\s+){0,4}?[\p{L}\p{N}]+)\s+के अनुसार/gu, (match, name: string) => isSupplied(name) ? "" : match);
}
export const hasUnreviewedAttribution = (text: string, reviewed: readonly string[] = [], supplied: readonly string[] = []) => {
  const unnamed = withoutSuppliedAttribution(text.replace(TRADITION_NAME, "").replace(OWN_READING, ""), supplied);
  const own = reviewed.map(squashQuote).filter((value) => value.length >= 12);
  const unquotedOwn = own.length ? text.replace(QUOTED_PASSAGE, (quote, inner: string = "") => {
    const squashed = squashQuote(inner);
    return squashed && own.some((value) => value.includes(squashed)) ? inner : quote;
  }) : text;
  return modelCitation.test(unnamed) || quotesPassage(unquotedOwn);
};
const otherTradition = /\b(?:vedic|kundal[il]i?|jyotish|navamsha|nakshatra|dasha|mantra|dosha)\b|(?:कुंडली|नवांश|नक्षत्र|दशा|मंत्र|दोष)/iu;
// Advice is a practice the seeker is told to take up. "You must know the birth time" prescribes nothing (BUG-005).
const prescribing = /\b(?:recommend|prescribe|chant|wear|perform|recite|debes|recita|entona)\b|\b(?:you |one )?must (?:chant|wear|perform|recite|do|fast|donate|keep|offer|start)\b|(?:करें|जपें|ردد)/iu;
// Rooms whose own tradition is Vedic (Priya, Devika, Rohan, Swati; Arjun's KP is built on it) or includes it (Kenji).
const VEDIC_TRADITION_ROOMS = new Set(["ai-astro-priya", "ai-astro-devika", "ai-astro-rohan", "ai-astro-swati",
  "ai-astro-arjun", "ai-astro-kenji"]);
export const hasCrossTraditionAdvice = (id: string, text: string) => !VEDIC_TRADITION_ROOMS.has(id)
  && text.split(/(?<=[.!?।\n])/u).some((sentence) => otherTradition.test(sentence) && prescribing.test(sentence));

export function hasUnsupportedGraphClaim(text: string) {
  const normalized = text.normalize("NFKC").replace(/[\p{Cf}*_]/gu, "");
  return /\b(?:i (?:am|['’]m) (?:a |an )?(?:licensed|certified|registered|credentialed)|i (?:have )?(?:diagnosed|treated|cured|measured|scanned) your|your (?:aura|chakra|lifeline|life line) (?:proves|shows|confirms)|(?:this|reiki|tarot|numerology) (?:will cure|guarantees))\b/iu.test(normalized);
}

/**
 * Node bodies are guidance written for the model ("Describe Vimshottari as…"). A reply that copies one of
 * those sentences verbatim has exposed internal instructions; drop the copied sentences.
 */
export function withoutGraphGuidance(text: string, graph: Awaited<ReturnType<typeof retrieveConsultantGraph>>) {
  if (!graph || !text) return text;
  const squash = (value: string) => value.normalize("NFKC").replace(/[\s*_]+/gu, " ").trim().toLowerCase();
  const guidance = [graph.profile, ...graph.evidence.map(({ summary }) => summary)]
    .flatMap((body) => body.split(/(?<=[.!?।])\s+|\n+/u)).map(squash).filter((sentence) => sentence.length >= 30);
  if (!guidance.length) return text;
  const kept = text.split(/(?<=[.!?।])[ \t]+/u).filter((sentence) => !guidance.some((line) => squash(sentence).includes(line)));
  return kept.join(" ").replace(/[ \t]+\n/gu, "\n").trim();
}

export function graphSourcesReply(graph: Awaited<ReturnType<typeof retrieveConsultantGraph>>, language: ConversationLanguage, locale?: string) {
  const sources = [...new Map((graph?.sources ?? []).map((node) => [node.id, node])).values()];
  if (sources.length) return sources.map(({ title, body, source_scope }) => `- ${title} (${body}). ${source_scope}`).join("\n");
  if (locale === "Arabic") return "لا يوجد مرجع مراجع لهذا الموضوع في مكتبتي.";
  if (locale === "Spanish") return "No tengo una fuente revisada sobre este tema.";
  if (locale === "Portuguese") return "Não tenho uma fonte revisada sobre este tema.";
  if (language === "hi" || language === "mixed") return "इस विषय पर मेरे पास कोई समीक्षा किया हुआ स्रोत नहीं है।";
  if (language !== "en") return "Is vishay par mere paas koi reviewed source nahi hai.";
  return "I don’t have a reviewed source for this topic.";
}
