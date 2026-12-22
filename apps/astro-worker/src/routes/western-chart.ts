// ============================================================================
// Western Chart Route
// ============================================================================

import {
  computeWesternNatalChart,
  HouseSystemUnavailableError,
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

  let chart;
  try {
    chart = computeWesternNatalChart(birthData, houseSystem);
  } catch (error) {
    // Placidus is undefined inside the polar circles. Say so; never return another system under the Placidus label.
    if (error instanceof HouseSystemUnavailableError) {
      return new Response(JSON.stringify({ success: false, code: "house_system_unavailable", houseSystem,
        error: error.reason === "unverified"
          ? `${houseSystem} houses are not available: the calculation is not verified. Request placidus, whole-sign or equal houses instead.`
          : `${houseSystem} houses cannot be calculated for this birth (${error.reason}). Request whole-sign or equal houses instead.` }), {
        status: 422, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });
    }
    throw error;
  }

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
