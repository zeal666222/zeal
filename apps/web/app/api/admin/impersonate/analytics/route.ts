import { NextResponse } from "next/server";
import { requireAdminAPI } from "@/lib/auth/api-guard";
import { withErrorHandler } from "@/lib/errors";

export const dynamic = "force-dynamic";

interface SessionRow {
  admin_id: string;
  target_type: string;
  mode?: string | null;
  status: string;
  created_at: string;
  ended_at?: string | null;
}

export const GET = withErrorHandler(async () => {
  const guard = await requireAdminAPI("SUPER_ADMIN");
  if (!guard.ok) return guard.response;
  const { admin } = guard;

  const { data, error } = await admin
    .from("ImpersonationSession")
    .select("admin_id, target_type, mode, status, created_at, ended_at")
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    return NextResponse.json(
      {
        totalSessions: 0,
        activeCount: 0,
        stoppedCount: 0,
        expiredCount: 0,
        revokedCount: 0,
        avgDurationSec: 0,
        byType: { user: 0, consultant: 0, ai: 0 },
        byMode: { readonly: 0, full: 0 },
        topAdmins: [],
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const rows = (data ?? []) as SessionRow[];
  const byType: Record<string, number> = { user: 0, consultant: 0, ai: 0 };
  const byMode: Record<string, number> = { readonly: 0, full: 0 };
  const adminCounts = new Map<string, number>();

  let activeCount = 0;
  let stoppedCount = 0;
  let expiredCount = 0;
  let revokedCount = 0;
  let durationSumSec = 0;
  let durationSamples = 0;

  for (const r of rows) {
    if (r.status === "active") activeCount++;
    else if (r.status === "stopped") stoppedCount++;
    else if (r.status === "expired") expiredCount++;
    else if (r.status === "revoked") revokedCount++;

    byType[r.target_type] = (byType[r.target_type] ?? 0) + 1;
    const mode = r.mode === "full" ? "full" : "readonly";
    byMode[mode] = (byMode[mode] ?? 0) + 1;
    adminCounts.set(r.admin_id, (adminCounts.get(r.admin_id) ?? 0) + 1);

    if (r.ended_at) {
      const dur = (new Date(r.ended_at).getTime() - new Date(r.created_at).getTime()) / 1000;
      if (Number.isFinite(dur) && dur >= 0) {
        durationSumSec += dur;
        durationSamples++;
      }
    }
  }

  const topAdmins = [...adminCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([adminId, count]) => ({ adminId, count }));

  return NextResponse.json(
    {
      totalSessions: rows.length,
      activeCount,
      stoppedCount,
      expiredCount,
      revokedCount,
      avgDurationSec: durationSamples > 0 ? Math.round(durationSumSec / durationSamples) : 0,
      byType,
      byMode,
      topAdmins,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
