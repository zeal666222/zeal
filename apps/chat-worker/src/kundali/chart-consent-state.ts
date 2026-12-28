// Room-level chart consent (BUG-001): the rules the ChatRoom Durable Object applies to its stored state.
//
// - A refusal always applies and bumps the version. It is never stale: withdrawing consent must not depend on timing.
// - A grant applies only when the room can tell it was sent after the withdrawal. A client that reports the consent
//   version it last saw is stale when that version is older than the current one (it had not seen the withdrawal, e.g.
//   an overlapping request or another tab), and is not applied. A grant that reports no version carries no such proof,
//   however long after the withdrawal it arrives: it is never applied directly. It only records a pending request, and
//   the seeker must confirm it in a later message ("Confirm: you can use my saved birth details"). A confirmation
//   applies only while that pending request belongs to the current version, so a refusal in between voids it, and a
//   stale grant in flight can at most create a pending request the seeker never confirmed.
// - The version only grows, and is stored, so it survives Durable Object restarts. `at` records when the current
//   refusal was made: replies written before it may hold profile-derived text (provenance for provider history).
// - A refusal that withdrew consent for the whole profile (28 Dec 2026) is marked `global` once the profile has
//   recorded it ("mark-global"). Only such a refusal is lifted ("lift") when the profile later shows consent again: a
//   later explicit grant in another room, the Allow card or the private form. A room-only refusal ("don't use my
//   chart") and a refusal stored before this was kept are never lifted that way. Both actions name the version they
//   saw, so a refusal recorded in between is never marked or lifted.

export type ChartConsentAction = "get" | "refuse" | "grant" | "mark-global" | "lift";
export interface StoredChartConsent { refused: boolean; version: number; at?: number; pending?: number; global?: true }
export interface ChartConsentResult {
  refused: boolean;
  version: number;
  /** false: the grant was not applied, and the room is still refused. */
  applied: boolean;
  reason?: "stale" | "confirmation-required";
  /** When the current refusal was recorded (ms); absent for a refusal stored before this was kept. */
  refusedAt?: number;
  /** The current refusal withdrew consent for the whole profile. */
  global?: true;
}

export function nextChartConsent(stored: Partial<StoredChartConsent> | undefined, action: ChartConsentAction, now: number,
  expectedVersion?: number, confirm = false): { next?: StoredChartConsent; result: ChartConsentResult } {
  const current: StoredChartConsent = {
    refused: stored?.refused === true,
    version: Number.isSafeInteger(stored?.version) && stored!.version! >= 0 ? stored!.version! : 0,
    ...(typeof stored?.at === "number" ? { at: stored.at } : {}),
    ...(Number.isSafeInteger(stored?.pending) ? { pending: stored!.pending } : {}),
    ...(stored?.global === true && stored?.refused === true ? { global: true as const } : {}),
  };
  const refusedAt = {
    ...(current.refused && current.at !== undefined ? { refusedAt: current.at } : {}),
    ...(current.global ? { global: true as const } : {}),
  };
  if (action === "mark-global" || action === "lift") {
    const matches = current.refused && expectedVersion === current.version;
    if (action === "mark-global" && matches && !current.global) {
      const next = { ...current, global: true as const };
      return { next, result: { refused: true, version: current.version, applied: true, ...refusedAt, global: true } };
    }
    if (action === "lift" && matches && current.global) {
      const next = { refused: false, version: current.version + 1 };
      return { next, result: { refused: false, version: next.version, applied: true } };
    }
    return { result: { refused: current.refused, version: current.version, applied: matches, ...refusedAt } };
  }
  if (action === "refuse") {
    // A pending (unconfirmed) grant is dropped: it belonged to an earlier version.
    const next = { refused: true, version: current.version + 1, at: now };
    return { next, result: { refused: true, version: next.version, applied: true, refusedAt: now } };
  }
  if (action === "grant" && current.refused) {
    if (expectedVersion !== undefined ? expectedVersion < current.version : !(confirm && current.pending === current.version)) {
      const reason = expectedVersion !== undefined ? "stale" as const : "confirmation-required" as const;
      // An unversioned grant is remembered as a request to confirm; a stale versioned one changes nothing.
      const next = reason === "confirmation-required" && current.pending !== current.version
        ? { ...current, pending: current.version } : undefined;
      return { ...(next ? { next } : {}), result: { refused: true, version: current.version, applied: false, reason, ...refusedAt } };
    }
    const next = { refused: false, version: current.version + 1 };
    return { next, result: { refused: false, version: next.version, applied: true } };
  }
  // A read, or a grant in a room that is not refused: nothing changes.
  return { result: { refused: current.refused, version: current.version, applied: true, ...refusedAt } };
}
