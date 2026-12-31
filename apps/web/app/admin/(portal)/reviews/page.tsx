"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Star } from "lucide-react";

interface ReviewRow {
  id: string;
  consultantId?: string | null;
  userId?: string | null;
  rating?: number | null;
  comment?: string | null;
  createdAt?: string | null;
}

interface ReviewsResponse {
  reviews: ReviewRow[];
  total: number;
}

export default function AdminReviewsPage() {
  const { data, isLoading, isError, error, refetch } = useQuery<ReviewsResponse>({
    queryKey: ["admin", "reviews"],
    queryFn: async () => {
      const res = await fetch("/api/admin/reviews", { cache: "no-store" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
      }
      return res.json();
    },
  });

  const reviews = data?.reviews ?? [];
  const total = data?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl lg:text-3xl font-black text-foreground flex items-center gap-2">
          <Star className="w-6 h-6 text-amber-500" /> Reviews
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {isLoading ? "Loading reviews…" : `${total.toLocaleString()} review${total === 1 ? "" : "s"} recorded`}
        </p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--color-primary)]" />
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-rose-500/20 bg-surface p-8 text-center space-y-3">
          <AlertTriangle className="w-7 h-7 mx-auto text-rose-400" />
          <p className="text-sm font-semibold text-foreground">Failed to load reviews</p>
          <p className="text-xs text-muted-foreground">{error instanceof Error ? error.message : "Unknown error"}</p>
          <button
            onClick={() => void refetch()}
            className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface-raised"
          >
            Retry
          </button>
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-12 text-center space-y-2">
          <Star className="w-8 h-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-semibold text-foreground">No reviews yet</p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Customer ratings and consultant replies appear here as completed bookings receive feedback.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">Rating</th>
                <th className="px-4 py-3">Comment</th>
                <th className="px-4 py-3">Consultant</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {reviews.map((r) => (
                <tr key={r.id} className="hover:bg-surface-raised/40">
                  <td className="px-4 py-3 font-mono font-bold text-amber-500">
                    {typeof r.rating === "number" ? `★ ${r.rating.toFixed(1)}` : "—"}
                  </td>
                  <td className="px-4 py-3 text-foreground max-w-md truncate">{r.comment || "—"}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                    {r.consultantId ? `${r.consultantId.slice(0, 8)}…` : "—"}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {r.createdAt ? new Date(r.createdAt).toLocaleDateString() : "—"}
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
