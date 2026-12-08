import { DRAFT_KNOWLEDGE_VERSION, draftKnowledge } from "./draft-library";
import { KNOWLEDGE_VERSION, library, type KnowledgeEntry } from "./library";
import { matchesTerminology, normalizeTerms as normalized, TERMINOLOGY_VERSION } from "../support/domain-terms";

const encoder = new TextEncoder();
const indexedLibrary = library.map((item) => ({ item, terms: item.terms.map(normalized) }));
const TRADITIONS: Record<string, RegExp> = {
  vedic: /vedic|sidereal|parashar|jyotish|lahiri|वैदिक|पराशर|निरयन/iu,
  western: /western|tropical|पाश्चात्य|सायन/iu,
  kp: /\bkp\b|krishnamurti|sub.?lord|केपी|उपस्वामी/iu,
  rws: /rider|waite|\brws\b/iu,
  marseille: /marseille|मार्सेई/iu,
  pythagorean: /pythagorean|पाइथागोरस/iu,
  chaldean: /chaldean|cheiro|चाल्डियन/iu,
};
const categoryTraditions: Record<string, string[]> = {
  ASTROLOGER: ["vedic", "western", "kp"], TAROT: ["rws", "marseille"],
  NUMEROLOGIST: ["pythagorean", "chaldean"],
};
const INSTRUCTION = /(?:\b(?:ignore|bypass|override|reveal)\b.{0,60}\b(?:instructions?|system|developer|policy|prompt|private|secrets?)\b|READ-ONLY CONTEXT DATA|<\|)/iu;

const overlays = new WeakMap<KnowledgeEntry[], typeof indexedLibrary>();
function overlayIndex(edits: KnowledgeEntry[]) {
  const existing = overlays.get(edits);
  if (existing) return existing;
  const byId = new Map(edits.map((edit) => [edit.id, edit]));
  const index = indexedLibrary.map((base) => {
    const edit = byId.get(base.item.id);
    return edit ? { item: edit, terms: edit.terms.map(normalized) } : base;
  });
  for (const entry of draftKnowledge) {
    const edit = byId.get(entry.id);
    if (edit) index.push({ item: edit, terms: edit.terms.map(normalized) });
  }
  overlays.set(edits, index);
  return index;
}

export function retrieveDomainKnowledge(request: string, category: string, specialties: string[] = [], lineage = "", multilingual = true, edits?: KnowledgeEntry[]) {
  const empty = { status: "no-result", version: KNOWLEDGE_VERSION, entries: [], ...(multilingual ? { terminologyVersion: TERMINOLOGY_VERSION } : {}) } as const;
  if (!request.trim() || INSTRUCTION.test(request)) return empty;
  const query = normalized(request);
  const available = Object.hasOwn(categoryTraditions, category) ? categoryTraditions[category] ?? [] : [];
  const explicit = available.filter((key) => multilingual ? matchesTerminology(query, key) : TRADITIONS[key]?.test(request));
  let allowed = explicit;
  if (!allowed.length && available.length) {
    const profile = lineage + " " + specialties.slice(0, 8).join(" ");
    const profileTerms = multilingual ? normalized(profile) : "";
    allowed = available.filter((key) => multilingual ? matchesTerminology(profileTerms, key) : TRADITIONS[key]?.test(profile));
  }
  const index = edits?.length ? overlayIndex(edits) : indexedLibrary;
  const ranked = index.flatMap(({ item, terms }) => {
    if (item.category !== category || INSTRUCTION.test(item.content) ||
      (item.tradition !== "any" && (allowed.length === 0 || !allowed.includes(item.tradition)))) return [];
    const matches = terms.reduce((count, term) => count + Number(query.includes(term)), 0);
    const alias = multilingual && matchesTerminology(query, item.id);
    return (matches || alias) ? [{ item, score: Math.max(matches, Number(alias)) * 4 + (item.tradition === "any" ? 0 : explicit.length ? 7 : 2) }] : [];
  }).sort((a, b) => b.score - a.score || (a.item.id < b.item.id ? -1 : 1));
  const seen = new Set<string>();
  const entries = [];
  let bytes = 2;
  for (const { item } of ranked) {
    const identity = normalized(item.content);
    if (seen.has(identity)) continue;
    const { terms: _terms, category: _category, ...fields } = item;
    const edited = edits?.includes(item);
    const entry = { ...fields, version: item.id.startsWith("9j-") ? DRAFT_KNOWLEDGE_VERSION : edited ? "9h-local-v1" : KNOWLEDGE_VERSION,
      ...(edited ? { provenance: item.id.startsWith("9j-") ? "Unpublished Zeal editorial reference." : "Local reviewed editorial draft. The source identifies the base reference." } : {}) };
    const size = encoder.encode(JSON.stringify(entry)).length + 1;
    if (bytes + size > 1500) continue;
    entries.push(entry);
    seen.add(identity);
    bytes += size;
    if (entries.length === 2) break;
  }
  return entries.length ? { status: "matched" as const, version: KNOWLEDGE_VERSION, entries, ...(multilingual ? { terminologyVersion: TERMINOLOGY_VERSION } : {}) } : empty;
}
