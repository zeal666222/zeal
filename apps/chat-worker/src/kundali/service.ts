// Resolve and calculate privately from a versioned canonical profile.
import {
  computeKundaliBrief,
  formatKundaliBrief,
  lookupGazetteerPlace,
  normalizeBirthTime,
} from "@zeal/astrology";
import { resolveLocalBirthTime } from "../domain/astrology";
import type { BirthData } from "@zeal/astrology";
import { afterProfileWrite } from "../profile-sync";
import { canonicalLegacyBirthDate } from "../support/legacy-birth";
import type { Env } from "../env";
import {
  birthProfileMatches,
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

/** Resolve the private stored input only when civil time and coordinates are known. */
export function resolvePrivateBirth(row: SeekerProfileRow): ResolvedBirth | null {
  if (row.consultant_consent === 0 || !row.dob || !row.tob || !row.pob) return null;
  const gazetteer = lookupGazetteerPlace(row.pob);
  const hasCoordinates = row.latitude != null && row.longitude != null;
  const latitude = hasCoordinates ? row.latitude! : gazetteer?.lat;
  const longitude = hasCoordinates ? row.longitude! : gazetteer?.lng;
  // A matched city can fill a missing zone only if coordinates agree with that city.
  const matchesGazetteer = !hasCoordinates || Boolean(gazetteer
    && Math.abs(row.latitude! - gazetteer.lat) < 0.25 && Math.abs(row.longitude! - gazetteer.lng) < 0.25);
  const zone = row.timezone ?? (matchesGazetteer ? gazetteer?.timezone : undefined);
  const date = canonicalLegacyBirthDate(row.dob);
  if (!date || !zone) return null;
  if (latitude === undefined || longitude === undefined || !Number.isFinite(latitude) || !Number.isFinite(longitude)
    || Math.abs(latitude) >= 66 || Math.abs(longitude) > 180) return null;
  let time: string;
  try {
    const clock = row.tob.trim();
    time = /^\d{2}:\d{2}:\d{2}$/u.test(clock) ? clock : normalizeBirthTime(clock);
  } catch {
    return null;
  }
  const instant = resolveLocalBirthTime({ date, time, zone });
  if (instant.status !== "verified" || instant.value.utc < "1900-" || instant.value.utc >= "2101-") return null;
  return {
    birthData: { birthDate: date, birthTime: time, birthPlace: { lat: latitude, lng: longitude }, timezone: instant.value.zone },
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
  const currentRow = await readSeekerProfile(env, userId);
  if (!currentRow || (row && !birthProfileMatches(currentRow, row))) return null;
  const resolved = resolvePrivateBirth(currentRow);
  if (!resolved) return null;
  if (currentRow.chart_summary && currentRow.chart_key === chartSignatureOf(currentRow)) {
    return { summary: currentRow.chart_summary, stale: false };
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

  return await saveCalculatedChart(env, currentRow, summary) ? { summary, stale: false } : null;
}

/**
 * Recompute the chart from fresh birth data (e.g. after the intake form or a
 * mid-conversation disclosure). Always recomputes against the proposed inputs.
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
  // Resolve and compute before committing the conditional edit.
  const current = await readSeekerProfile(env, userId);
  if (patch.pob && patch.pob !== current?.pob) {
    const place = lookupGazetteerPlace(patch.pob);
    if (!place && (patch.latitude == null || patch.longitude == null || !patch.timezone)) return null;
    if (place && patch.latitude == null && patch.longitude == null) {
      patch = { ...patch, latitude: place.lat, longitude: place.lng, timezone: place.timezone };
    } else if (patch.latitude == null || patch.longitude == null || !patch.timezone) return null;
  }
  const synthetic: SeekerProfileRow = {
    user_id: userId,
    revision: current?.revision ?? -1,
    mirror_reconciled: current?.mirror_reconciled ?? 0,
    consultant_consent: current?.consultant_consent ?? null,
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

  const updated = await saveSeekerProfile(env, userId, patch, current);
  if (!updated) return null;
  await afterProfileWrite(env, updated);
  return chartSignatureOf(updated) === chartSignatureOf(synthetic)
    && await saveCalculatedChart(env, updated, summary) ? summary : null;
}
