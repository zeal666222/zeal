// A dual-tradition room (Kenji) reads either the sidereal Vedic chart or the tropical Western chart, or sets them side by
// side. Each reading comes from its own verified snapshot with its own zodiac, ayanamsa and house labels; placements
// from one convention are never written into the other.
import type { InterpretationIntent } from "./interpretation-intent";

export type ChartTradition = "vedic" | "western";
export type TraditionRequest = ChartTradition | "both";

const DUAL_TRADITION_ROOMS = new Set(["ai-astro-kenji"]);
export const hasDualTraditionChart = (consultantId: string) => DUAL_TRADITION_ROOMS.has(consultantId);

// Words that only a sidereal (Jyotish) reading answers. "Kundali" alone stays the room's default chart, as in the
// Western rooms, so it does not switch tradition by itself.
const VEDIC = /\b(?:vedic|sidereal|jyotish|parashari|parasari|lahiri|nirayana|ayanamsh?a|rashi|d\s*-?\s*[19]|navam(?:sa|sha|sh)|nakshatras?|pada|(?:maha|antar)?dasha|vimshottari|rahu|ketu|lagna)\b|वैदिक|निरयन|ज्योतिष|पाराशरी|राशि|नवांश|नवमांश|नक्षत्र|दशा|राहु|केतु|लग्न/iu;
const WESTERN = /\b(?:western|tropical|natal chart|north\s*node|south\s*node|uranus|neptune|pluto|sun sign|rising sign)\b|पाश्चात्य|ट्रॉपिकल|सायन/iu;
const BOTH = /\b(?:both|two|dono|donon)\s+(?:charts?|systems?|traditions?|zodiacs?|methods?|kundalis?|kundlis?)\b|\b(?:side by side|compare (?:the |my )?(?:charts|systems|traditions|zodiacs))\b|दोनों\s*(?:चार्ट|पद्धति|पद्धतियों|कुंडली|राशिचक्र)/iu;

/** The tradition a turn names: one of them, both, or none (the caller keeps the conversation's current one). */
export function requestedTradition(text: string): TraditionRequest | undefined {
  const vedic = VEDIC.test(text);
  const western = WESTERN.test(text);
  if ((vedic && western) || BOTH.test(text)) return "both";
  return vedic ? "vedic" : western ? "western" : undefined;
}

/** The previous intent with every tool tied to another convention removed, so a switched follow-up starts clean. */
export function intentForTradition(previous: InterpretationIntent | undefined, tradition: TraditionRequest) {
  if (!previous || (previous.tradition ?? "western") === tradition) return previous;
  return { ...previous, tools: undefined, explicitTools: undefined, transitSystem: undefined, tradition };
}

export const traditionsOf = (tradition: TraditionRequest | undefined): ChartTradition[] =>
  tradition === "both" ? ["western", "vedic"] : [tradition ?? "western"];

/** A Western snapshot, whatever its house system (whole-sign, or Placidus in the rooms that advertise it). */
/**
 * Version of the Western calculation a stored reply was read from. 2 = Swiss-Ephemeris-verified Placidus and the
 * date's true obliquity for Ascendant/Midheaven (Phase 3B); unversioned replies came from the earlier calculation.
 * Bump it whenever a Western chart's placements can change, so stored replies are never shown under a new chart.
 */
export const WESTERN_CHART_VERSION = 2;

export const isWesternChart = (chart: { provenance: { method: string } }) => chart.provenance.method.startsWith("western-");

// Rooms whose Western readings advertise Placidus houses. Their snapshots use the Swiss-Ephemeris-verified Placidus
// cusps; a birth inside the polar circles (where Placidus is undefined) is calculated and labelled whole-sign instead.
const PLACIDUS_ROOMS = new Set(["ai-astro-ananya", "ai-astro-emma", "ai-astro-kenji"]);
export const usesPlacidusHouses = (consultantId: string) => PLACIDUS_ROOMS.has(consultantId);
