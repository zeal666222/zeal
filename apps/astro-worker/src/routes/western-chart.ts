// ============================================================================
// Western Chart Route
// ============================================================================

import {
  computeWesternNatalChart,
} from "@zeal/astrology";
import type { BirthData, HouseSystem } from "@zeal/astrology";

interface WesternChartInput extends BirthData {
  houseSystem: string;
}

export function handleWesternChart({ houseSystem: requested, ...birthData }: WesternChartInput): Response {
  const validSystems: HouseSystem[] = ["placidus", "whole-sign", "koch", "equal"];
  const houseSystem: HouseSystem = validSystems.includes(requested as HouseSystem)
    ? (requested as HouseSystem)
    : "placidus";

  const chart = computeWesternNatalChart(birthData, houseSystem);

  const response = {
    success: true,
    data: {
      chart,
    },
  };

  return new Response(JSON.stringify(response), {
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
