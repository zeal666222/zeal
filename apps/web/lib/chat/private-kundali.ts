import type { PrivateKundaliChart } from "@zeal/astrology/types";

export const PRIVATE_CHART_LABELS = {
  D1: "Ascendant (D1)", D2: "Hora (D2)", D3: "Drekkana (D3)", D7: "Saptamsha (D7)",
  D9: "Navamsha (D9)", D10: "Dashamsha (D10)", D12: "Dwadashamsha (D12)", Natal: "Western Natal",
} as const;
export type PrivateChartTab = keyof typeof PRIVATE_CHART_LABELS;

/** Western snapshots: whole-sign, or Placidus in the rooms that advertise it. */
export const isWesternSnapshot = (snapshot: PrivateKundaliChart | null) => Boolean(snapshot?.provenance.method.startsWith("western-"));

export function privateKundaliTabs(snapshot: PrivateKundaliChart | null): PrivateChartTab[] {
  if (snapshot?.provenance.status !== "verified") return ["D1", "D9"];
  if (isWesternSnapshot(snapshot)) return ["Natal"];
  return ["D1", ...snapshot.divisionalCharts.map(({ division }) => `D${division}` as const)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))];
}

/** The zodiac, ayanamsa and house system a verified snapshot was calculated with, for the panel label. */
export function privateKundaliMethodLabel(snapshot: PrivateKundaliChart | null) {
  if (snapshot?.provenance.status !== "verified") return null;
  return snapshot.provenance.method === "western-tropical-placidus" ? "Western · Tropical zodiac · Placidus houses"
    : isWesternSnapshot(snapshot) ? "Western · Tropical zodiac · Whole-sign houses"
    : "Vedic · Sidereal zodiac (Lahiri ayanamsa) · Whole-sign houses";
}

export function selectPrivateKundaliChart(snapshot: PrivateKundaliChart | null, division: PrivateChartTab) {
  if (snapshot?.provenance.status !== "verified") return null;
  if (isWesternSnapshot(snapshot)) return division === "Natal" ? snapshot.chart : null;
  return division === "D1" ? snapshot.chart
    : snapshot.divisionalCharts.find(chart => `D${chart.division}` === division) ?? null;
}

// ---- Room chart consent (BUG-001) ----
// The worker sends `chart_consent` (reply stream) and `chart-consent` (room socket) events when the seeker refuses or
// grants this room's permission to use their saved birth details. Each event starts a new consent generation: a chart
// request that began under an earlier generation is discarded when it resolves, so a delayed response can never put a
// withdrawn chart back on screen. A response the worker marks `consentRefused` always clears the panel.
export type ChartSnapshotDecision = "discard" | "withdrawn" | "apply";
export function chartSnapshotDecision(requestGeneration: number, currentGeneration: number,
  data: { chart: unknown; consentRefused?: unknown; consentVersion?: unknown }, latestConsentVersion = -1): ChartSnapshotDecision {
  if (requestGeneration !== currentGeneration) return "discard";
  if (data.consentRefused === true) return "withdrawn";
  // A chart read under an older consent version than one this client has already seen is stale.
  if (typeof data.consentVersion === "number" && data.consentVersion < latestConsentVersion) return "discard";
  return "apply";
}

/**
 * The consent event to act on, or null for a stale one. Versions only grow: an event older than the latest version
 * seen (a delayed socket frame, a replayed stream) is ignored. A refusal without a version (the worker could not read
 * the room) is always applied: it only hides charts.
 */
export function acceptConsentEvent(latestVersion: number, event: { refused: boolean; version?: unknown }) {
  if (typeof event.version !== "number") return event.refused ? { refused: true, version: latestVersion } : null;
  if (event.version < latestVersion) return null;
  return { refused: event.refused, version: event.version };
}

/** The legacy in-browser chart is shown only when the worker verified that the room's consent stands. */
export const legacyChartAllowed = (consent: { refused?: unknown; verified?: unknown } | null) =>
  consent?.verified === true && consent.refused === false;

/** A consultant's chart reply in the transcript (the worker's private chart reply marker). */
export const isPrivateChartReplyText = (text: string) =>
  /^\*\*(?:D[19]|Private astrology|Your chart|आपका चार्ट|Aapka chart)\*\*\n/u.test(text);

// ---- The chart a seeker asked to see ----
// "Create D9 chart", "D10 bhi kar do": the worker answers with its verified chart reply, whose heading names the
// division ("**D9**", or "**Your chart**" then "**D10 · Dashamsha · Sidereal (Lahiri) · Whole-sign houses**").
// The chat then shows that division of the verified snapshot inline. The heading only picks the division: the
// placements always come from the snapshot, never from reply text. A heading without the method suffix is the
// worker's "not available in this consultant's tools" line, so it shows no chart.
const DIVISION = "D(?:1|2|3|7|9|10|12)";
const CHART_HEADING = new RegExp(`^\\*\\*(${DIVISION})\\*\\*\\n|^\\*\\*(?:Your chart|आपका चार्ट|Aapka chart|Private astrology)\\*\\*\\n\\*\\*(${DIVISION}) · [^\\n]* · Whole-sign houses\\*\\*\\n`, "u");
const CHART_REQUEST = /\bd\s*-?\s*(?:1|2|3|7|9|10|12)\b|\b(?:chart|kundali|kundli|navam[sś]h?a|dasham[sś]h?a|dwadasham[sś]h?a|saptam[sś]h?a|drek+ana)\b|चार्ट|कुंडली|कुण्डली|नवांश|दशमांश/iu;

/** The division a chart reply shows, when the seeker's own message before it asked for a chart. */
export function requestedChartDivision(reply: string, request: string | undefined): PrivateChartTab | null {
  if (!request || !CHART_REQUEST.test(request)) return null;
  const heading = CHART_HEADING.exec(reply);
  return heading ? (heading[1] ?? heading[2]) as PrivateChartTab : null;
}

/** For each consultant reply that answers a chart request, the requested division, keyed by message id. */
export function requestedChartDivisions<T extends { id: string; content: string }>(messages: T[], isMine: (message: T) => boolean) {
  const divisions = new Map<string, PrivateChartTab>();
  let request: string | undefined;
  for (const message of messages) {
    if (isMine(message)) { request = message.content; continue; }
    const division = requestedChartDivision(message.content, request);
    if (division) divisions.set(message.id, division);
    request = undefined;
  }
  return divisions;
}

// ---- Which chart a reply was read from ----
// A reply is drawn only with the snapshot it was read from. When a chart reply arrives in this browser it is bound to
// the profile revision of the room's verified snapshot; the binding (message id → revision, no chart data) is kept per
// room in local storage. A reply without a binding (an older reply, or one first seen on another device) or bound to
// another revision (the seeker has since edited their birth details) shows its text only.
export type ChartReplyRevisions = Record<string, number>;
const BINDINGS_KEPT = 100;
export const chartReplyRevisionsKey = (room: string) => `zeal:chart-reply-revisions:${room}`;

export function parseChartReplyRevisions(stored: string | null): ChartReplyRevisions {
  try {
    const value: unknown = stored ? JSON.parse(stored) : {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([, revision]) => Number.isSafeInteger(revision)));
  } catch {
    return {};
  }
}

/** Binds newly arrived chart replies to a revision; an existing binding never changes. Keeps the latest bindings. */
export function bindChartReplies(revisions: ChartReplyRevisions, ids: string[], revision: number): ChartReplyRevisions {
  const fresh = ids.filter((id) => revisions[id] === undefined);
  if (!fresh.length) return revisions;
  return Object.fromEntries([...Object.entries(revisions), ...fresh.map((id) => [id, revision] as const)].slice(-BINDINGS_KEPT));
}

const SIGN = "Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces";
// The worker lists placements as "- Lagna — Virgo" and "- Moon — Virgo, house 1" (Hindi: लग्न, घर).
const LISTED_ASCENDANT = new RegExp(`^- (?:Lagna|Ascendant|लग्न) — (${SIGN})$`, "gmu");
const LISTED_PLANET = new RegExp(`^- (Sun|Moon|Mars|Mercury|Jupiter|Venus|Saturn|Rahu|Ketu) — (${SIGN}), (?:house|घर) (\\d+)$`, "gmu");
type ChartFacts = NonNullable<ReturnType<typeof selectPrivateKundaliChart>>;
/** Every placement the reply lists is the chart's own: a second check that the reply was read from this chart. */
export function replyMatchesChart(reply: string, chart: ChartFacts) {
  for (const [, sign] of reply.matchAll(LISTED_ASCENDANT)) if (sign !== chart.ascendantSign) return false;
  for (const [, planet, sign, house] of reply.matchAll(LISTED_PLANET)) {
    const placed = chart.planets.find((entry) => entry.planet === planet);
    if (!placed || placed.sign !== sign || placed.house !== Number(house)) return false;
  }
  return true;
}

/** The chart to draw with a chart reply, or null when the snapshot it was read from is not the one on hand. */
export function inlineChartFor(reply: string, division: PrivateChartTab, snapshot: PrivateKundaliChart | null,
  snapshotRevision: number | undefined, boundRevision: number | undefined) {
  if (boundRevision === undefined || snapshotRevision !== boundRevision) return null;
  const chart = selectPrivateKundaliChart(snapshot, division);
  return chart && replyMatchesChart(reply, chart) ? chart : null;
}

export const CHART_CONSENT_WITHDRAWN_NOTICE =
  "This chart reply is hidden because you withdrew permission to use your saved birth details in this conversation.";
/** After a withdrawal, chart replies already in the transcript are hidden, as the worker does on a reload. */
export function hideWithdrawnChartReplies<T extends { content: string }>(messages: T[]): T[] {
  return messages.some(({ content }) => isPrivateChartReplyText(content))
    ? messages.map((message) => isPrivateChartReplyText(message.content)
      ? { ...message, content: CHART_CONSENT_WITHDRAWN_NOTICE } : message)
    : messages;
}
