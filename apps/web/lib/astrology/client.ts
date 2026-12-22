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
  DashaPeriod,
  TransitData,
  ShadbalaResult,
  AshtakavargaResult,
  Panchanga,
  HouseSystem,
} from "@zeal/astrology";
import { resolveLocalBirthTime } from "@zeal/astrology";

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

/**
 * The calculation contract the astrology worker states on every response (X-Zeal-Astro-Contract). Version 2: births
 * are resolved from an explicit IANA timezone, Placidus matches Swiss Ephemeris and unverified Koch is refused.
 * A worker without it (older deployments ignore the timezone and use the old houses) is not used for birth charts,
 * so its results can never be shown or cached as current calculations.
 */
export const ASTRO_WORKER_CONTRACT = "2";

/** A birth whose timezone is missing or cannot fix one instant; no chart is requested for it. */
export class BirthTimezoneError extends Error {
  readonly code = "birth_timezone_invalid";
  constructor(readonly reason: string) {
    super(`Birth timezone is missing or invalid (${reason})`);
    this.name = "BirthTimezoneError";
  }
}

/** The birth's own IANA timezone, checked exactly as the worker checks it. Never defaulted. */
export function requireBirthTimezone(birthData: Pick<BirthData, "birthDate" | "birthTime" | "timezone">): string {
  const zone = typeof birthData.timezone === "string" ? birthData.timezone.trim() : "";
  if (!zone) throw new BirthTimezoneError("missing");
  const instant = resolveLocalBirthTime({ date: birthData.birthDate, time: birthData.birthTime, zone });
  if (instant.status !== "verified") throw new BirthTimezoneError(instant.reason);
  return zone;
}

function birthRequest(birthData: BirthData) {
  return {
    birthDate: birthData.birthDate,
    birthTime: birthData.birthTime,
    birthPlace: birthData.birthPlace,
    timezone: requireBirthTimezone(birthData),
  };
}

async function astroFetch<T>(path: string, body: Record<string, unknown>, contract = true): Promise<T> {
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
  if (contract && response.headers.get("x-zeal-astro-contract") !== ASTRO_WORKER_CONTRACT) {
    throw new AstroWorkerError("Astrology worker does not support the current calculation contract", 502, "astro_worker_outdated");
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
    ...birthRequest(birthData),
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
    ...birthRequest(birthData),
    houseSystem,
  });
}

/** Compute Chinese BaZi (Four Pillars) */
export async function getChineseChart(
  birthDate: string,
  birthTime: string
): Promise<{ fourPillars: FourPillars }> {
  // BaZi uses no timezone or houses; its calculation is unchanged across worker versions.
  return astroFetch("/api/chart/chinese", {
    birthDate,
    birthTime,
  }, false);
}

/** Compute Vimshottari Dasha: the worker returns computeVimshottariDasha's result unchanged. */
export async function getDasha(
  birthData: BirthData
): Promise<{ allMahardashas: DashaPeriod[]; currentDasha: VimshottariDasha }> {
  return astroFetch("/api/dasha", {
    ...birthRequest(birthData),
  });
}

/** Compute transits (both Vedic and Western) */
export async function getTransits(
  birthData: BirthData,
  transitDate: string
): Promise<{ vedic: TransitData; western: TransitData }> {
  return astroFetch("/api/transit", {
    ...birthRequest(birthData),
    transitDate,
  });
}
