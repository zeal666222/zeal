import { NextResponse } from "next/server";
import { requireAdminAPI } from "@/lib/auth/api-guard";
import { withErrorHandler } from "@/lib/errors";

export const dynamic = "force-dynamic";

const SOURCE_TYPES = [
  "CHEER",
  "COMMENT_POST",
  "COMMENT_AUTHOR",
  "FOLLOW",
  "PROFILE_VIEW",
  "QUEST",
  "SESSION",
] as const;

export const GET = withErrorHandler(async (req: Request) => {
  const guard = await requireAdminAPI("SUPPORT");
  if (!guard.ok) return guard.response;
  const { admin } = guard;

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId")?.trim() || null;

  let query = admin
    .from("SparkAwardEvent")
    .select("source_type, amount");

  if (userId) {
    query = query.eq("recipient_user_id", userId);
  }

  const { data, error } = await query;

  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") {
      return NextResponse.json(
        { unavailable: true, total: 0, bySource: Object.fromEntries(SOURCE_TYPES.map((t) => [t, 0])) },
        { headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }
    return NextResponse.json({ error: "Failed to load Sparks breakdown" }, { status: 500 });
  }

  const bySource: Record<string, number> = Object.fromEntries(SOURCE_TYPES.map((t) => [t, 0]));
  let total = 0;

  for (const row of (data ?? []) as Array<{ source_type: string; amount: number }>) {
    const amt = Number(row.amount ?? 0);
    total += amt;
    bySource[row.source_type] = (bySource[row.source_type] ?? 0) + amt;
  }

  return NextResponse.json(
    { unavailable: false, userId, total, bySource, eventCount: (data ?? []).length },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
});
