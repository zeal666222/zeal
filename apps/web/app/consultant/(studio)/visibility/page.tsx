"use client";

import { useEffect, useState } from "react";
import { Eye, Loader2, RefreshCw } from "lucide-react";

type Report = {
  success?: boolean;
  error?: string;
  consultant?: { status: string; isActive: boolean; isVerified: boolean };
  checks?: Record<string, boolean>;
};

const labels: Record<string, string> = {
  role_is_client_admin: "User role is CLIENT_ADMIN",
  consultant_verified: "Consultant status is VERIFIED",
  consultant_active: "Consultant is active",
  consultant_verified_flag: "Verified flag is set",
  in_directory_mv: "Present in public directory",
  has_services: "At least one service selected",
  has_bio: "Bio is 20+ characters",
  has_specialties: "Specialties configured",
  has_subdomain: "White-label subdomain assigned",
};

export default function VisibilityPage() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/consultant-portal/visibility", { cache: "no-store" });
      const data = await response.json() as Report;
      if (!response.ok || !data.success) throw new Error(data.error ?? `HTTP ${response.status}`);
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load visibility status");
    } finally { setLoading(false); }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-purple-400" /></div>;
  const checks = report?.checks ?? {};
  const passed = Object.values(checks).filter(Boolean).length;
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div><h1 className="text-2xl font-black flex items-center gap-2"><Eye className="text-purple-400" />Visibility</h1><p className="text-sm text-muted-foreground mt-1">Check whether your consultant profile is visible to seekers.</p></div>
        <button onClick={() => void load()} className="p-3 rounded-xl border border-border" aria-label="Refresh visibility"><RefreshCw size={16} /></button>
      </div>
      {error ? <div className="p-4 rounded-xl bg-rose-500/10 text-rose-400">{error}</div> : <>
        <div className="p-5 rounded-2xl border border-border"><p className="text-lg font-bold">{passed}/{Object.keys(checks).length} checks passing</p><p className="text-sm text-muted-foreground">{report?.consultant?.status === "VERIFIED" ? "Your approval status is verified." : "Complete the requirements and wait for approval."}</p></div>
        <div className="rounded-2xl border border-border p-4 space-y-2">{Object.entries(checks).map(([key, ok]) => <div key={key} className={`p-3 rounded-lg ${ok ? "bg-emerald-500/10" : "bg-amber-500/10"}`}>{ok ? "✓" : "!"} {labels[key] ?? key}</div>)}</div>
      </>}
    </div>
  );
}
