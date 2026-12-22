// ============================================================================
// Astro Worker - Cloudflare Worker Entry Point
// ============================================================================
// API server for astrology calculations.
// Deployable as a Cloudflare Worker with WASM support.
// ============================================================================

import { handleVedicChart } from "./routes/vedic-chart";
import { handleWesternChart } from "./routes/western-chart";
import { handleChineseChart } from "./routes/chinese-chart";
import { handleDasha } from "./routes/dasha";
import { handleTransit } from "./routes/transit";
import { handleHealth } from "./routes/health";
import { resolveLocalBirthTime, type BirthData } from "@zeal/astrology";

export interface Env {
  ENVIRONMENT: string;
}

/** CORS headers for cross-origin requests */
const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Expose-Headers": "X-Zeal-Astro-Contract",
  "Access-Control-Max-Age": "86400",
};

function jsonResponse(data: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...CORS_HEADERS,
    },
  });
}

function errorResponse(message: string, status: number = 400): Response {
  return jsonResponse({ success: false, error: message }, status);
}

/** Validate birth data fields */
function validateBirthData(body: Record<string, unknown>): { birthData: BirthData } | { error: string } {
  const birthDate = body.birthDate;
  const birthTime = body.birthTime;
  const timezone = body.timezone;
  const birthPlace = body.birthPlace as { lat: number; lng: number } | undefined;

  if (!birthDate || typeof birthDate !== "string") {
    return { error: "birthDate is required (format: YYYY-MM-DD)" };
  }
  if (!birthTime || typeof birthTime !== "string") {
    return { error: "birthTime is required (format: HH:MM)" };
  }
  if (!birthPlace || typeof birthPlace.lat !== "number" || typeof birthPlace.lng !== "number") {
    return { error: "birthPlace with lat and lng is required" };
  }
  if (birthPlace.lat < -90 || birthPlace.lat > 90) {
    return { error: "Latitude must be between -90 and 90" };
  }
  if (birthPlace.lng < -180 || birthPlace.lng > 180) {
    return { error: "Longitude must be between -180 and 180" };
  }

  if (typeof timezone !== "string" || !timezone.trim()) {
    return { error: "timezone is required (IANA timezone, e.g. Asia/Kolkata)" };
  }
  const zone = timezone.trim();
  const instant = resolveLocalBirthTime({ date: birthDate, time: birthTime, zone });
  if (instant.status === "failed") throw new Error("Birth timezone resolution unavailable");
  if (instant.status !== "verified") {
    return { error: `Birth instant unavailable: ${instant.reason}` };
  }

  return { birthData: { birthDate, birthTime, birthPlace, timezone: zone } };
}

/**
 * Calculation contract stated on every response. 2: births are resolved from the request's IANA timezone, Placidus
 * matches Swiss Ephemeris and unverified Koch is refused. Clients refuse birth charts from a worker that does not
 * state it, so results from older deployments are never used or cached as current. Bump on any change to placements.
 */
export const ASTRO_CONTRACT = "2";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const response = await route(request, env);
    const headers = new Headers(response.headers);
    headers.set("X-Zeal-Astro-Contract", ASTRO_CONTRACT);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  },
};

async function route(request: Request, _env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    // Handle CORS preflight
    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: CORS_HEADERS,
      });
    }

    try {
      // Health check
      if (path === "/api/health" && method === "GET") {
        return handleHealth();
      }

      // Vedic chart
      if (path === "/api/chart/vedic" && method === "POST") {
        const body = await request.json() as Record<string, unknown>;
        const validation = validateBirthData(body);
        if ("error" in validation) {
          return errorResponse(validation.error, 400);
        }
        return handleVedicChart({
          ...validation.birthData,
          chartType: (body.chartType as string) || "rashi",
          divisionalNumber: body.divisionalNumber as number | undefined,
        });
      }

      // Western chart
      if (path === "/api/chart/western" && method === "POST") {
        const body = await request.json() as Record<string, unknown>;
        const validation = validateBirthData(body);
        if ("error" in validation) {
          return errorResponse(validation.error, 400);
        }
        return handleWesternChart({
          ...validation.birthData,
          houseSystem: (body.houseSystem as string) || "placidus",
        });
      }

      // Chinese chart
      if (path === "/api/chart/chinese" && method === "POST") {
        const body = await request.json() as Record<string, unknown>;
        if (!body.birthDate || !body.birthTime) {
          return errorResponse("birthDate and birthTime are required", 400);
        }
        return handleChineseChart({
          birthDate: body.birthDate as string,
          birthTime: body.birthTime as string,
        });
      }

      // Dasha
      if (path === "/api/dasha" && method === "POST") {
        const body = await request.json() as Record<string, unknown>;
        const validation = validateBirthData(body);
        if ("error" in validation) {
          return errorResponse(validation.error, 400);
        }
        return handleDasha(validation.birthData);
      }

      // Transit
      if (path === "/api/transit" && method === "POST") {
        const body = await request.json() as Record<string, unknown>;
        const validation = validateBirthData(body);
        if ("error" in validation) {
          return errorResponse(validation.error, 400);
        }
        if (!body.transitDate || typeof body.transitDate !== "string") {
          return errorResponse("transitDate is required (format: YYYY-MM-DD)", 400);
        }
        return handleTransit({
          ...validation.birthData,
          transitDate: body.transitDate,
        });
      }

      // 404 for unknown routes
      return errorResponse("Not found", 404);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Internal server error";
      return errorResponse(message, 500);
    }
}
