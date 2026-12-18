// ============================================================================
// Vedic Chart Route
// ============================================================================

import {
  computeRashiChart,
  computeNavamsaChart,
  computeDivisionalChart,
  computeShadbala,
  computeAshtakavarga,
  computePanchanga,
} from "@zeal/astrology";
import type { BirthData, NatalChart, DivisionalChart } from "@zeal/astrology";

interface VedicChartInput extends BirthData {
  chartType: string;
  divisionalNumber?: number;
}

export function handleVedicChart({ chartType, divisionalNumber, ...birthData }: VedicChartInput): Response {
  let chart: NatalChart | DivisionalChart;

  switch (chartType) {
    case "rashi":
      chart = computeRashiChart(birthData);
      break;
    case "navamsa":
      chart = computeNavamsaChart(birthData);
      break;
    case "divisional": {
      const divNum = divisionalNumber ?? 9;
      chart = computeDivisionalChart(birthData, divNum);
      break;
    }
    default:
      return new Response(
        JSON.stringify({
          success: false,
          error: `Unknown chartType: ${chartType}. Use 'rashi', 'navamsa', or 'divisional'.`,
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
  }

  // Include additional calculations
  const shadbala = computeShadbala(birthData);
  const ashtakavarga = computeAshtakavarga(birthData);
  const panchanga = computePanchanga(birthData);

  const response = {
    success: true,
    data: {
      chart,
      shadbala,
      ashtakavarga,
      panchanga,
    },
  };

  return new Response(JSON.stringify(response), {
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
