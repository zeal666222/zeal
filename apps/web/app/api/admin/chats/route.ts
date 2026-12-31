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

  const rawRows = (data ?? []) as Array<Record<string, unknown>>;
  const convIds = rawRows.map((r) => String(r.id ?? "")).filter(Boolean);

  // Resolve participants from ConversationParticipant when Conversation has no direct userId/consultantId.
  const participantsByConv = new Map<string, string[]>();
  if (convIds.length > 0) {
    const { data: parts } = await admin
      .from("ConversationParticipant")
      .select("*")
      .in("conversationId", convIds);
    for (const p of (parts ?? []) as Array<Record<string, unknown>>) {
      const cid = String(p.conversationId ?? p.conversation_id ?? "");
      const uid = String(p.userId ?? p.user_id ?? "");
      if (cid && uid) {
        const list = participantsByConv.get(cid) ?? [];
        if (!list.includes(uid)) list.push(uid);
        participantsByConv.set(cid, list);
      }
    }
  }

  const conversations = rawRows.map((row) => {
    const cid = String(row.id ?? "");
    const parts = participantsByConv.get(cid) ?? [];
    const meta = (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<string, unknown>;
    return {
      id: cid,
      userId:
        typeof row.userId === "string"
          ? row.userId
          : typeof row.user_id === "string"
            ? row.user_id
            : parts[0] ?? null,
      consultantId:
        typeof row.consultantId === "string"
          ? row.consultantId
          : typeof row.consultant_id === "string"
            ? row.consultant_id
            : typeof meta.aiConsultantId === "string"
              ? meta.aiConsultantId
              : parts[1] ?? null,
      updatedAt: (row.updatedAt ?? row.updated_at ?? null) as string | null,
      createdAt: (row.createdAt ?? row.created_at ?? null) as string | null,
    };
  });

  return NextResponse.json({
    conversations,
    total: count ?? 0,
  });
});
