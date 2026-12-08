"use client";

import { useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";

type Pending = "export" | "delete" | null;

export function AccountDataSettings() {
  const [pending, setPending] = useState<Pending>(null);
  const [showDelete, setShowDelete] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function exportData() {
    setPending("export");
    setError(null);
    try {
      const response = await fetch("/api/users/me/export", { cache: "no-store" });
      if (!response.ok) throw new Error("Could not download your account data. Please try again.");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "zeal-data-export.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError("Could not download your account data. Please try again.");
    } finally {
      setPending(null);
    }
  }

  async function deleteAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || confirmation !== "DELETE") return;
    setPending("delete");
    setError(null);
    try {
      const response = await fetch("/api/users/me/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation }),
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) {
        setError(response.status === 409 && typeof result.error === "string"
          ? result.error
          : "Account deletion could not be confirmed. Please try again or contact support.");
        setPending(null);
        return;
      }
    } catch {
      setError("Account deletion could not be confirmed. Please try again or contact support.");
      setPending(null);
      return;
    }

    try {
      await getBrowserSupabase()?.auth.signOut({ scope: "local" });
    } finally {
      window.location.replace("/login");
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border border-border bg-surface p-5" aria-labelledby="account-data-heading">
      <h2 id="account-data-heading" className="text-sm font-black text-foreground">Account data</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">Download your Zeal profile and activity as JSON.</p>
        <button type="button" onClick={exportData} disabled={pending !== null}
          className="rounded-xl border border-border px-4 py-2 text-xs font-bold disabled:opacity-50">
          {pending === "export" ? "Preparing download…" : "Download data"}
        </button>
      </div>
      {showDelete ? (
        <form className="space-y-3 border-t border-border pt-4" onSubmit={deleteAccount}>
          <p className="text-sm text-muted-foreground">Deleting your account is permanent. Type DELETE to confirm.</p>
          <label className="block text-xs font-bold" htmlFor="account-delete-confirmation">Confirmation</label>
          <input id="account-delete-confirmation" className="rounded-xl border border-border bg-background px-3 py-2 text-sm"
            autoComplete="off" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required />
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={pending !== null || confirmation !== "DELETE"}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
              {pending === "delete" ? "Deleting account…" : "Permanently delete account"}
            </button>
            <button type="button" disabled={pending !== null} onClick={() => { setShowDelete(false); setConfirmation(""); }}
              className="rounded-xl border border-border px-4 py-2 text-xs font-bold">Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" disabled={pending !== null} onClick={() => { setShowDelete(true); setError(null); }}
          className="rounded-xl border border-rose-500/30 px-4 py-2 text-xs font-bold text-rose-500 disabled:opacity-50">
          Delete account
        </button>
      )}
      {error && <p role="alert" className="text-sm text-rose-500">{error}</p>}
    </section>
  );
}
