// ============================================================================
// Dasha Route (Vimshottari Dasha)
// ============================================================================

import { computeVimshottariDasha } from "@zeal/astrology";
import type { BirthData } from "@zeal/astrology";

export function handleDasha(birthData: BirthData): Response {
  const dasha = computeVimshottariDasha(birthData);

  const response = {
    success: true,
    data: dasha,
  };

  return new Response(JSON.stringify(response), {
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
