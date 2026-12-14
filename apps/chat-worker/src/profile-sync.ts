import type { Env } from "./env";
import { publishToRoom } from "./realtime";
import { canonicalLegacyBirthDate, canonicalLegacyBirthTime } from "./support/legacy-birth";
import { profileRevision, readSeekerProfile, saveSeekerProfile, type SeekerPatch, type SeekerProfileRow } from "./seeker-profile";

export async function announceProfileRevision(env: Env, profile: SeekerProfileRow) {
  if (!env.CHAT_ROOM) return;
  const { results } = await env.DB.prepare(
    "SELECT id FROM conversation WHERE user_id = ? AND ai_consultant_id IS NOT NULL",
  ).bind(profile.user_id).all<{ id: string }>();
  const event = { type: "profile-invalidated", revision: profileRevision(profile) };
  await Promise.all(results.map(({ id }) => publishToRoom(env, id, event)));
}

async function sendProfile(env: Env, row: SeekerProfileRow) {
  const { user_id, revision, name, dob, tob, pob, latitude, longitude, timezone, gender, concern } = row;
  const response = await fetch(new URL("/rest/v1/rpc/mirror_chat_birth_profile", env.SUPABASE_URL), {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(5_000),
    headers: { "Content-Type": "application/json", apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` },
    body: JSON.stringify({ p_user_id: user_id, p_revision: revision,
      p_fields: { name, dob: dob === null ? null : canonicalLegacyBirthDate(dob),
        tob: tob === null ? null : canonicalLegacyBirthTime(tob), pob, latitude, longitude, timezone, gender, concern } }),
  });
  if (!response.ok || (await response.json()) !== true) throw new Error("Birth profile mirror rejected");
}

export async function mirrorProfile(env: Env, userId: string) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.SUPABASE_URL) return;
  const row = await readSeekerProfile(env, userId);
  if (row?.mirror_reconciled !== 1) return;
  const revision = profileRevision(row);
  // Claim one revision without holding up canonical writes. Failed claims
  // become eligible again in a minute, even if this isolate disappears.
  const claim = await env.DB.prepare(
    `UPDATE seeker_profile SET mirror_retry_at = ? WHERE user_id = ? AND revision = ?
       AND mirror_reconciled = 1 AND mirrored_revision < revision AND mirror_retry_at <= ?`,
  ).bind(Date.now() + 60_000, userId, revision, Date.now()).run();
  if (!claim.meta.changes) return;
  try {
    await sendProfile(env, row);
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
    `SELECT user_id FROM seeker_profile WHERE mirror_reconciled = 1 AND mirrored_revision < revision AND mirror_retry_at <= ?
       ORDER BY mirror_retry_at, user_id LIMIT 25`,
  ).bind(Date.now()).all<{ user_id: string }>();
  await Promise.allSettled(results.map(({ user_id }) => mirrorProfile(env, user_id)));
}

export function afterProfileWrite(env: Env, profile: SeekerProfileRow, waitUntil?: (job: Promise<unknown>) => void) {
  const job = Promise.allSettled([announceProfileRevision(env, profile), mirrorProfile(env, profile.user_id)]);
  waitUntil?.(job);
  return job;
}

async function markReconciled(env: Env, row: SeekerProfileRow, mirroredRevision: number | null) {
  const saved = await env.DB.prepare(
    `UPDATE seeker_profile SET mirror_reconciled = 1, mirrored_revision = COALESCE(?, mirrored_revision)
     WHERE user_id = ? AND revision = ? AND mirror_reconciled = 0 RETURNING *`,
  ).bind(mirroredRevision, row.user_id, row.revision).first<SeekerProfileRow>();
  if (saved) return saved;
  const current = await readSeekerProfile(env, row.user_id);
  if (current?.mirror_reconciled === 1) return current;
  throw new Error("Birth profile changed during reconciliation");
}

function sameLegacyValue(key: keyof SeekerPatch, current: string | number, baseline: unknown) {
  if (key === "dob" && typeof baseline === "string") {
    const date = canonicalLegacyBirthDate(String(current));
    return Boolean(date && date === canonicalLegacyBirthDate(baseline));
  }
  if (key === "tob" && typeof baseline === "string") {
    const clock = (value: string) => canonicalLegacyBirthTime(value)?.replace(/^([0-9]{2}:[0-9]{2}):00$/u, "$1");
    const time = clock(String(current));
    return Boolean(time && time === clock(baseline));
  }
  return current === baseline;
}

/** Establish the Supabase baseline once before an old D1 row can send changes. */
export async function loadCanonicalProfile(env: Env, userId: string, waitUntil?: (job: Promise<unknown>) => void) {
  const existing = await readSeekerProfile(env, userId);
  if (existing?.mirror_reconciled === 1) return existing;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    if (env.ENVIRONMENT === "production") throw new Error("Legacy profile import is unconfigured");
    return existing;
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
  if (!legacy) {
    const ready = existing ? await markReconciled(env, existing, null) : await readSeekerProfile(env, userId);
    if (ready?.mirror_reconciled === 1) {
      afterProfileWrite(env, ready, waitUntil);
      return ready;
    }
    if (ready) throw new Error("Birth profile changed during reconciliation");
    return null;
  }
  const baseline = {
    name: legacy.fullName || null, dob: legacy.dateOfBirth, tob: legacy.timeOfBirth, pob: legacy.placeOfBirth || null,
    latitude: legacy.latitude ?? null, longitude: legacy.longitude ?? null, timezone: legacy.timezone ?? null,
    gender: legacy.gender ?? null, concern: legacy.primaryConcern || null,
  } satisfies SeekerPatch;
  const fields = Object.keys(baseline) as (keyof typeof baseline)[];
  const populated = (value: unknown): value is string | number => value != null && value !== "";
  if (existing && fields.some(key => populated(existing[key]) && !sameLegacyValue(key, existing[key], baseline[key]))) {
    throw new Error("Birth profiles differ and need reconciliation");
  }
  const missing = fields.some(key => populated(baseline[key]) && !populated(existing?.[key]));
  if (legacy.d1Revision !== null) {
    if (!existing || missing || existing.revision !== legacy.d1Revision) throw new Error("Canonical birth profile unavailable");
    return markReconciled(env, existing, legacy.d1Revision);
  }
  const reconciled = existing && !missing ? existing : await saveSeekerProfile(env, userId, baseline, existing, false);
  if (!reconciled) throw new Error("Birth profile changed during reconciliation");
  // The RPC claims a legacy Supabase row only when its full baseline still matches.
  // A user edit can clear fields after this claim and the D1 readiness update both succeed.
  await sendProfile(env, reconciled);
  const ready = await markReconciled(env, reconciled, reconciled.revision);
  if (!existing || missing) waitUntil?.(announceProfileRevision(env, ready));
  return ready;
}
