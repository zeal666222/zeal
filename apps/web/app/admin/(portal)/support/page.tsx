"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, LifeBuoy, Loader2 } from "lucide-react";

interface TicketRow {
  id: string;
  reason?: string | null;
  status?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  createdAt?: string | null;
}

interface SupportResponse {
  tickets: TicketRow[];
  total: number;
  source?: string;
}

export default function AdminSupportPage() {
  const { data, isLoading, isError, error, refetch } = useQuery<SupportResponse>({
    queryKey: ["admin", "support"],
    queryFn: async () => {
      const res = await fetch("/api/admin/support", { cache: "no-store" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
      }
      return res.json();
    },
  });

  const tickets = data?.tickets ?? [];
  const total = data?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl lg:text-3xl font-black text-foreground flex items-center gap-2">
          <LifeBuoy className="w-6 h-6 text-blue-500" /> Support
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {isLoading ? "Loading support queue…" : `${total.toLocaleString()} report${total === 1 ? "" : "s"} / ticket${total === 1 ? "" : "s"}`}
        </p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--color-primary)]" />
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-rose-500/20 bg-surface p-8 text-center space-y-3">
          <AlertTriangle className="w-7 h-7 mx-auto text-rose-400" />
          <p className="text-sm font-semibold text-foreground">Failed to load support queue</p>
          <p className="text-xs text-muted-foreground">{error instanceof Error ? error.message : "Unknown error"}</p>
          <button
            onClick={() => void refetch()}
            className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface-raised"
          >
            Retry
          </button>
        </div>
      ) : tickets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-12 text-center space-y-2">
          <LifeBuoy className="w-8 h-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-semibold text-foreground">No open support tickets</p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Incoming reports and support requests appear here for review and resolution.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tickets.map((t) => (
                <tr key={t.id} className="hover:bg-surface-raised/40">
                  <td className="px-4 py-3 text-xs font-semibold text-foreground">{t.status || "OPEN"}</td>
                  <td className="px-4 py-3 text-foreground max-w-md truncate">{t.reason || "—"}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {t.targetType || "—"}{t.targetId ? ` · ${t.targetId.slice(0, 8)}…` : ""}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {t.createdAt ? new Date(t.createdAt).toLocaleDateString() : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
