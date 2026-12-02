"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// Admin — Accept Invite
// ═══════════════════════════════════════════════════════════════════════════════
// Reads ?token=, verifies it via /api/auth/verify-invite, lets the invitee set
// a password, then submits to /api/auth/accept-invite.
// ═══════════════════════════════════════════════════════════════════════════════
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { AlertCircle, ArrowRight, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";

function friendlyError(raw: string | null | undefined): string {
  if (!raw) return "";
  const s = String(raw).toLowerCase();
  if (s.includes("expired") || s.includes("invalid")) return "This invite has expired or is invalid. Please request a new one.";
  if (s.includes("already") || s.includes("accepted")) return "This invite has already been used.";
  if (s.includes("weak") || s.includes("password")) return "Password must be at least 12 characters.";
  if (s.includes("network") || s.includes("fetch")) return "Connection hiccup. Please try again.";
  return "Something didn't go through. Please try again.";
}

function AcceptInviteContent() {
  const token = useSearchParams().get("token");
  return <InviteForm key={token ?? "missing"} token={token} />;
}

function InviteForm({ token }: { token: string | null }) {
  const router = useRouter();

  const [email, setEmail] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(() => token ? null : "No invite token found in the URL.");
  const [verifying, setVerifying] = useState(Boolean(token));

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/auth/verify-invite?token=${encodeURIComponent(token)}`, { signal: controller.signal });
        if (!res.ok) throw new Error("Invalid or expired invite");
        const data = (await res.json()) as { email: string; role: string };
        if (controller.signal.aborted) return;
        setEmail(data.email);
        setRole(data.role);
      } catch (e) {
        if (!controller.signal.aborted) setError(friendlyError(e instanceof Error ? e.message : "Invalid invite"));
      } finally {
        if (!controller.signal.aborted) setVerifying(false);
      }
    })();
    return () => controller.abort();
  }, [token]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 12) {
      setError("Password must be at least 12 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/accept-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
      }
      router.push("/admin/login?invite_accepted=1");
    } catch (e) {
      setError(friendlyError(e instanceof Error ? e.message : "Accept failed"));
      setSubmitting(false);
    }
  };

  if (verifying) {
    return (
      <div className="min-h-screen bg-surface-raised flex items-center justify-center">
        <Loader2 className="animate-spin text-purple-500" size={32} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-raised flex items-center justify-center p-6">
      <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md">
        <div className="bg-surface backdrop-blur-3xl border border-border rounded-[2.5rem] p-8">
          <div className="text-center mb-8">
            <div className="w-16 h-16 mx-auto bg-gradient-to-tr from-purple-500/20 to-indigo-500/20 border border-purple-500/30 rounded-2xl flex items-center justify-center mb-4">
              <ShieldCheck className="text-purple-600 dark:text-purple-400" size={32} />
            </div>
            <h1 className="text-2xl font-black text-foreground">Accept Admin Invite</h1>
            {email && (
              <p className="text-sm text-muted-foreground mt-2">
                You&apos;ve been invited as{" "}
                <strong className="text-purple-600 dark:text-purple-400">{role}</strong>
              </p>
            )}
          </div>

          {error && !email ? (
            <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-sm flex items-center gap-2">
              <AlertCircle size={14} /> {error}
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div>
                <label className="block text-xs font-black text-muted-foreground uppercase tracking-widest mb-2">
                  Email
                </label>
                <div className="relative">
                  <Mail size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input value={email ?? ""} disabled
                    className="w-full pl-12 pr-4 py-3.5 bg-surface-raised/50 border border-border rounded-2xl text-sm text-muted-foreground" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-black text-muted-foreground uppercase tracking-widest mb-2">
                  Password (min 12)
                </label>
                <div className="relative">
                  <Lock size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input type="password" value={password}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)} required minLength={12}
                    className="w-full pl-12 pr-4 py-3.5 bg-surface border border-border rounded-2xl text-sm text-foreground focus:border-purple-500 outline-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-black text-muted-foreground uppercase tracking-widest mb-2">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input type="password" value={confirm}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setConfirm(e.target.value)} required minLength={12}
                    className="w-full pl-12 pr-4 py-3.5 bg-surface border border-border rounded-2xl text-sm text-foreground focus:border-purple-500 outline-none" />
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-medium flex items-center gap-2">
                  <AlertCircle size={13} /> {error}
                </div>
              )}

              <button type="submit" disabled={submitting}
                className="w-full py-4 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-2xl font-black text-sm disabled:opacity-50 flex items-center justify-center gap-2">
                {submitting ? (
                  <><Loader2 size={16} className="animate-spin" /> Activating…</>
                ) : (
                  <>Activate Account <ArrowRight size={14} /></>
                )}
              </button>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
}

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-surface-raised flex items-center justify-center">
        <Loader2 className="animate-spin text-purple-500" size={32} />
      </div>
    }>
      <AcceptInviteContent />
    </Suspense>
  );
}
