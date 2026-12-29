import { NextResponse } from "next/server";
import { resolveWorkerAuth } from "@/lib/auth/access-token";
import { fetchChatWorker, isAiConversationId } from "@/lib/chat/worker";
import { isChatRoomUuid } from "@/lib/chat/read-rpc";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; messageId: string }> },
) {
  const { id: conversationId, messageId } = await params;

  if (!isAiConversationId(conversationId) || !isChatRoomUuid(conversationId.slice(3))) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }
  if (!messageId || !/^[A-Za-z0-9_-]{1,128}$/.test(messageId)) {
    return NextResponse.json({ error: "Invalid message ID" }, { status: 400 });
  }

  const auth = await resolveWorkerAuth();
  if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!auth.accessToken) {
    return NextResponse.json({ error: "Worker auth failed" }, { status: 503 });
  }

  let body: { reason?: unknown } = {};
  try {
    const text = await req.text();
    if (text.trim()) body = JSON.parse(text) as { reason?: unknown };
  } catch {
    // Default undo semantics
  }

  const workerRes = await fetchChatWorker(
    `/api/conversations/${conversationId}/messages/${encodeURIComponent(messageId)}/restore`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body.reason === "regeneration" ? { reason: "regeneration" } : {}),
    },
  );
  if (!workerRes.ok) {
    const text = await workerRes.text().catch(() => "");
    return NextResponse.json({ error: text || "Could not restore message" }, { status: workerRes.status });
  }
  const data = await workerRes.json().catch(() => ({ success: true }));
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
