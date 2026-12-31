import { NextResponse } from "next/server";
import { requireAdminAPI } from "@/lib/auth/api-guard";
import { withErrorHandler } from "@/lib/errors";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async () => {
  const guard = await requireAdminAPI("SUPPORT");
  if (!guard.ok) return guard.response;
  const { admin } = guard;

  const { data, error, count } = await admin
    .from("Report")
    .select("id, reason, status, targetType, targetId, reporterId, createdAt", { count: "exact" })
    .order("createdAt", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({
      tickets: [],
      total: 0,
      source: "unavailable",
    });
  }

  return NextResponse.json({
    tickets: data ?? [],
    total: count ?? 0,
    source: "Report",
  });
});
