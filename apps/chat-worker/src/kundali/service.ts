// ============================================================================
// Kundali Service — compute the chart in-worker, on the shared ephemeris.
// ============================================================================
// Until now the chart summary was computed by the web app and handed to the
// worker as a blob of text. That meant two copies of the engine could silently
// diverge, and the worker could not chart a birth it received mid-conversation
// (the intake form's job, but also the birth-data detector's when a seeker
// types their DOB into chat).
//
// Now the worker owns the computation end-to-end: it resolves the birth place
// via the shared gazetteer, picks a timezone (stored tz > gazetteer tz >
// longitude heuristic), runs computeKundaliBrief, and persists the formatted
// summary back into seeker_profile. The per-isolve memo keeps repeat turns
// cheap — one chart per user per 10 minutes.
// ============================================================================

import {
  computeKundaliBrief,
  formatKundaliBrief,
  lookupGazetteerPlace,
  normalizeBirthTime,
} from "@zeal/astrology";
import { resolveLocalBirthTime } from "../domain/astrology";
import type { BirthData } from "@zeal/astrology";
import type { Env } from "../env";
import {
  chartSignatureOf,
  readSeekerProfile,
  saveCalculatedChart,
  saveSeekerProfile,
  type SeekerProfileRow,
} from "../seeker-profile";

interface ResolvedBirth {
  birthData: BirthData;
  resolvedUtc: Date;
  place: string;
  name?: string;
}

const memo = new Map<string, { summary: string; at: number }>();
const MEMO_TTL_MS = 15 * 60 * 1000; // Extended from 10min to 15min for better cache hit rate
const MEMO_MAX = 300; // Increased from 200 to handle more concurrent users

function memoKey(userId: string, signature: string): string {
  return `${userId}|${signature}`;
}

function memoGet(key: string): { summary: string } | null {
  const hit = memo.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > MEMO_TTL_MS) {
    memo.delete(key);
    return null;
  }
  return { summary: hit.summary };
}

function memoSet(key: string, summary: string): void {
  if (memo.size >= MEMO_MAX) {
    // Drop the oldest entry (Map iteration order is insertion order).
    const oldest = memo.keys().next().value;
    if (oldest) memo.delete(oldest);
  }
  memo.set(key, { summary, at: Date.now() });
}

/** Resolve the private stored input only when civil time and coordinates are known. */
export function resolvePrivateBirth(row: SeekerProfileRow): ResolvedBirth | null {
  if (!row.dob || !row.tob || !row.pob) return null;
  const gazetteer = lookupGazetteerPlace(row.pob);
  const latitude = row.latitude ?? gazetteer?.lat;
  const longitude = row.longitude ?? gazetteer?.lng;
  const zone = row.timezone ?? gazetteer?.timezone;
  if (latitude === undefined || longitude === undefined || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) >= 66 || Math.abs(longitude) > 180) return null;
  let time: string;
  try {
    const clock = row.tob.trim();
    time = /^\d{2}:\d{2}:\d{2}$/u.test(clock) ? clock : normalizeBirthTime(clock);
  } catch {
    return null;
  }
  const instant = resolveLocalBirthTime({ date: row.dob, time, zone });
  if (instant.status !== "verified" || instant.value.utc < "1900-" || instant.value.utc >= "2101-") return null;
  return {
    birthData: { birthDate: row.dob, birthTime: time, birthPlace: { lat: latitude, lng: longitude }, timezone: instant.value.zone },
    resolvedUtc: new Date(instant.value.utc), place: gazetteer?.canonicalName ?? row.pob,
    name: row.name ?? undefined,
  };
}

/**
 * Ensure the seeker has a chart summary. If the stored chart matches the
 * current birth signature, return it; otherwise compute locally, persist, and return the fresh summary. Returns null if the
 * profile lacks enough to chart.
 */
export async function ensureChart(
  env: Env,
  userId: string,
  row: SeekerProfileRow | null,
): Promise<{ summary: string; stale: boolean } | null> {
  const currentRow = row ?? (await readSeekerProfile(env, userId));
  if (!currentRow) return null;
  const resolved = resolvePrivateBirth(currentRow);
  if (!resolved) return null;

  const signature = chartSignatureOf(currentRow);
  const key = memoKey(userId, signature);

  // Memo hit: cheap path.
  const cached = memoGet(key);
  if (
    cached &&
    currentRow.chart_summary === cached.summary &&
    currentRow.chart_key === signature
  ) {
    return { summary: cached.summary, stale: false };
  }

  // Compute.
  let summary: string;
  try {
    const brief = computeKundaliBrief(resolved.birthData, {
      name: resolved.name,
      place: resolved.place,
      resolvedUtc: resolved.resolvedUtc,
    });

    summary = formatKundaliBrief(brief);
  } catch {
    console.warn("[kundali] Chart computation failed");
    return null;
  }

  // Persist.
  const updated = await saveCalculatedChart(env, currentRow, summary);
  if (updated) {
    memoSet(key, summary);
    return { summary, stale: false };
  }
  // Persist failed (shouldn't happen, but don't lose the chart).
  memoSet(key, summary);
  return { summary, stale: true };
}

/**
 * Recompute the chart from fresh birth data (e.g. after the intake form or a
 * mid-conversation disclosure). Always recomputes, never reads memo.
 */
export async function recomputeChart(
  env: Env,
  userId: string,
  patch: {
    name?: string;
    dob?: string;
    tob?: string;
    pob?: string;
    latitude?: number;
    longitude?: number;
    timezone?: string;
  },
): Promise<string | null> {
  // Merge patch into a synthetic row for birthDataFrom.
  const current = await readSeekerProfile(env, userId);
  const synthetic: SeekerProfileRow = {
    user_id: userId,
    name: patch.name ?? current?.name ?? null,
    dob: patch.dob ?? current?.dob ?? null,
    tob: patch.tob ?? current?.tob ?? null,
    pob: patch.pob ?? current?.pob ?? null,
    latitude: patch?.latitude ?? current?.latitude ?? null,
    longitude: patch?.longitude ?? current?.longitude ?? null,
    timezone: patch?.timezone ?? current?.timezone ?? null,
    gender: current?.gender ?? null,
    concern: current?.concern ?? null,
    chart_summary: null,
    chart_key: null,
    updated_at: new Date().toISOString(),
  };
  const resolved = resolvePrivateBirth(synthetic);
  if (!resolved) return null;

  let summary: string;
  try {
    const brief = computeKundaliBrief(resolved.birthData, {
      name: resolved.name,
      place: resolved.place,
      resolvedUtc: resolved.resolvedUtc,
    });

    summary = formatKundaliBrief(brief);
  } catch {
    console.warn("[kundali] Chart computation failed");
    return null;
  }

  // Persist the patch + chart together.
  const updated = await saveSeekerProfile(env, userId, {
    name: patch.name,
    dob: patch.dob,
    tob: patch.tob,
    pob: patch.pob,
    latitude: patch?.latitude,
    longitude: patch?.longitude,
    timezone: patch?.timezone,
  });
  if (!updated || chartSignatureOf(updated) !== chartSignatureOf(synthetic)
    || !(await saveCalculatedChart(env, updated, summary))) return null;

  // Memoize.
  const signature = chartSignatureOf(synthetic);
  memoSet(memoKey(userId, signature), summary);

  return summary;
}
