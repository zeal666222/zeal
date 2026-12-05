"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, Check, Loader2, Lock, ShieldCheck } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Field } from "@/components/auth/Field";
import { PasswordStrength } from "@/components/auth/PasswordStrength";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { hasSupabaseEnv } from "@/lib/env";
import { useCapsLock } from "@/hooks/useCapsLock";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    hasSupabaseEnv() ? null : "Auth service unavailable.",
  );
  const [recoveryUserId, setRecoveryUserId] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [signOutWarning, setSignOutWarning] = useState(false);
  const passwordCapsLock = useCapsLock();
  const confirmCapsLock = useCapsLock();

  const ready = recoveryUserId !== null;
  const pwOk = password.length >= 12;
  const matches = password === confirm && confirm.length > 0;
  const canSubmit = pwOk && matches && !loading;

  useEffect(() => {
    const sb = getBrowserSupabase();
    if (!sb) return;
    let recovered = false;
    const {
      data: { subscription },
    } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session) {
        recovered = true;
        setError(null);
        setRecoveryUserId(session.user.id);
      }
      if (event === "SIGNED_OUT") setRecoveryUserId(null);
    });
    const timeout = window.setTimeout(() => {
      if (!recovered) setError("This reset link is invalid, expired, or was opened in a different browser.");
    }, 5000);
    return () => {
      window.clearTimeout(timeout);
      subscription.unsubscribe();
    };
  }, []);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!canSubmit || !ready) return;
    const sb = getBrowserSupabase();
    if (!sb) {
      setError("Auth service unavailable.");
      return;
    }
    setLoading(true);
    try {
      const { data } = await sb.auth.getSession();
      if (data.session?.user.id !== recoveryUserId) {
        setRecoveryUserId(null);
        setError("Your recovery session ended. Request a new reset link.");
        return;
      }
      const { error: err } = await sb.auth.updateUser({ password });
      if (err) {
        setError(err.message || "Could not update password");
        return;
      }
      setDone(true);
      let timeout: number | undefined;
      try {
        const signedOut = await Promise.race([
          sb.auth.signOut().then(({ error }) => !error),
          new Promise<false>((resolve) => { timeout = window.setTimeout(() => resolve(false), 4000); }),
        ]);
        setSignOutWarning(!signedOut);
        window.location.replace(signedOut ? "/login?reset=success" : "/login?reset=session");
      } catch {
        setSignOutWarning(true);
        window.location.replace("/login?reset=session");
      } finally {
        window.clearTimeout(timeout);
      }
    } catch {
      setError("We couldn't finish the request. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <AuthShell
        mode="recovery"
        title="Password updated"
        subtitle="You can now sign in with your new password"
        brandIcon={ShieldCheck}
      >
        <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-sm flex items-start gap-3">
          <Check size={16} className="mt-0.5 shrink-0 text-emerald-400" />
          <div>
            <p role="status">Taking you to sign in…</p>
            {signOutWarning && <p role="alert">Sign-out on all devices could not be confirmed.</p>}
            <p className="flex gap-4">
              <Link href={signOutWarning ? "/login?reset=session" : "/login?reset=success"}>Continue to sign in</Link>
              <Link href="/admin/login">Sign in to Zeal Studio</Link>
            </p>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      mode="recovery"
      title="Set a new password"
      subtitle="Choose something strong and memorable"
      brandIcon={ShieldCheck}
      footer={
        <p className="text-center text-xs text-muted-foreground">
          <Link
            href="/login"
            className="text-purple-400 hover:text-purple-300 font-bold"
          >
            Back to sign in
          </Link>
        </p>
      }
    >
      {!ready && !error && (
        <div className="mb-5 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs">
          Verifying reset link…
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-5 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs font-medium flex items-start gap-2.5"
        >
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <span>{error}</span>
          {!ready && <Link href="/forgot-password" className="underline">Request a new link</Link>}
        </div>
      )}

      <form onSubmit={submit} className="space-y-4">
        <div>
          <Field
            name="password"
            label="New password"
            icon={Lock}
            autoComplete="new-password"
            autoCapitalize="none"
            placeholder="Min. 12 characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={passwordCapsLock.onKeyEvent}
            onKeyUp={passwordCapsLock.onKeyEvent}
            onBlur={passwordCapsLock.clearCapsLock}
            showToggle
          />
          {passwordCapsLock.capsLockOn && (
            <p role="status" className="mt-2 text-xs font-medium text-amber-400">
              Caps Lock is on. Passwords are case-sensitive.
            </p>
          )}
          <PasswordStrength value={password} />
        </div>

        <Field
          name="confirmPassword"
          label="Confirm new password"
          icon={Lock}
          autoComplete="new-password"
          autoCapitalize="none"
          placeholder="Repeat password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          onKeyDown={confirmCapsLock.onKeyEvent}
          onKeyUp={confirmCapsLock.onKeyEvent}
          onBlur={confirmCapsLock.clearCapsLock}
          showToggle
          error={confirm.length > 0 && !matches ? "Passwords don't match" : null}
        />
        {confirmCapsLock.capsLockOn && (
          <p role="status" className="mt-2 text-xs font-medium text-amber-400">
            Caps Lock is on. Passwords are case-sensitive.
          </p>
        )}

        <button
          type="submit"
          disabled={!canSubmit || !ready}
          className="w-full py-4 bg-gradient-to-r from-purple-600 via-indigo-600 to-indigo-700 text-white rounded-2xl font-black text-sm shadow-xl shadow-indigo-600/25 transition-all flex items-center justify-center gap-2 mt-2 active:scale-[0.98] disabled:opacity-50"
        >
          {loading ? (
            <>
              <Loader2 size={16} className="animate-spin" /> Updating…
            </>
          ) : (
            <>
              Update password <ArrowRight size={15} />
            </>
          )}
        </button>
      </form>
    </AuthShell>
  );
}
