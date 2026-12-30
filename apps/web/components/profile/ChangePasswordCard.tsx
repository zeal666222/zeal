"use client";

import { useState } from "react";
import { createClient } from "@zeal/database";
import { AlertCircle, CheckCircle2, KeyRound, Loader2 } from "lucide-react";

export function ChangePasswordCard() {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(false);

    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateErr) throw updateErr;
      setNewPassword("");
      setConfirmPassword("");
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="p-5 rounded-3xl border border-border bg-surface space-y-3"
    >
      <div className="flex items-center gap-3">
        <KeyRound size={20} className="text-[var(--color-primary)]" />
        <div>
          <p className="text-sm font-black text-foreground">Change password</p>
          <p className="text-xs text-muted-foreground">Update your account password</p>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <input
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="New password (min 8 chars)"
          autoComplete="new-password"
          className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm text-foreground outline-none focus:border-[var(--color-primary)]"
        />
        <input
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Confirm new password"
          autoComplete="new-password"
          className="w-full px-3.5 py-2.5 rounded-xl bg-background border border-border text-sm text-foreground outline-none focus:border-[var(--color-primary)]"
        />
      </div>

      {error && (
        <p className="text-xs text-rose-400 flex items-center gap-1.5">
          <AlertCircle size={13} /> {error}
        </p>
      )}
      {success && (
        <p className="text-xs text-emerald-400 flex items-center gap-1.5">
          <CheckCircle2 size={13} /> Password updated successfully.
        </p>
      )}

      <button
        type="submit"
        disabled={saving || !newPassword || !confirmPassword}
        className="px-4 py-2.5 rounded-xl bg-[var(--color-primary)] text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
      >
        {saving && <Loader2 size={13} className="animate-spin" />}
        {saving ? "Updating…" : "Update password"}
      </button>
    </form>
  );
}
