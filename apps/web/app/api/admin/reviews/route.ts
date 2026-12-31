import { NextResponse } from "next/server";
import { requireAdminAPI } from "@/lib/auth/api-guard";
import { withErrorHandler } from "@/lib/errors";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async (req: Request) => {
  const guard = await requireAdminAPI("SUPPORT");
  if (!guard.ok) return guard.response;
  const { admin } = guard;

  const url = new URL(req.url);
  const limit = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "50", 10), 1), 100);

  const { data, error, count } = await admin
    .from("Review")
    .select("id, consultantId, userId, rating, comment, createdAt", { count: "exact" })
    .order("createdAt", { ascending: false })
    .limit(limit);

  if (error) {
    return NextResponse.json({
      reviews: [],
      total: 0,
      source: "unavailable",
    });
  }

  return NextResponse.json({
    reviews: data ?? [],
    total: count ?? 0,
  });
});
