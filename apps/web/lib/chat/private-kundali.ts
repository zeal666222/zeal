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
export const CHART_CONSENT_WITHDRAWN_NOTICE =
  "This chart reply is hidden because you withdrew permission to use your saved birth details in this conversation.";
/** After a withdrawal, chart replies already in the transcript are hidden, as the worker does on a reload. */
export function hideWithdrawnChartReplies<T extends { content: string }>(messages: T[]): T[] {
  return messages.some(({ content }) => isPrivateChartReplyText(content))
    ? messages.map((message) => isPrivateChartReplyText(message.content)
      ? { ...message, content: CHART_CONSENT_WITHDRAWN_NOTICE } : message)
    : messages;
}
