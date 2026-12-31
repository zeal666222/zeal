"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Grid3X3, Loader2 } from "lucide-react";

interface CategoryRow {
  name: string;
  aiCount: number;
  humanCount: number;
  activeCount: number;
}

interface ServicesResponse {
  categories: CategoryRow[];
  totalAi: number;
  totalHuman: number;
}

export default function AdminServicesPage() {
  const { data, isLoading, isError, error, refetch } = useQuery<ServicesResponse>({
    queryKey: ["admin", "services"],
    queryFn: async () => {
      const res = await fetch("/api/admin/services", { cache: "no-store" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
      }
      return res.json();
    },
  });

  const categories = data?.categories ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl lg:text-3xl font-black text-foreground flex items-center gap-2">
          <Grid3X3 className="w-6 h-6 text-[var(--color-primary)]" /> Services &amp; Categories
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {isLoading
            ? "Loading live categories…"
            : `${categories.length} active categor${categories.length === 1 ? "y" : "ies"} · ${data?.totalAi ?? 0} AI consultants · ${data?.totalHuman ?? 0} human consultants`}
        </p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--color-primary)]" />
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-rose-500/20 bg-surface p-8 text-center space-y-3">
          <AlertTriangle className="w-7 h-7 mx-auto text-rose-400" />
          <p className="text-sm font-semibold text-foreground">Failed to load categories</p>
          <p className="text-xs text-muted-foreground">{error instanceof Error ? error.message : "Unknown error"}</p>
          <button
            onClick={() => void refetch()}
            className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface-raised"
          >
            Retry
          </button>
        </div>
      ) : categories.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-12 text-center space-y-2">
          <Grid3X3 className="w-8 h-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-semibold text-foreground">No categories found</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">AI Consultants</th>
                <th className="px-4 py-3 text-right">Human Consultants</th>
                <th className="px-4 py-3 text-right">Active / Verified</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {categories.map((cat) => (
                <tr key={cat.name} className="hover:bg-surface-raised/40">
                  <td className="px-4 py-3 font-medium text-foreground">{cat.name}</td>
                  <td className="px-4 py-3 text-right font-mono text-muted-foreground">{cat.aiCount}</td>
                  <td className="px-4 py-3 text-right font-mono text-muted-foreground">{cat.humanCount}</td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-500">{cat.activeCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
