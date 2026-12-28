// Seeker profile — the intake form's answers, stored in D1 against the
// authenticated user id.
//
// This table is why a consultant can no longer read one seeker's birth details
// to another: turns used to carry an `astro` object in the request body, and
// whatever the client sent was injected into the system prompt verbatim. Now
// the only identity a turn can speak for is `jwt.sub`, and the profile is read
// from the database under that id.
import type { Env } from "./env";

export interface SeekerProfileRow {
  user_id: string;
  name: string | null;
  dob: string | null;
  tob: string | null;
  pob: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string | null;
  gender: string | null;
  concern: string | null;
  chart_summary: string | null;
  chart_key: string | null;
  updated_at: string;
  revision: number;
  mirror_reconciled: 0 | 1;
  consultant_consent: 0 | 1 | null;
}

export interface SeekerPatch {
  name?: string | null;
  dob?: string | null;
  tob?: string | null;
  pob?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  timezone?: string | null;
  gender?: string | null;
  concern?: string | null;
  consultant_consent?: 0 | 1 | null;
}

export const CALCULATED_CHART = {
  status: "verified",
  inputCompleteness: "complete",
  method: "vedic-lahiri-whole-sign-vimshottari",
  version: "2",
} as const;

/**
 * Match cached facts to both their private inputs and the calculator version.
 */
export function chartSignatureOf(p: {
  dob?: string | null; tob?: string | null; pob?: string | null;
  latitude?: number | null; longitude?: number | null; timezone?: string | null;
}): string {
  return JSON.stringify([
    CALCULATED_CHART,
    p.dob ?? "", p.tob ?? "", p.pob ?? "",
    p.latitude ?? "", p.longitude ?? "", p.timezone ?? "",
  ]);
}

export async function readSeekerProfile(env: Env, userId: string): Promise<SeekerProfileRow | null> {
  return await env.DB.prepare(
    `SELECT user_id, name, dob, tob, pob, latitude, longitude, timezone, gender, concern,
            chart_summary, chart_key, updated_at, revision, consultant_consent, mirror_reconciled
     FROM seeker_profile WHERE user_id = ?`
  ).bind(userId).first<SeekerProfileRow>();
}

const PROFILE_FIELDS = ["name", "dob", "tob", "pob", "latitude", "longitude", "timezone", "gender", "concern", "consultant_consent"] as const;

export const profileRevision = (profile: SeekerProfileRow | null | undefined) => profile?.revision ?? (profile ? 0 : -1);
/** Only the revision counter (as profileRevision), without reading any profile value: for a room refused chart consent. */
export async function readProfileRevision(env: Env, userId: string): Promise<number> {
  const row = await env.DB.prepare("SELECT revision FROM seeker_profile WHERE user_id = ?").bind(userId).first<{ revision: number | null }>();
  return row ? row.revision ?? 0 : -1;
}
/** The seeker's consent for consultants to use their saved birth details, written alone (28 Dec 2026): no other profile
 *  value is read or returned, so a room the seeker has just refused can record the withdrawal for every room. The
 *  revision is unchanged: the birth details, and so the chart, are not. True when the seeker has a profile, so the
 *  choice now holds for every room (also when it already held). */
export async function writeConsultantConsent(env: Env, userId: string, value: 0 | 1): Promise<boolean> {
  const row = await env.DB.prepare(
    "UPDATE seeker_profile SET consultant_consent = ?1, updated_at = datetime('now') WHERE user_id = ?2 RETURNING 1 AS changed",
  ).bind(value, userId).first<{ changed: number }>();
  return Boolean(row);
}
/** The consent value alone: whether a profile-wide withdrawal recorded in a room has since been granted again. */
export async function readConsultantConsent(env: Env, userId: string): Promise<0 | 1 | null> {
  const row = await env.DB.prepare("SELECT consultant_consent FROM seeker_profile WHERE user_id = ?").bind(userId)
    .first<{ consultant_consent: number | null }>();
  return row?.consultant_consent === 1 ? 1 : row?.consultant_consent === 0 ? 0 : null;
}
export const birthProfileMatches = (first: SeekerProfileRow | null, second: SeekerProfileRow) =>
  first !== null && profileRevision(first) === profileRevision(second) && chartSignatureOf(first) === chartSignatureOf(second);

/** An omitted field preserves its value. Null explicitly clears it. The profile
 * revision, cache invalidation and pending mirror commit in the same write. */
export async function saveSeekerProfile(
  env: Env,
  userId: string,
  patch: SeekerPatch,
  expected?: SeekerProfileRow | null,
  reconciledOnInsert = true,
): Promise<SeekerProfileRow | null> {
  const current = expected === undefined ? await readSeekerProfile(env, userId) : expected;
  const fields = PROFILE_FIELDS.map(key => patch[key] === undefined ? current?.[key] ?? null : patch[key] ?? null);
  const revision = profileRevision(current);
  const columns = PROFILE_FIELDS.join(", ");
  const updated = PROFILE_FIELDS.map(key => key + " = excluded." + key).join(", ");
  return env.DB.prepare(
    `INSERT INTO seeker_profile (user_id, ${columns}, revision, mirror_reconciled)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 1, ?13
     WHERE ?12 = -1 OR EXISTS (SELECT 1 FROM seeker_profile WHERE user_id = ?1 AND revision = ?12)
     ON CONFLICT(user_id) DO UPDATE SET ${updated},
       revision = seeker_profile.revision + 1, mirror_retry_at = 0,
       chart_summary = NULL, chart_key = NULL, updated_at = datetime('now')
     WHERE seeker_profile.revision = ?12
     RETURNING user_id, ${columns}, revision, chart_summary, chart_key, updated_at, mirror_reconciled`,
  ).bind(userId, ...fields, revision, Number(reconciledOnInsert)).first<SeekerProfileRow>();
}

/** Stamp provenance only if the private inputs still match the computed chart. */
export async function saveCalculatedChart(env: Env, row: SeekerProfileRow, summary: string): Promise<boolean> {
  const result = await env.DB.prepare(
    `UPDATE seeker_profile SET chart_summary = ?, chart_key = ?, updated_at = datetime('now')
     WHERE user_id = ? AND dob IS ? AND tob IS ? AND pob IS ?
       AND latitude IS ? AND longitude IS ? AND timezone IS ? AND revision = ?`
  ).bind(summary, chartSignatureOf(row), row.user_id, row.dob, row.tob, row.pob,
    row.latitude, row.longitude, row.timezone, profileRevision(row)).run();
  return result.meta?.changes === 1;
}

export function chartProvenanceOf(row: SeekerProfileRow | null) {
  return row?.chart_summary && row.chart_key === chartSignatureOf(row) ? CALCULATED_CHART : null;
}

export interface ProfileState {
  profile: SeekerProfileRow | null;
  /** True when birth data exists but no chart is stored, or the chart predates the current birth data. */
  chartStale: boolean;
  /** Enough intake for a grounded reading: date and place of birth. */
  hasBirthData: boolean;
  /** Fields the intake form still needs, in display order. */
  missing: Array<"name" | "dob" | "pob">;
}

export function describeProfile(profile: SeekerProfileRow | null): ProfileState {
  const hasBirthData = Boolean(profile?.dob && profile?.pob);
  return {
    profile,
    chartStale: hasBirthData && !chartProvenanceOf(profile),
    hasBirthData,
    missing: [
      ...(profile?.name ? [] : ["name" as const]),
      ...(profile?.dob ? [] : ["dob" as const]),
      ...(profile?.pob ? [] : ["pob" as const]),
    ],
  };
}
