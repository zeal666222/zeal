// ============================================================================
// Astrology Worker HTTP Client
// ============================================================================
// Client for calling the zeal-astro Cloudflare Worker API.
// ============================================================================

import type {
  BirthData,
  NatalChart,
  DivisionalChart,
  WesternNatalChart,
  FourPillars,
  VimshottariDasha,
  TransitData,
  ShadbalaResult,
  AshtakavargaResult,
  Panchanga,
  HouseSystem,
} from "@zeal/astrology";

import { requireLocalOrigin } from "../../../../packages/local-ai/mock";

export function astrologyWorkerOrigin() {
  const configured = process.env.ASTRO_WORKER_URL?.trim();
  return process.env.AI_PROVIDER_MODE === "mock"
    ? requireLocalOrigin(configured || "http://127.0.0.1:8787", 8787)
    : (configured || "http://localhost:8787").replace(/\/+$/, "");
}

interface ApiResponse<T> {
  success: boolean;
  data?: T;
}

/** A computation the astrology worker refused with a reason (for example Placidus at a polar latitude). */
export class AstroWorkerError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
    this.name = "AstroWorkerError";
  }
}

async function astroFetch<T>(path: string, body: Record<string, unknown>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${astrologyWorkerOrigin()}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
  } catch {
    throw new Error("Astrology worker is unavailable");
  }

  if (!response.ok) {
    const failure = await response.json().catch(() => null) as { code?: unknown } | null;
    throw new AstroWorkerError("Astrology worker could not complete the computation", response.status,
      typeof failure?.code === "string" ? failure.code : undefined);
  }
  const result = await response.json().catch(() => null) as ApiResponse<T> | null;
  if (result?.success !== true || result.data == null) {
    throw new Error("Astrology worker could not complete the computation");
  }

  return result.data;
}

/** Compute a Vedic chart (Rashi, Navamsa, or any divisional chart) */
export async function getVedicChart(
  birthData: BirthData,
  chartType: "rashi" | "navamsa" | "divisional" = "rashi",
  divisionalNumber?: number
): Promise<{
  chart: NatalChart | DivisionalChart;
  shadbala: ShadbalaResult;
  ashtakavarga: AshtakavargaResult;
  panchanga: Panchanga;
}> {
  return astroFetch("/api/chart/vedic", {
    birthDate: birthData.birthDate,
    birthTime: birthData.birthTime,
    birthPlace: birthData.birthPlace,
    chartType,
    divisionalNumber,
  });
}

/** Compute a Western natal chart */
export async function getWesternChart(
  birthData: BirthData,
  houseSystem: HouseSystem = "placidus"
): Promise<{ chart: WesternNatalChart }> {
  return astroFetch("/api/chart/western", {
    birthDate: birthData.birthDate,
    birthTime: birthData.birthTime,
    birthPlace: birthData.birthPlace,
    houseSystem,
  });
}

/** Compute Chinese BaZi (Four Pillars) */
export async function getChineseChart(
  birthDate: string,
  birthTime: string
): Promise<{ fourPillars: FourPillars }> {
  return astroFetch("/api/chart/chinese", {
    birthDate,
    birthTime,
  });
}

/** Compute Vimshottari Dasha */
export async function getDasha(
  birthData: BirthData
): Promise<VimshottariDasha & { allMahardashas: unknown[] }> {
  return astroFetch("/api/dasha", {
    birthDate: birthData.birthDate,
    birthTime: birthData.birthTime,
    birthPlace: birthData.birthPlace,
  });
}

/** Compute transits (both Vedic and Western) */
export async function getTransits(
  birthData: BirthData,
  transitDate: string
): Promise<{ vedic: TransitData; western: TransitData }> {
  return astroFetch("/api/transit", {
    birthDate: birthData.birthDate,
    birthTime: birthData.birthTime,
    birthPlace: birthData.birthPlace,
    transitDate,
  });
}
