"use client";

// ═══════════════════════════════════════════════════════════════════════════════
// useRoomIntake — the birth-detail form inside an AI room.
//
// Answers are stored against the authenticated seeker on the chat worker, so a
// consultant remembers them across rooms, devices and visits — and can never see
// a different seeker's. This hook only decides when to ask: it opens the modal
// when the worker reports a gap, and retires it once the gap is closed.
// ═══════════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from "react";
import type { IntakeData } from "@/components/chat/BirthIntakeModal";
import type { ProfileUpdate } from "@/hooks/useChat";
import { isCurrentBirthRevision } from "./seeker-sync";

type MissingField = "name" | "dob" | "pob";

interface IntakeResponse {
  intake?: { revision?: number; hasBirthData?: boolean; chartStale?: boolean; missing?: MissingField[] };
  existingProfile?: Partial<IntakeData> | null;
  error?: string;
}

/** Once dismissed in a session the seeker gets the in-chat progressive ask
 *  instead of a second modal on the next room. */
const DISMISS_KEY = "zeal:birth-intake-dismissed";

export interface RoomIntake {
  /** Intake has been read (or failed readably) — safe to open the conversation. */
  ready: boolean;
  /** The form is on screen. */
  open: boolean;
  /** Transitioning from form submission to chat initialization. */
  transitioning: boolean;
  missing: MissingField[];
  prefill: Partial<IntakeData> | null;
  saving: boolean;
  error: string | null;
  dismiss: () => void;
  submit: (data: IntakeData) => Promise<number | false>;
  refreshPrefill: (minimumRevision?: number, signal?: AbortSignal) => Promise<boolean>;
  /** Fold in what a chat turn just taught the consultant. */
  applyProfileUpdate: (update: ProfileUpdate) => void;
  /** Clear the transitioning state once chat is active. */
  clearTransition: () => void;
}

export function useRoomIntake(enabled: boolean, privateRoom?: string): RoomIntake {
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [missing, setMissing] = useState<MissingField[]>([]);
  const [prefill, setPrefill] = useState<Partial<IntakeData> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const knownRevision = useRef(-1);
  const acceptProfile = useCallback((data: IntakeResponse) => {
    const revision = data.intake?.revision;
    if (!isCurrentBirthRevision(revision, knownRevision.current)) return false;
    knownRevision.current = revision;
    setMissing(data.intake?.missing ?? []);
    setPrefill({ ...data.existingProfile, revision });
    return true;
  }, []);
  const refreshPrefill = useCallback(async (minimumRevision = -1, signal?: AbortSignal) => {
    knownRevision.current = Math.max(knownRevision.current, minimumRevision);
    try {
      const res = await fetch("/api/chat/intake", { cache: "no-store", signal });
      if (!res.ok) return false;
      const data: IntakeResponse = await res.json();
      if (signal?.aborted || !acceptProfile(data)) return false;
      setError(null);
      return true;
    } catch {
      return false;
    }
  }, [acceptProfile]);
  const [previousEnabled, setPreviousEnabled] = useState(enabled);
  if (previousEnabled !== enabled) {
    setPreviousEnabled(enabled);
    setReady(false);
    setOpen(false);
  }

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch("/api/chat/intake", { cache: "no-store", signal: controller.signal });
        if (!res.ok) throw new Error(`intake HTTP ${res.status}`);
        const data = (await res.json()) as IntakeResponse;
        if (controller.signal.aborted || !acceptProfile(data)) return;
        const gaps = data.intake?.missing ?? [];
        // Reuse saved intake across every AI room. Only ask again when a required
        // field is genuinely missing; existing values remain available as prefill
        // for an explicit edit from the chart bar.
        setOpen(!privateRoom && gaps.length > 0);
      } catch (err) {
        // Not fatal: the conversation works, the consultant simply asks for what
        // it needs as the chat goes on.
        if (!controller.signal.aborted) {
          console.warn("[useRoomIntake] load failed:", err instanceof Error ? err.message : err);
        }
      } finally {
        if (!controller.signal.aborted) setReady(true);
      }
    })();
    return () => controller.abort();
  }, [acceptProfile, enabled, privateRoom]);

  const dismiss = useCallback(() => {
    setOpen(false);
    try { sessionStorage.setItem(DISMISS_KEY, "1"); } catch { /* private mode */ }
  }, []);

  const submit = useCallback(async (data: IntakeData) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(privateRoom ? `/api/chat/intake?kundaliRoom=${encodeURIComponent(privateRoom)}` : "/api/chat/intake", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const payload = (await res.json().catch(() => (null))) as IntakeResponse | null;
      if (!res.ok) throw new Error(payload?.error || `HTTP ${res.status}`);
      if (payload) acceptProfile(payload);
      setOpen(false);
      setTransitioning(true);
      try { sessionStorage.removeItem(DISMISS_KEY); } catch { /* private mode */ }
      return payload?.intake?.revision ?? -1;
    } catch (err) {
      // Stay on the form with the seeker's answers intact — they only have to
      // press the button again, not retype their whole birth detail.
      setError(
        err instanceof Error && err.message.includes("Unauthorized")
          ? "Please sign in again to save your birth details."
          : privateRoom && err instanceof Error ? err.message : "Couldn't save just now — check your connection and try again.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  }, [acceptProfile, privateRoom]);

  const applyProfileUpdate = useCallback((update: ProfileUpdate) => {
    setMissing(update.missing ?? []);
    setOpen((wasOpen) => (wasOpen && (update.missing?.length ?? 0) === 0 ? false : wasOpen));
  }, []);

  const clearTransition = useCallback(() => {
    setTransitioning(false);
  }, []);

  return { ready: !enabled || ready, open, transitioning, missing, prefill, saving, error, dismiss, submit, refreshPrefill, applyProfileUpdate, clearTransition };
}
