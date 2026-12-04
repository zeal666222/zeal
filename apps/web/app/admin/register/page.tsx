"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertCircle, ArrowRight, Briefcase, Check, Eye, EyeOff, Loader2, Lock, Mail,
  MailCheck, ShieldCheck, Sparkles, UserIcon,
} from "lucide-react";
import { ThemeToggle } from "@zeal/ui";
import { registerConsultantAction } from "@/actions/admin/register";
import { PostAuthTransition } from "@/components/admin/auth/PostAuthTransition";
import { ConsultantApplicationFields } from "@/components/auth/ConsultantApplicationFields";

type Strength = 0 | 1 | 2 | 3 | 4;

const META: Record<Strength, { label: string; color: string; width: string }> = {
  0: { label: "",       color: "",               width: "0%"   },
  1: { label: "Weak",   color: "bg-rose-500",    width: "25%"  },
  2: { label: "Fair",   color: "bg-amber-500",   width: "50%"  },
  3: { label: "Good",   color: "bg-blue-500",    width: "75%"  },
  4: { label: "Strong", color: "bg-emerald-500", width: "100%" },
};

function score(pw: string): Strength {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 12) s++;
  if (pw.length >= 16) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(s, 4) as Strength;
}


function Content() {
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [touched, setTouched] = useState({ name: false, email: false });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsConfirm, setNeedsConfirm] = useState(false);
  const [signupWarning, setSignupWarning] = useState<string>();
  const [transition, setTransition] = useState(false);

  const strength = useMemo(() => score(password), [password]);
  const meta = META[strength];
  const pwOk = password.length >= 12;
  const matches = password === confirm && confirm.length > 0;
  const emailOk = useMemo(
    () => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()),
    [email],
  );
  const nameOk = fullName.trim().length >= 2;
  const canSubmit = nameOk && emailOk && pwOk && matches && agreed && !loading;
  const updateCapsLock = (e: React.KeyboardEvent<HTMLInputElement>) => {
    setCapsLockOn(e.getModifierState("CapsLock"));
  };

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTouched({ name: true, email: true });
    setError(null);
    if (!canSubmit) return;
    setLoading(true);

    const fd = new FormData(e.currentTarget);
    fd.set("fullName", fullName.trim());
    fd.set("email", email.trim().toLowerCase());
    fd.set("password", password);
    fd.set("confirmPassword", confirm);
    if (agreed) fd.set("terms", "on");

    const res = await registerConsultantAction(fd).catch(() => ({
      ok: false as const, error: "Registration is temporarily unavailable. Please try again.",
    }));
    if (res.ok) {
      if ("needsConfirmation" in res && res.needsConfirmation) {
        setSignupWarning(res.warning);
        setNeedsConfirm(true);
        setLoading(false);
        return;
      }
      setTransition(true);
      window.setTimeout(() => {
        router.push(("destination" in res && res.destination) || "/consultant/onboarding");
        router.refresh();
      }, 950);
      return;
    }
    setError(res.error || "Registration failed");
    setLoading(false);
  };

  if (needsConfirm) {
    return (
      <div className="min-h-screen bg-[var(--color-background)] flex items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full text-center"
        >
          <div className="w-20 h-20 mx-auto rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mb-6">
            <MailCheck size={32} className="text-emerald-600 dark:text-emerald-400" />
          </div>
          <h1 className="text-2xl font-black text-foreground mb-2">Check your inbox</h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            We sent a confirmation link to <strong className="text-foreground">{email}</strong>.
            Open it in this browser to confirm your account and continue your application.
          </p>
          {signupWarning && <p role="alert" className="mt-3 text-sm text-amber-500">{signupWarning}</p>}
          <Link
            href="/login?next=/consultant/onboarding"
            className="inline-flex items-center gap-2 mt-8 px-6 py-3.5 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-2xl font-black text-sm"
          >
            Go to Sign In <ArrowRight size={15} />
          </Link>
        </motion.div>
      </div>
    );
  }

  return (
    <>
      <AnimatePresence>
        {transition && <PostAuthTransition destination="studio" email={email} />}
      </AnimatePresence>

      <div className="min-h-screen bg-[var(--color-background)] flex relative overflow-hidden">
        <div className="fixed top-4 right-4 z-50">
          <ThemeToggle />
        </div>

        <div className="absolute -top-40 -left-40 w-[700px] h-[700px] rounded-full bg-indigo-500/10 blur-[160px] pointer-events-none" />
        <div className="absolute -bottom-40 -right-40 w-[600px] h-[600px] rounded-full bg-purple-500/[0.08] blur-[160px] pointer-events-none" />

        <aside className="hidden lg:flex lg:w-[52%] relative flex-col justify-between p-14 border-r border-white/[0.06]">
          <Link href="/" className="inline-flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-purple-500 to-indigo-600 flex items-center justify-center shadow-2xl shadow-purple-500/20">
              <Briefcase size={20} className="text-white" />
            </div>
            <div>
              <p className="text-foreground font-black tracking-wider text-lg leading-none">
                ZEAL STUDIO
              </p>
              <p className="text-[10px] text-muted-foreground tracking-[0.2em] font-bold uppercase mt-0.5">
                Consultant + Admin
              </p>
            </div>
          </Link>

          <div className="max-w-lg">
            <motion.h1
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1 }}
              className="text-5xl xl:text-6xl font-black text-foreground leading-[1.05] tracking-tight"
            >
              Begin your
              <br />
              <span className="bg-gradient-to-r from-purple-400 via-indigo-400 to-purple-500 bg-clip-text text-transparent">
                practice.
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="text-muted-foreground text-base mt-6 max-w-md"
            >
              Serve seekers across every faith and healing tradition — Vedic,
              Islamic, Buddhist, Christian, Taoist, and modern wellness.
              Complete your application for staff review.
            </motion.p>

            <ul className="mt-10 space-y-3.5">
              {[
                "Applications reviewed by ZEAL staff",
                "90% revenue share on every session",
                "Realtime queue, chat, and payouts",
                "White-label subdomain included",
              ].map((f, i) => (
                <motion.li
                  key={f}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.5, delay: 0.35 + i * 0.08 }}
                  className="flex items-center gap-3 text-sm text-muted-foreground"
                >
                  <div className="w-5 h-5 rounded-full bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center shrink-0">
                    <Check size={11} className="text-emerald-600 dark:text-emerald-400" />
                  </div>
                  {f}
                </motion.li>
              ))}
            </ul>
          </div>

          <div className="flex items-center gap-6 text-[11px] text-subtle-foreground">
            <span>© {new Date().getFullYear()} Zeal</span>
            <span>•</span>
            <span>SOC 2</span>
            <span>•</span>
            <span>GDPR</span>
          </div>
        </aside>

        <main className="flex-1 flex items-center justify-center p-6 relative">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-md"
          >
            <div className="lg:hidden text-center mb-8">
              <Link href="/" className="inline-flex items-center gap-2">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-500 to-indigo-600 flex items-center justify-center">
                  <Briefcase size={18} className="text-white" />
                </div>
                <span className="text-foreground font-black tracking-wider text-lg">
                  ZEAL STUDIO
                </span>
              </Link>
            </div>

            <div className="mb-8">
              <h2 className="text-2xl font-black text-foreground tracking-tight">
                Create your account
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                Consultant registration and application
              </p>
            </div>

            <div className="mb-6 p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-600 dark:text-indigo-300 text-xs">
              <div className="font-black flex items-center gap-2 text-indigo-700 dark:text-indigo-200 mb-1.5">
                <ShieldCheck size={14} /> Application review
              </div>
              <p className="text-[11px] leading-relaxed text-indigo-700 dark:text-indigo-300/80">
                Enter your application details below. After signing in, review and submit them for approval.
              </p>
            </div>

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -8, height: 0 }}
                  animate={{ opacity: 1, y: 0, height: "auto" }}
                  exit={{ opacity: 0, y: -8, height: 0 }}
                  className="mb-5 overflow-hidden"
                >
                  <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-300 text-xs font-medium flex items-start gap-2.5">
                    <AlertCircle size={14} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <form onSubmit={submit} className="space-y-4">
              {/* Name */}
              <div>
                <label htmlFor="reg-name" className="block text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-2">
                  Full Name
                </label>
                <div className="relative group">
                  <UserIcon
                    size={17}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground group-focus-within:text-purple-400"
                  />
                  <input
                    id="reg-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                    placeholder="Your full name"
                    autoComplete="name"
                    className="w-full pl-12 pr-4 py-3.5 bg-surface border border-border rounded-2xl text-sm text-foreground placeholder:text-muted-foreground outline-none focus:bg-surface/90 focus:border-purple-500 transition-colors"
                  />
                </div>
              </div>

              {/* Email */}
              <div>
                <label htmlFor="reg-email" className="block text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-2">
                  Email
                </label>
                <div className="relative group">
                  <Mail
                    size={17}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground group-focus-within:text-purple-400"
                  />
                  <input
                    id="reg-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className={
                      "w-full pl-12 pr-4 py-3.5 bg-surface border rounded-2xl text-sm text-foreground placeholder:text-muted-foreground outline-none focus:bg-surface/90 transition-colors " +
                      (touched.email && email.length > 0 && !emailOk
                        ? "border-rose-500/40 focus:border-rose-500"
                        : "border-border focus:border-purple-500")
                    }
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label htmlFor="reg-pw" className="block text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-2">
                  Password
                </label>
                <div className="relative group">
                  <Lock
                    size={17}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground group-focus-within:text-purple-400"
                  />
                  <input
                    id="reg-pw"
                    type={showPw ? "text" : "password"}
                    required
                    minLength={12}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={updateCapsLock}
                    onKeyUp={updateCapsLock}
                    onBlur={() => setCapsLockOn(false)}
                    placeholder="Min. 12 characters"
                    autoComplete="new-password"
                    className="w-full pl-12 pr-12 py-3.5 bg-surface border border-border rounded-2xl text-sm text-foreground placeholder:text-muted-foreground outline-none focus:bg-surface/90 focus:border-purple-500 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    tabIndex={-1}
                    aria-label={showPw ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-overlay transition-colors"
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                {password.length > 0 && (
                  <div className="mt-2 space-y-1.5">
                    {capsLockOn && <p role="status" className="text-[10px] font-bold text-amber-500">Caps Lock is on.</p>}
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1 bg-surface-raised rounded-full overflow-hidden">
                        <motion.div
                          animate={{ width: meta.width }}
                          transition={{ duration: 0.4 }}
                          className={`h-full ${meta.color} rounded-full`}
                        />
                      </div>
                      <span className={`text-[10px] font-black uppercase tracking-widest ${
                        strength <= 1 ? "text-rose-600 dark:text-rose-400"
                        : strength === 2 ? "text-amber-600 dark:text-amber-400"
                        : strength === 3 ? "text-blue-600 dark:text-blue-400"
                        : "text-emerald-600 dark:text-emerald-400"
                      }`}>
                        {meta.label}
                      </span>
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      {pwOk ? "✓ 12-character minimum met"
                            : `${12 - password.length} more character${12 - password.length === 1 ? "" : "s"}`}
                    </p>
                  </div>
                )}
              </div>

              {/* Confirm */}
              <div>
                <label htmlFor="reg-confirm" className="block text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-2">
                  Confirm Password
                </label>
                <div className="relative group">
                  <Lock
                    size={17}
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground group-focus-within:text-purple-400"
                  />
                  <input
                    id="reg-confirm"
                    type="password"
                    required
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    onKeyDown={updateCapsLock}
                    onKeyUp={updateCapsLock}
                    onBlur={() => setCapsLockOn(false)}
                    placeholder="Repeat password"
                    autoComplete="new-password"
                    className={
                      "w-full pl-12 pr-12 py-3.5 bg-surface border rounded-2xl text-sm text-foreground placeholder:text-muted-foreground outline-none focus:bg-surface/90 transition-colors " +
                      (confirm.length > 0 && !matches
                        ? "border-rose-500/40 focus:border-rose-500"
                        : "border-border focus:border-purple-500")
                    }
                  />
                  {matches && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-emerald-500/15 flex items-center justify-center">
                      <Check size={12} className="text-emerald-600 dark:text-emerald-400" />
                    </div>
                  )}
                </div>
              </div>

              <ConsultantApplicationFields signup disabled={loading} />
              <p className="text-sm text-muted-foreground">You can add an optional profile photo after signing in.</p>

              {/* Terms */}
              <label className="flex items-start gap-3 cursor-pointer group py-2">
                <div className="relative mt-0.5">
                  <input
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="peer sr-only"
                  />
                  <div className="w-5 h-5 rounded-md border-2 border-border bg-surface peer-checked:bg-purple-600 peer-checked:border-purple-600 transition-all flex items-center justify-center">
                    {agreed && <Check size={12} className="text-white" />}
                  </div>
                </div>
                <span className="text-[11px] text-muted-foreground leading-relaxed">
                  I agree to Zeal&apos;s{" "}
                  <Link href="/admin/terms" className="text-purple-600 hover:text-purple-700 dark:text-purple-400 dark:hover:text-purple-300 font-bold">
                    Terms
                  </Link>{" "}
                  and{" "}
                  <Link href="/admin/privacy" className="text-purple-600 hover:text-purple-700 dark:text-purple-400 dark:hover:text-purple-300 font-bold">
                    Privacy Policy
                  </Link>
                  .
                </span>
              </label>

              <button
                type="submit"
                disabled={!canSubmit}
                className="w-full py-4 bg-gradient-to-r from-purple-600 via-indigo-600 to-indigo-700 text-white rounded-2xl font-black text-sm shadow-xl shadow-indigo-600/25 transition-all flex items-center justify-center gap-2 mt-2 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Creating account…
                  </>
                ) : (
                  <>
                    Create Consultant Account <ArrowRight size={15} />
                  </>
                )}
              </button>
            </form>

            <p className="text-center text-xs text-muted-foreground mt-7">
              Already have an account?{" "}
              <Link href="/admin/login" className="text-purple-600 hover:text-purple-700 dark:text-purple-400 dark:hover:text-purple-300 font-bold">
                Sign in
              </Link>
            </p>

            <p className="text-center text-[10px] text-subtle-foreground mt-4 pt-4 border-t border-border">
              <Sparkles size={10} className="inline mr-1.5 text-purple-600 dark:text-purple-400" />
              Just looking for guidance?{" "}
              <Link
                href="/register"
                className="text-purple-600 hover:text-purple-700 dark:text-purple-400 dark:hover:text-purple-300 font-bold"
              >
                Join as a Seeker
              </Link>
            </p>
          </motion.div>
        </main>
      </div>
    </>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--color-background)]" />}>
      <Content />
    </Suspense>
  );
}
