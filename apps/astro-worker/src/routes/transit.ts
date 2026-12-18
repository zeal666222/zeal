// ============================================================================
// Transit Route
// ============================================================================

import { computeTransit, computeWesternTransit } from "@zeal/astrology";
import type { BirthData } from "@zeal/astrology";

interface TransitInput extends BirthData {
  transitDate: string;
}

export function handleTransit({ transitDate, ...birthData }: TransitInput): Response {
  // Compute both Vedic and Western transits
  const vedicTransit = computeTransit(birthData, transitDate);
  const westernTransit = computeWesternTransit(birthData, transitDate);

  const response = {
    success: true,
    data: {
      vedic: vedicTransit,
      western: westernTransit,
    },
  };

  return new Response(JSON.stringify(response), {
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
