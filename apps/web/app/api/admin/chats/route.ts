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
    .from("Conversation")
    .select("*", { count: "exact" })
    .order("updatedAt", { ascending: false })
    .limit(limit);

  if (error) {
    return NextResponse.json(
      { conversations: [], total: 0, error: error.message },
      { status: 500 },
    );
  }

  const conversations = ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id ?? ""),
    userId: typeof row.userId === "string"
      ? row.userId
      : typeof row.user_id === "string"
        ? row.user_id
        : Array.isArray(row.participantIds) && typeof row.participantIds[0] === "string"
          ? row.participantIds[0]
          : null,
    consultantId: typeof row.consultantId === "string"
      ? row.consultantId
      : typeof row.consultant_id === "string"
        ? row.consultant_id
        : Array.isArray(row.participantIds) && typeof row.participantIds[1] === "string"
          ? row.participantIds[1]
          : null,
    updatedAt: (row.updatedAt ?? row.updated_at ?? null) as string | null,
    createdAt: (row.createdAt ?? row.created_at ?? null) as string | null,
  }));

  return NextResponse.json({
    conversations,
    total: count ?? 0,
  });
});
