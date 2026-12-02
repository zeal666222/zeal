"use client";
// ═══════════════════════════════════════════════════════════════════════════════
// Admin Live Sessions — realtime monitor of ongoing billed sessions
// ═══════════════════════════════════════════════════════════════════════════════

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/providers/SupabaseAuthProvider";
import { motion } from "framer-motion";
import { Clock, IndianRupee, Loader2, Radio, Sparkles, User } from "lucide-react";

interface LiveSession {
  id: string;
  userId: string;
  userName: string | null;
  consultantId: string | null;
  consultantName: string | null;
  isAI: boolean;
  startTime: string;
  durationSeconds: number;
  amount: number;
  rate: number;
}

function Kpi({ label, value, accent }: { label: string; value: string | number; accent: string }) {
  return (
    <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
      <p className="text-[10px] font-black uppercase tracking-widest text-[var(--color-muted-foreground)]">{label}</p>
      <p className={"text-2xl font-black font-mono mt-1 " + accent}>{value}</p>
    </div>
  );
}

export default function LiveSessionsPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { data: items = [], isLoading, error: queryError, refetch } = useQuery({
    queryKey: ["admin", "live-sessions", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async ({ signal }): Promise<LiveSession[]> => {
      const response = await fetch("/api/admin/sessions/live", { cache: "no-store", signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json() as { items?: LiveSession[] };
      return data.items ?? [];
    },
    refetchInterval: 15_000,
    refetchIntervalInBackground: true,
  });
  const loading = authLoading || isLoading;
  const error = queryError?.message ?? (!authLoading && !user ? "Please sign in again." : null);

  const totalLive = items.length;
  const totalBurn = items.reduce((s, it) => s + it.rate, 0);
  const totalAccrued = items.reduce((s, it) => s + (it.durationSeconds / 60) * it.rate, 0);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
      <div>
        <h1 className="text-2xl lg:text-3xl font-black text-[var(--color-foreground)] flex items-center gap-2">
          <Radio className="w-6 h-6 text-emerald-500 animate-pulse" /> Live Sessions
        </h1>
        <p className="text-sm text-[var(--color-muted-foreground)] mt-1">
          Realtime monitor of ongoing billed sessions · refresh every 15s
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Kpi label="Live Now"  value={totalLive} accent="text-emerald-500" />
        <Kpi label="Burn Rate" value={`₹${totalBurn.toFixed(0)}/min`} accent="text-[var(--color-primary)]" />
        <Kpi label="Accrued"   value={`₹${totalAccrued.toFixed(0)}`} accent="text-amber-500" />
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
        </div>
      ) : error ? (
        <div className="text-center py-16 text-rose-500">
          {error}
          <button onClick={() => void refetch()} className="ml-2 underline">Retry</button>
        </div>
      ) : items.length === 0 ? (
        <div className="text-center py-16 border-2 border-dashed border-[var(--color-border)] rounded-3xl">
          <Radio className="w-12 h-12 text-[var(--color-muted-foreground)] mx-auto mb-4" />
          <p className="text-[var(--color-muted-foreground)]">No live sessions right now</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((s) => {
            const elapsedMin = Math.floor(s.durationSeconds / 60);
            const accrued = (s.durationSeconds / 60) * s.rate;
            return (
              <div key={s.id} className="p-4 rounded-2xl border border-emerald-500/20 bg-[var(--color-surface)]">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center shrink-0">
                      {s.isAI ? <Sparkles size={16} className="text-emerald-500" /> : <User size={16} className="text-emerald-500" />}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-[var(--color-foreground)] text-sm truncate">
                        {s.userName ?? "User"} → {s.consultantName ?? "AI"}
                      </p>
                      <div className="flex items-center gap-3 mt-1 text-xs text-[var(--color-muted-foreground)]">
                        <span className="flex items-center gap-1"><Clock size={11} /> {elapsedMin} min</span>
                        <span className="flex items-center gap-1 text-[var(--color-primary)] font-mono font-bold">
                          <IndianRupee size={11} /> {s.rate}/min
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-black font-mono text-emerald-500">₹{accrued.toFixed(2)}</p>
                    <p className="text-[10px] uppercase tracking-widest text-[var(--color-muted-foreground)]">accrued</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}
