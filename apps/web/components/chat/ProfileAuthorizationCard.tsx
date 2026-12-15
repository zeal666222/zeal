"use client";
import { useState } from "react";

/**
 * One-time, profile-level authorization for a legacy birth profile saved before onboarding disclosed personalised
 * use (consultant_consent NULL). Shown outside the conversation; either answer is recorded on the profile through
 * the canonical, revision-checked /api/profile/birth, so it applies to every consultant and is never asked again.
 */
export function ProfileAuthorizationCard({ revision, onRecorded }: { revision: number; onRecorded: (revision: number) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const record = async (allow: boolean) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/profile/birth", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedRevision: revision, shareWithConsultants: allow }),
      });
      const payload = await res.json().catch(() => null) as { revision?: number; error?: string } | null;
      if (!res.ok || typeof payload?.revision !== "number") throw new Error(payload?.error ?? "Could not save your choice.");
      onRecorded(payload.revision);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your choice.");
      setSaving(false);
    }
  };
  return (
    <div role="region" aria-label="Personalised readings" className="mx-4 mb-2 rounded-2xl border border-purple-500/30 bg-purple-500/10 p-3 text-xs text-foreground">
      <p>
        Allow Zeal&apos;s AI consultants to use your saved birth details privately for your personalised readings?
        Your chart is calculated inside Zeal; your birth date, time and place are not sent to outside AI services.
        You can change this anytime in your private birth details.
      </p>
      {error && <p role="alert" className="mt-1 text-rose-400">{error}</p>}
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={saving} onClick={() => void record(true)}
          className="rounded-xl bg-purple-600 px-3 py-1.5 font-bold text-white disabled:opacity-60">Allow</button>
        <button type="button" disabled={saving} onClick={() => void record(false)}
          className="rounded-xl border border-border px-3 py-1.5 font-bold text-muted-foreground disabled:opacity-60">Don&apos;t allow</button>
      </div>
    </div>
  );
}
