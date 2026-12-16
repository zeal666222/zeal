"use client";
// ZEAL_FIX_CONSULTANT_VISIBILITY
// ═══════════════════════════════════════════════════════════════════════════════
// Consultant self-audit page — verifies their profile is live everywhere.
// ═══════════════════════════════════════════════════════════════════════════════

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useAuth } from "@/components/providers/SupabaseAuthProvider";
import { motion } from "framer-motion";
import { AlertCircle, Check, ExternalLink, Eye, Loader2, RefreshCw, ShieldCheck, Sparkles,
  X } from "lucide-react";

interface Report {
  success: boolean;
  error?: string;
  user?: {
    id: string; email: string; role: string;
    is_online: boolean; lastSeenAt: string | null;
  };
  consultant?: {
    id: string; status: string; isActive: boolean; isVerified: boolean;
    subdomainActive: boolean; subdomain: string | null;
    category: string; bio_length: number; perMinuteRate: number;
    specialties_count: number; languages_count: number;
    rating: number; sparkScore: number;
  };
  checks?: Record<string, boolean>;
  service_count?: number | null;
  can_accept_human_chat?: boolean;
  public_url?: string | null;
  profile_url?: string | null;
}

const CHECK_LABEL: Record<string, string> = {
  role_is_client_admin:     "User role is CLIENT_ADMIN",
  consultant_verified:      "Consultant status VERIFIED",
  consultant_active:        "Consultant is active",
  consultant_verified_flag: "Verified flag set",
  in_public_directory:      "Listed under Human consultants",
  has_services:             "At least one service selected",
  has_bio:                  "Bio is 20+ characters",
  has_specialties:          "Specialties configured",
};

export default function ConsultantVisibilityPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { data: report, isFetching, error, refetch } = useQuery({
    queryKey: ["consultant", "visibility", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/consultant-portal/visibility", { cache: "no-store", signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json() as Report;
      if (!data.success) throw new Error(data.error ?? "Unable to load report");
      return data;
    },
  });
  const loading = authLoading || isFetching;

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-purple-500" /></div>;
  }

  if (error || !report) {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <h1 className="text-2xl font-black text-foreground">Visibility Audit</h1>
        <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-sm flex items-center gap-2">
          <AlertCircle size={16} /> {error?.message ?? "Unable to load report"}
        </div>
        <button onClick={() => void refetch()} className="px-5 py-3 rounded-xl bg-purple-600 text-white text-sm font-bold flex items-center gap-2">
          <RefreshCw size={14} /> Retry
        </button>
      </div>
    );
  }

  const checks = report.checks ?? {};
  const results = Object.entries(checks).filter(([key]) => key !== "has_subdomain");
  const passing = results.filter(([, passed]) => passed).length;
  const total = results.length;
  const allPass = passing === total;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="max-w-3xl mx-auto space-y-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl lg:text-3xl font-black text-foreground flex items-center gap-2">
            <Eye className="w-6 h-6 text-purple-600 dark:text-purple-400" /> Visibility Audit
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Approved, active Studio accounts can appear in Human Consultants. A white-label site is optional.
          </p>
        </div>
        <button
          onClick={() => void refetch()}
          className="shrink-0 p-3 rounded-xl bg-surface border border-border hover:border-purple-500/40 text-muted-foreground"
          aria-label="Refresh"
        >
          <RefreshCw size={16} />
        </button>
      </div>

      {/* Summary banner */}
      <div className={`p-5 rounded-3xl border-2 ${
        allPass
          ? "bg-emerald-500/5 border-emerald-500/30"
          : "bg-amber-500/5 border-amber-500/30"
      }`}>
        <div className="flex items-center gap-3">
          <div className={`p-3 rounded-2xl ${
            allPass ? "bg-emerald-500/15" : "bg-amber-500/15"
          }`}>
            {allPass
              ? <ShieldCheck size={24} className="text-emerald-600 dark:text-emerald-400" />
              : <AlertCircle size={24} className="text-amber-600 dark:text-amber-400" />}
          </div>
          <div>
            <p className={`text-lg font-black ${allPass ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
              {allPass ? "Fully visible" : `${passing}/${total} checks passing`}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {allPass
                ? "Your profile appears on every public surface."
                : "Fix the failing checks below to increase visibility."}
            </p>
          </div>
        </div>
      </div>

      {/* Checklist */}
      <div className="rounded-3xl border border-border bg-surface p-5 space-y-2">
        <h2 className="text-sm font-black text-muted-foreground uppercase tracking-widest mb-3">
          Visibility Checks
        </h2>
        {results.map(([key, ok]) => (
          <div
            key={key}
            className={`flex items-center gap-3 p-3 rounded-xl ${
              ok ? "bg-emerald-500/5" : "bg-rose-500/5"
            }`}
          >
            <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
              ok ? "bg-emerald-500/20" : "bg-rose-500/20"
            }`}>
              {ok
                ? <Check size={13} className="text-emerald-600 dark:text-emerald-400" />
                : <X size={13} className="text-rose-600 dark:text-rose-400" />}
            </div>
            <span className={`text-sm ${ok ? "text-muted-foreground" : "text-foreground font-bold"}`}>
              {CHECK_LABEL[key] ?? key}
            </span>
          </div>
        ))}
      </div>

      {/* Quick facts */}
      {report.consultant && (
        <div className="rounded-3xl border border-border bg-surface p-5">
          <h2 className="text-sm font-black text-muted-foreground uppercase tracking-widest mb-3">
            Profile Snapshot
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
            <Stat label="Category"      value={report.consultant.category} />
            <Stat label="Rate"          value={`₹${report.consultant.perMinuteRate}/min`} />
            <Stat label="Rating"        value={report.consultant.rating.toFixed(1)} />
            <Stat label="Sparks"        value={report.consultant.sparkScore.toLocaleString()} />
            <Stat label="Services"      value={report.service_count === null ? "Unavailable" : String(report.service_count ?? 0)} />
            <Stat label="Bio length"    value={`${report.consultant.bio_length} chars`} />
            <Stat label="Specialties"   value={String(report.consultant.specialties_count)} />
            <Stat label="Languages"     value={String(report.consultant.languages_count)} />
            <Stat label="Online"        value={report.user?.is_online ? "yes" : "no"} />
          </div>
        </div>
      )}

      {/* Public URLs */}
      <div className="rounded-3xl border border-border bg-surface p-5 space-y-3">
        <h2 className="text-sm font-black text-muted-foreground uppercase tracking-widest mb-3">
          Public URLs
        </h2>
        {report.profile_url && (
          <URLRow label="Public profile" url={report.profile_url} />
        )}
        {report.public_url && (
          <URLRow label="White-label site" url={report.public_url} absolute />
        )}
      </div>

      {/* Guidance */}
      {!allPass && (
        <div className="rounded-3xl border border-amber-500/20 bg-amber-500/5 p-5 space-y-2">
          <p className="text-sm font-bold text-amber-600 dark:text-amber-400 flex items-center gap-2">
            <Sparkles size={14} /> How to fix
          </p>
          <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
            {checks.has_services === false && <li>Tag services on <a href="/admin/consultant/services" className="text-purple-600 dark:text-purple-400 underline">/admin/consultant/services</a></li>}
            {!checks.has_bio && <li>Write a 20+ character bio in <a href="/admin/consultant/settings" className="text-purple-600 dark:text-purple-400 underline">/admin/consultant/settings</a></li>}
            {!checks.has_specialties && <li>Add at least one specialty in settings</li>}
            {!checks.in_public_directory && <li>Your profile must be approved and active to appear in Human Consultants.</li>}
            {!checks.role_is_client_admin && <li>Role promotion pending — try refreshing your session (re-login)</li>}
          </ul>
        </div>
      )}
      {report.service_count === null && <p role="alert">Service tagging status is temporarily unavailable.</p>}
      <p className="text-sm text-muted-foreground">
        {report.can_accept_human_chat ? "Customers can find you in Browse Experts." : "Browse Experts shows eligible consultants with current online availability."}
      </p>
    </motion.div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-3 rounded-xl bg-surface-raised/50">
      <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">{label}</p>
      <p className="text-sm text-foreground font-mono mt-0.5 truncate">{value}</p>
    </div>
  );
}

function URLRow({ label, url, absolute }: { label: string; url: string; absolute?: boolean }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* ignore */ }
  };
  return (
    <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-raised/50">
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-widest text-muted-foreground font-bold">{label}</p>
        <p className="text-xs font-mono text-foreground truncate">{url}</p>
      </div>
      <button onClick={handleCopy} className="p-2 rounded-lg hover:bg-surface-raised text-purple-600 dark:text-purple-400 text-xs font-bold">
        {copied ? "Copied" : "Copy"}
      </button>
      <a href={absolute ? url : url} target="_blank" rel="noopener noreferrer"
         className="p-2 rounded-lg hover:bg-surface-raised text-purple-600 dark:text-purple-400" aria-label="Open">
        <ExternalLink size={13} />
      </a>
    </div>
  );
}
