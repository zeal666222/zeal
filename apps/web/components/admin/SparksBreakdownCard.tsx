"use client";

import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";

interface BreakdownResponse {
  unavailable: boolean;
  total: number;
  eventCount?: number;
  bySource: Record<string, number>;
}

const LABELS: Record<string, string> = {
  CHEER: "Cheers",
  COMMENT_POST: "Post Comments",
  COMMENT_AUTHOR: "Commenter",
  FOLLOW: "Follows",
  PROFILE_VIEW: "Profile Views",
  QUEST: "Quests",
  SESSION: "Sessions",
};

export function SparksBreakdownCard() {
  const { data, isLoading, isError } = useQuery<BreakdownResponse>({
    queryKey: ["admin", "sparks", "breakdown"],
    queryFn: async () => {
      const res = await fetch("/api/admin/sparks/breakdown", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load Sparks breakdown");
      return res.json() as Promise<BreakdownResponse>;
    },
    staleTime: 60_000,
  });

  return (
    <div className="bg-surface border border-border rounded-2xl p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-400" />
          <h2 className="text-sm font-bold text-foreground">Sparks Breakdown</h2>
        </div>
        {!isLoading && !isError && data && !data.unavailable && (
          <span className="text-xs font-bold text-muted-foreground tabular-nums">
            {data.total.toLocaleString("en-IN")} total · {data.eventCount ?? 0} events
          </span>
        )}
      </div>

      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading Sparks breakdown…</p>
      ) : isError ? (
        <p className="text-xs text-rose-400">Could not load Sparks breakdown.</p>
      ) : data?.unavailable ? (
        <p className="text-xs text-muted-foreground">
          Sparks ledger table not yet applied in this database. Run migration{" "}
          <code className="text-[11px] bg-surface-raised px-1 py-0.5 rounded">
            20270102000200_sparks_award_ledger_idempotency.sql
          </code>{" "}
          to enable event-level tracking.
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {Object.entries(LABELS).map(([key, label]) => (
            <div key={key} className="rounded-xl bg-surface-raised border border-border px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground truncate">{label}</p>
              <p className="text-base font-black text-foreground tabular-nums mt-0.5">
                {(data?.bySource?.[key] ?? 0).toLocaleString("en-IN")}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
