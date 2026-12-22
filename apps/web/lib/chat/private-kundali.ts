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
