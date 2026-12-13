import type { Env } from "./env";
import { publishToRoom } from "./realtime";
import { canonicalLegacyBirthDate, canonicalLegacyBirthTime } from "./support/legacy-birth";
import { profileRevision, readSeekerProfile, saveSeekerProfile, type SeekerProfileRow } from "./seeker-profile";

export async function announceProfileRevision(env: Env, profile: SeekerProfileRow) {
  if (!env.CHAT_ROOM) return;
  const { results } = await env.DB.prepare(
    "SELECT id FROM conversation WHERE user_id = ? AND ai_consultant_id IS NOT NULL",
  ).bind(profile.user_id).all<{ id: string }>();
  const event = { type: "profile-invalidated", revision: profileRevision(profile) };
  await Promise.all(results.map(({ id }) => publishToRoom(env, id, event)));
}

export async function mirrorProfile(env: Env, userId: string) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.SUPABASE_URL) return;
  const row = await readSeekerProfile(env, userId);
  if (!row) return;
  const revision = profileRevision(row);
  // Claim one revision without holding up canonical writes. Failed claims
  // become eligible again in a minute, even if this isolate disappears.
  const claim = await env.DB.prepare(
    `UPDATE seeker_profile SET mirror_retry_at = ? WHERE user_id = ? AND revision = ?
       AND mirrored_revision < revision AND mirror_retry_at <= ?`,
  ).bind(Date.now() + 60_000, userId, revision, Date.now()).run();
  if (!claim.meta.changes) return;
  const { name, dob, tob, pob, latitude, longitude, timezone, gender, concern } = row;
  try {
    const response = await fetch(new URL("/rest/v1/rpc/mirror_chat_birth_profile", env.SUPABASE_URL), {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(5_000),
      headers: { "Content-Type": "application/json", apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
      body: JSON.stringify({ p_user_id: userId, p_revision: revision,
        p_fields: { name, dob: dob === null ? null : canonicalLegacyBirthDate(dob),
          tob: tob === null ? null : canonicalLegacyBirthTime(tob), pob, latitude, longitude, timezone, gender, concern } }),
    });
    if (!response.ok || (await response.json()) !== true) throw new Error("Mirror rejected");
    await env.DB.prepare(
      "UPDATE seeker_profile SET mirrored_revision = MAX(mirrored_revision, ?) WHERE user_id = ? AND revision = ?",
    ).bind(revision, userId, revision).run();
  } catch {
    console.warn("[birth-profile] Mirror pending retry");
  }
}

export async function retryPendingProfiles(env: Env) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) return;
  const { results } = await env.DB.prepare(
    `SELECT user_id FROM seeker_profile WHERE mirrored_revision < revision AND mirror_retry_at <= ?
       ORDER BY mirror_retry_at, user_id LIMIT 25`,
  ).bind(Date.now()).all<{ user_id: string }>();
  await Promise.allSettled(results.map(({ user_id }) => mirrorProfile(env, user_id)));
}

export function afterProfileWrite(env: Env, profile: SeekerProfileRow, waitUntil?: (job: Promise<unknown>) => void) {
  const job = Promise.allSettled([announceProfileRevision(env, profile), mirrorProfile(env, profile.user_id)]);
  waitUntil?.(job);
  return job;
}

/** Import legacy profile values once. D1 always wins, including after a clear. */
export async function loadCanonicalProfile(env: Env, userId: string, waitUntil?: (job: Promise<unknown>) => void) {
  const existing = await readSeekerProfile(env, userId);
  if (existing) return existing;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    if (env.ENVIRONMENT === "production") throw new Error("Legacy profile import is unconfigured");
    return null;
  }

  const url = new URL("/rest/v1/BirthProfile", env.SUPABASE_URL);
  url.searchParams.set("userId", "eq." + userId);
  url.searchParams.set("select", "d1Revision,fullName,dateOfBirth,timeOfBirth,placeOfBirth,latitude,longitude,timezone,gender,primaryConcern");
  const response = await fetch(url, {
    redirect: "manual", signal: AbortSignal.timeout(4_000),
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
  });
  if (!response.ok) throw new Error("Legacy birth profile unavailable");
  const [legacy] = await response.json() as {
    d1Revision: number | null; fullName: string; dateOfBirth: string | null; timeOfBirth: string | null;
    placeOfBirth: string; latitude: number | null; longitude: number | null; timezone: string | null;
    gender: string | null; primaryConcern: string;
  }[];
  if (!legacy) return readSeekerProfile(env, userId);
  if (legacy.d1Revision !== null) {
    const winner = await readSeekerProfile(env, userId);
    if (winner) return winner;
    throw new Error("Canonical birth profile unavailable");
  }
  if (![legacy.fullName, legacy.dateOfBirth, legacy.timeOfBirth, legacy.placeOfBirth, legacy.latitude,
    legacy.longitude, legacy.timezone, legacy.gender, legacy.primaryConcern].some(value => value != null && value !== "")) {
    return readSeekerProfile(env, userId);
  }
  const inserted = await saveSeekerProfile(env, userId, {
    name: legacy.fullName || null, dob: legacy.dateOfBirth, tob: legacy.timeOfBirth, pob: legacy.placeOfBirth || null,
    latitude: legacy.latitude, longitude: legacy.longitude, timezone: legacy.timezone,
    gender: legacy.gender, concern: legacy.primaryConcern || null,
  }, null);
  if (!inserted) return readSeekerProfile(env, userId);
  afterProfileWrite(env, inserted, waitUntil);
  return inserted;
}
