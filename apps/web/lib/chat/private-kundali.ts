import type { PrivateKundaliChart } from "@zeal/astrology/types";

export const PRIVATE_CHART_LABELS = {
  D1: "Ascendant (D1)", D2: "Hora (D2)", D3: "Drekkana (D3)", D7: "Saptamsha (D7)",
  D9: "Navamsha (D9)", D10: "Dashamsha (D10)", D12: "Dwadashamsha (D12)", Natal: "Western Natal",
} as const;
export type PrivateChartTab = keyof typeof PRIVATE_CHART_LABELS;

export function privateKundaliTabs(snapshot: PrivateKundaliChart | null): PrivateChartTab[] {
  if (snapshot?.provenance.status !== "verified") return ["D1", "D9"];
  if (snapshot.provenance.method === "western-tropical-whole-sign") return ["Natal"];
  return ["D1", ...snapshot.divisionalCharts.map(({ division }) => `D${division}` as const)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))];
}

export function selectPrivateKundaliChart(snapshot: PrivateKundaliChart | null, division: PrivateChartTab) {
  if (snapshot?.provenance.status !== "verified") return null;
  if (snapshot.provenance.method === "western-tropical-whole-sign") return division === "Natal" ? snapshot.chart : null;
  return division === "D1" ? snapshot.chart
    : snapshot.divisionalCharts.find(chart => `D${chart.division}` === division) ?? null;
}
