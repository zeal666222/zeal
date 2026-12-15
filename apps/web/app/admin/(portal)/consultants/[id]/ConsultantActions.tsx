"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

type Action = "APPROVE" | "REJECT" | "SUSPEND" | "REACTIVATE";

export function ConsultantActions({ id, status, reviewUnavailable }: { id: string; status: string; reviewUnavailable: boolean }) {
  const router = useRouter();
  const queries = useQueryClient();
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const review = status === "PENDING";
  const choices: Action[] = review ? ["APPROVE", "REJECT"]
    : status === "VERIFIED" ? ["SUSPEND"] : status === "SUSPENDED" ? ["REACTIVATE"] : [];
  if (!choices.length || (review && reviewUnavailable)) return null;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || busy) return;
    const reason = action === "REJECT" ? String(new FormData(event.currentTarget).get("reason") ?? "").trim() : undefined;
    if (action === "REJECT" && !reason) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(review ? "/api/admin/verification" : "/api/admin/consultants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consultantId: id, action, reason }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "Consultant status could not be updated.");
      void queries.invalidateQueries({ queryKey: ["admin", "consultants"] });
      void queries.invalidateQueries({ queryKey: ["admin", "verification"] });
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Consultant status could not be updated.");
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-border p-5">
      <h2 className="font-semibold">{review ? "Application review" : "Manage consultant"}</h2>
      {action ? <form onSubmit={submit} className="space-y-3">
        {action === "REJECT" && <label className="block text-sm">Rejection reason
          <textarea name="reason" required maxLength={500} disabled={busy} className="mt-2 block w-full rounded-lg border bg-surface p-2" />
        </label>}
        <div className="flex gap-4">
          <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">
            {busy ? "Updating…" : "Confirm " + action.toLowerCase()}
          </button>
          <button type="button" disabled={busy} onClick={() => { setAction(null); setError(""); }} className="underline">Cancel</button>
        </div>
      </form> : <div className="flex gap-3">{choices.map((choice) =>
        <button key={choice} type="button" onClick={() => setAction(choice)} className="rounded-lg border border-border px-4 py-2 text-sm capitalize">{choice.toLowerCase()}</button>
      )}</div>}
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    </section>
  );
}
