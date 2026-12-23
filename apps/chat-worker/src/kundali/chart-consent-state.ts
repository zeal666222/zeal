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

export type ChartConsentAction = "get" | "refuse" | "grant";
export interface StoredChartConsent { refused: boolean; version: number; at?: number; pending?: number }
export interface ChartConsentResult {
  refused: boolean;
  version: number;
  /** false: the grant was not applied, and the room is still refused. */
  applied: boolean;
  reason?: "stale" | "confirmation-required";
  /** When the current refusal was recorded (ms); absent for a refusal stored before this was kept. */
  refusedAt?: number;
}

export function nextChartConsent(stored: Partial<StoredChartConsent> | undefined, action: ChartConsentAction, now: number,
  expectedVersion?: number, confirm = false): { next?: StoredChartConsent; result: ChartConsentResult } {
  const current: StoredChartConsent = {
    refused: stored?.refused === true,
    version: Number.isSafeInteger(stored?.version) && stored!.version! >= 0 ? stored!.version! : 0,
    ...(typeof stored?.at === "number" ? { at: stored.at } : {}),
    ...(Number.isSafeInteger(stored?.pending) ? { pending: stored!.pending } : {}),
  };
  const refusedAt = current.refused && current.at !== undefined ? { refusedAt: current.at } : {};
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
