import type { WorkerIntakeState, WorkerProfilePatch } from "@/lib/chat/worker";

/** Keep the existing application profile contract over the canonical Worker. */
export function appBirthProfile(intake: WorkerIntakeState) {
  const p = intake.profile;
  return p ? {
    fullName: p.name ?? "", dateOfBirth: p.dob, timeOfBirth: p.tob, placeOfBirth: p.pob ?? "",
    latitude: p.latitude, longitude: p.longitude, timezone: p.timezone, gender: p.gender,
    primaryConcern: p.concern ?? "", updatedAt: p.updatedAt, revision: intake.revision,
    shareWithConsultants: p.shareWithConsultants ?? null,
  } : null;
}

const PROFILE_KEYS = {
  fullName: "name", dateOfBirth: "dob", timeOfBirth: "tob", placeOfBirth: "pob",
  latitude: "latitude", longitude: "longitude", timezone: "timezone",
  gender: "gender", primaryConcern: "concern", expectedRevision: "expectedRevision",
  shareWithConsultants: "shareWithConsultants",
} as const;

export function isCurrentBirthRevision(revision: unknown, minimum: number): revision is number {
  return typeof revision === "number" && Number.isSafeInteger(revision) && revision >= Math.max(-1, minimum);
}

export function appBirthPatch(body: Record<string, unknown>): WorkerProfilePatch {
  return Object.fromEntries(Object.entries(PROFILE_KEYS)
    .filter(([key]) => Object.hasOwn(body, key))
    .map(([key, target]) => [target, body[key]]));
}
