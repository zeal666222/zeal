// ============================================================================
// Astrology Test Route
// ============================================================================
// Accepts birth data, calls the astro-worker, and returns the result.
// Usage: POST /api/astrology/test
// ============================================================================

import { NextRequest, NextResponse } from "next/server";
import { getVedicChart, getWesternChart, getChineseChart, BirthTimezoneError } from "@/lib/astrology/client";

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const body = await request.json();
    const { birthDate, birthTime, birthPlace, timezone, system } = body as {
      birthDate?: string;
      birthTime?: string;
      birthPlace?: { lat: number; lng: number };
      timezone?: string;
      system?: "vedic" | "western" | "chinese";
    };

    if (!birthDate || !birthTime || (system !== "chinese" && !timezone)) {
      return NextResponse.json(
        { error: "birthDate, birthTime and (except for chinese) an IANA timezone are required" },
        { status: 400 }
      );
    }

    const birthData = {
      birthDate,
      birthTime,
      birthPlace: birthPlace ?? { lat: 21.6417, lng: 69.6033 },
      timezone,
    };

    let result: unknown;

    switch (system) {
      case "western":
        result = await getWesternChart(birthData);
        break;
      case "chinese":
        result = await getChineseChart(birthDate, birthTime);
        break;
      case "vedic":
      default:
        result = await getVedicChart(birthData);
        break;
    }

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    if (error instanceof BirthTimezoneError) {
      return NextResponse.json({ success: false, error: error.message, code: error.code }, { status: 422 });
    }
    const message = error instanceof Error ? error.message : "Unknown error";
    if (message === "Astrology worker is unavailable") {
      return NextResponse.json(
        {
          success: false,
          error:
            "Astro worker engine is offline (ASTRO_WORKER_URL unreachable). Use /api/kundali, which computes charts with the built-in local engine.",
          code: "UPSTREAM_UNAVAILABLE",
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
