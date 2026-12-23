// Room-level chart consent (BUG-001): the rules the ChatRoom Durable Object applies to its stored state.
//
// - A refusal always applies and bumps the version. It is never stale: withdrawing consent must not depend on timing.
// - A grant applies only when it is not stale. A client that reports the consent version it last saw is stale when a
//   refusal was recorded after that version (it had not seen the withdrawal, e.g. an overlapping request or another
//   tab). A client that reports no version is held back for GRANT_HOLD_MS after a refusal, so a grant that was already
//   in flight when the seeker withdrew cannot override the withdrawal. A new grant sent with the current version (or
//   after the hold) applies normally.
// - The version only grows, and is stored, so it survives Durable Object restarts.

export type ChartConsentAction = "get" | "refuse" | "grant";
export interface StoredChartConsent { refused: boolean; version: number; at?: number }
export interface ChartConsentResult {
  refused: boolean;
  version: number;
  /** false: the grant was not applied, and the room is still refused. */
  applied: boolean;
  reason?: "stale" | "withdrawal-in-progress";
}

export const GRANT_HOLD_MS = 15_000;

export function nextChartConsent(stored: Partial<StoredChartConsent> | undefined, action: ChartConsentAction, now: number,
  expectedVersion?: number): { next?: StoredChartConsent; result: ChartConsentResult } {
  const current: StoredChartConsent = {
    refused: stored?.refused === true,
    version: Number.isSafeInteger(stored?.version) && stored!.version! >= 0 ? stored!.version! : 0,
    ...(typeof stored?.at === "number" ? { at: stored.at } : {}),
  };
  if (action === "refuse") {
    const next = { refused: true, version: current.version + 1, at: now };
    return { next, result: { refused: true, version: next.version, applied: true } };
  }
  if (action === "grant" && current.refused) {
    const stale = expectedVersion !== undefined ? expectedVersion < current.version : undefined;
    const held = expectedVersion === undefined && current.at !== undefined && now - current.at < GRANT_HOLD_MS;
    if (stale || held) {
      return { result: { refused: true, version: current.version, applied: false, reason: stale ? "stale" : "withdrawal-in-progress" } };
    }
    const next = { refused: false, version: current.version + 1 };
    return { next, result: { refused: false, version: next.version, applied: true } };
  }
  // A read, or a grant in a room that is not refused: nothing changes.
  return { result: { refused: current.refused, version: current.version, applied: true } };
}
