// ============================================================================
// Kundali Orchestrator — unified birth-data → chart → SSE → prompt flow
// ============================================================================
// Industry-grade state machine for the mid-chat birth data disclosure flow.
//
// Responsibilities (single entry point, clear outputs):
//   1. Detect birth data in user message (delegated to caller)
//   2. Persist birth data to seeker_profile
//   3. Compute kundali chart (server-side, authoritative)
//   4. Produce SSE event payload for client SVG rendering
//   5. Signal that AI prompt must be rebuilt with denial instruction
//
// This module owns the ENTIRE flow so ai-chat-handler.ts stays thin.
// ============================================================================

import type { Env } from "../env";
import { afterProfileWrite } from "../profile-sync";
import { resolveLocalBirthTime } from "../domain/astrology";
import type { DetectedBirthData } from "../support/birth-data-detector";
import {
  describeProfile,
  birthProfileMatches,
  CALCULATED_CHART,
  readSeekerProfile,
  saveSeekerProfile,
  type SeekerProfileRow,
} from "../seeker-profile";
import { ensureChart, resolvePrivateBirth } from "./service";
import {
  computeRashiChart,
  computeDivisionalChart,
  computeVimshottariDasha,
  computeNavamsaChart,
  getNakshatra,
} from "@zeal/astrology";

/** SSE event payload sent to client for SVG chart rendering */
export interface KundaliChartEvent {
  type: "kundali_chart";
  provenance: typeof CALCULATED_CHART;
  birth: {
    name?: string | null;
    dob: string;
    tob: string;
    pob: string;
    latitude: number | null;
    longitude: number | null;
    timezone?: string | null;
  };
  // Extended data for industry-grade rendering
  chart?: {
    ascendantSign: string;
    houses: Array<{ house: number; sign: string }>;
    planets: Array<{
      planet: string;
      sign: string;
      signIndex: number;
      house: number;
      degree: number;
      isRetrograde: boolean;
    }>;
    nakshatra: string;
    dasha: {
      mahadasha: string;
      antardasha: string;
      remaining: number;
    };
  };
  divisionalCharts?: Array<{
    division: number;
    chartName: string;
    ascendantSign: string;
    houses: Array<{ house: number; sign: string }>;
    planets: Array<{
      planet: string;
      sign: string;
      signIndex: number;
      house: number;
      degree: number;
      isRetrograde: boolean;
    }>;
  }>;
  dashaTimeline?: {
    mahadashas: Array<{
      planet: string;
      startDate: string;
      endDate: string;
      years: number;
      antardashas?: Array<{
        planet: string;
        startDate: string;
        endDate: string;
        years: number;
      }>;
    }>;
    currentMahadasha: string;
    currentAntardasha: string;
    yearsRemaining: number;
  };
  planetaryPositions?: {
    planets: Array<{
      planet: string;
      sign: string;
      signIndex: number;
      house: number;
      degree: number;
      minute: number;
      second: number;
      absoluteDegree: number;
      nakshatra: string;
      nakshatraPada: number;
      nakshatraLord: string;
      isRetrograde: boolean;
      isCombust?: boolean;
      isExalted?: boolean;
      isDebilitated?: boolean;
      isOwnSign?: boolean;
    }>;
    ascendant: {
      sign: string;
      signIndex: number;
      degree: number;
      nakshatra: string;
      nakshatraPada: number;
    };
    ayanamsa: number;
  };
}

/** Profile update event for client-side state sync */
export interface ProfileUpdateEvent {
  profileUpdated: {
    chartStale: boolean;
    hasBirthData: boolean;
    missing: string[];
    name?: string | null;
    dob?: string | null;
    tob?: string | null;
    pob?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    timezone?: string | null;
  };
}

export function buildProfileUpdate(profile: SeekerProfileRow): ProfileUpdateEvent {
  const { chartStale, hasBirthData, missing } = describeProfile(profile);
  return { profileUpdated: {
    chartStale, hasBirthData, missing, name: profile.name, dob: profile.dob, tob: profile.tob, pob: profile.pob,
    latitude: profile.latitude, longitude: profile.longitude, timezone: profile.timezone,
  } };
}

/** Persist birth details and return private room events. No model prompt is built. */
export async function orchestrateBirthDisclosure(
  env: Env,
  userId: string,
  detected: DetectedBirthData,
  waitUntil?: (job: Promise<unknown>) => void,
): Promise<Array<KundaliChartEvent | ProfileUpdateEvent>> {
  const instant = resolveLocalBirthTime({ date: detected.birthDate, time: detected.birthTime, zone: detected.timezone, precision: detected.timePrecision });
  if (instant.status !== "verified" || instant.value.utc < "1900-" || instant.value.utc >= "2101-"
    || !Number.isFinite(detected.birthPlace.lat) || !Number.isFinite(detected.birthPlace.lng)
    || Math.abs(detected.birthPlace.lat) >= 66 || Math.abs(detected.birthPlace.lng) > 180) return [];
  // Step 1: Persist birth data to seeker profile
  const stored = await saveSeekerProfile(env, userId, {
    dob: detected.birthDate,
    tob: detected.birthTime,
    pob: detected.placeName,
    latitude: detected.birthPlace.lat,
    longitude: detected.birthPlace.lng,
    timezone: detected.timezone,
  });

  if (!stored) {
    // Profile save failed — return empty result, AI continues normally
    return [];
  }
  const synchronization = afterProfileWrite(env, stored, waitUntil);
  if (!waitUntil) await synchronization;

  // Step 2: Compute the chart (server-side, authoritative)
  await ensureChart(env, userId, stored);

  // Step 3: Read fresh profile for event payloads
  const refreshed = await readSeekerProfile(env, userId);
  if (!birthProfileMatches(refreshed, stored) || !refreshed?.dob || !refreshed?.tob || !refreshed?.pob) {
    // Chart computation requires all three — abort gracefully
    return [];
  }

  // Step 4: Build SSE events
  const events: Array<KundaliChartEvent | ProfileUpdateEvent> = [];

  // Profile update event (client state sync)
  events.push(buildProfileUpdate(refreshed));

  // Compute extended chart data
  const extendedData = await computeExtendedChartData(refreshed);
  if (!birthProfileMatches(await readSeekerProfile(env, userId), refreshed)) return [];
  if (!extendedData.chart) return events;

  // Kundali chart event (triggers SVG rendering)
  events.push({
    type: "kundali_chart",
    provenance: CALCULATED_CHART,
    birth: {
      name: refreshed.name,
      dob: refreshed.dob,
      tob: refreshed.tob,
      pob: refreshed.pob,
      latitude: refreshed.latitude,
      longitude: refreshed.longitude,
      timezone: refreshed.timezone,
    },
    ...extendedData,
  });

  return events;
}

/**
 * Build the opener kundali chart event (first message after intake form).
 * Simpler than mid-chat flow — no detection needed, just emit if birth data exists.
 */
export async function buildOpenerChartEvent(
  env: Env,
  userId: string,
): Promise<KundaliChartEvent | null> {
  const seekerRow = await readSeekerProfile(env, userId);
  if (!seekerRow?.dob || !seekerRow?.tob || !seekerRow?.pob) {
    return null;
  }

  const birth = {
    name: seekerRow.name,
    dob: seekerRow.dob,
    tob: seekerRow.tob,
    pob: seekerRow.pob,
    latitude: seekerRow.latitude,
    longitude: seekerRow.longitude,
    timezone: seekerRow.timezone,
  };

  // Compute extended chart data
  const extendedData = await computeExtendedChartData(seekerRow);
  if (!extendedData.chart || !birthProfileMatches(await readSeekerProfile(env, userId), seekerRow)) return null;

  return {
    type: "kundali_chart",
    provenance: CALCULATED_CHART,
    birth,
    ...extendedData,
  };
}

/**
 * Compute all extended chart data (divisional charts, dashas, planetary positions)
 */
async function computeExtendedChartData(seekerRow: SeekerProfileRow): Promise<Partial<KundaliChartEvent>> {
  const resolved = resolvePrivateBirth(seekerRow);
  if (!resolved) return {};
  const { birthData, resolvedUtc } = resolved;
  try {
    const rashiChart = computeRashiChart(birthData, resolvedUtc);
    const dasha = computeVimshottariDasha(birthData, resolvedUtc).allMahardashas;
    const today = new Date().toISOString().slice(0, 10);
    const currentMD = dasha.find((period) => period.startDate <= today && today < period.endDate);
    const currentAD = currentMD?.subPeriods?.find((period) => period.startDate <= today && today < period.endDate);
    if (!currentMD || !currentAD || rashiChart.ayanamsa === undefined) return {};

    // Build basic chart data
    const chart = {
      ascendantSign: rashiChart.ascendant.sign,
      houses: rashiChart.houses.map((h) => ({ house: h.house, sign: h.sign })),
      planets: rashiChart.planets.map((p) => ({
        planet: p.planet,
        sign: p.sign,
        signIndex: p.signIndex,
        house: p.house,
        degree: p.degree,
        isRetrograde: p.isRetrograde,
      })),
      nakshatra: rashiChart.planets.find((p) => p.planet === "Moon")?.nakshatra ?? "Unknown",
      dasha: {
        mahadasha: currentMD.planet, antardasha: currentAD.planet,
        remaining: (Date.parse(currentMD.endDate) - Date.now()) / (365.25 * 86_400_000),
      },
    };

    // Compute divisional charts (D1-D12)
    const divisionalCharts = [];
    for (let div = 1; div <= 12; div++) {
      // The repository's D4 implementation and convention fixture disagree.
      // Leave it unavailable here until an independent method is reviewed.
      if (div === 4) continue;
      try {
        const divChart = div === 9 
          ? computeNavamsaChart(birthData, resolvedUtc)
          : computeDivisionalChart(birthData, div, resolvedUtc);
        
        divisionalCharts.push({
          division: div,
          chartName: divChart.chartName,
          ascendantSign: divChart.ascendant.sign,
          houses: divChart.houses.map((h) => ({ house: h.house, sign: h.sign })),
          planets: divChart.planets.map((p) => ({
            planet: p.planet,
            sign: p.sign,
            signIndex: p.signIndex,
            house: p.house,
            degree: p.degree,
            isRetrograde: p.isRetrograde,
          })),
        });
      } catch (err) {
        console.warn("[orchestrator] Divisional chart computation failed");
      }
    }

    // Compute dasha timeline
    const dashaTimeline = {
      mahadashas: dasha.map((md: any) => ({
        planet: md.planet,
        startDate: md.startDate,
        endDate: md.endDate,
        years: md.durationYears ?? md.years,
        antardashas: (md.subPeriods ?? []).map((ad: any) => ({
          planet: ad.planet,
          startDate: ad.startDate,
          endDate: ad.endDate,
          years: ad.durationYears ?? ad.years,
        })),
      })),
      currentMahadasha: chart.dasha.mahadasha,
      currentAntardasha: chart.dasha.antardasha,
      yearsRemaining: chart.dasha.remaining,
    };

    // Compute detailed planetary positions
    const planetaryPositions = {
      planets: rashiChart.planets.map((p) => ({
        planet: p.planet,
        sign: p.sign,
        signIndex: p.signIndex,
        house: p.house,
        degree: p.degree,
        minute: p.minute,
        second: p.second,
        absoluteDegree: p.absoluteDegree,
        nakshatra: p.nakshatra ?? "Unknown",
        nakshatraPada: p.nakshatraPada ?? 1,
        nakshatraLord: p.nakshatraLord ?? "Unknown",
        isRetrograde: p.isRetrograde,
      })),
      ascendant: {
        sign: rashiChart.ascendant.sign,
        signIndex: rashiChart.ascendant.signIndex,
        degree: rashiChart.ascendant.degree,
        nakshatra: getNakshatra(rashiChart.ascendant.degree).name,
        nakshatraPada: getNakshatra(rashiChart.ascendant.degree).pada,
      },
      ayanamsa: rashiChart.ayanamsa,
    };

    return {
      chart,
      divisionalCharts,
      dashaTimeline,
      planetaryPositions,
    };
  } catch (err) {
    console.warn("[orchestrator] Extended chart computation failed");
    return {};
  }
}
