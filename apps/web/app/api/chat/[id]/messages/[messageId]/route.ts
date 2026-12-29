import { NextResponse } from "next/server";
import { resolveWorkerAuth } from "@/lib/auth/access-token";
import { fetchChatWorker, isAiConversationId } from "@/lib/chat/worker";
import { isChatRoomUuid } from "@/lib/chat/read-rpc";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function DELETE(
  _req: Request,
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

  const workerRes = await fetchChatWorker(
    `/api/conversations/${conversationId}/messages/${encodeURIComponent(messageId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    },
  );
  if (!workerRes.ok) {
    const text = await workerRes.text().catch(() => "");
    return NextResponse.json({ error: text || "Could not delete message" }, { status: workerRes.status });
  }
  const data = await workerRes.json().catch(() => ({ success: true }));
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PATCH(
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

  let body: { content?: unknown } = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (typeof body.content !== "string" || !body.content.trim() || body.content.trim().length > 8000) {
    return NextResponse.json({ error: "Content must be 1–8000 characters" }, { status: 422 });
  }

  const auth = await resolveWorkerAuth();
  if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!auth.accessToken) {
    return NextResponse.json({ error: "Worker auth failed" }, { status: 503 });
  }

  const workerRes = await fetchChatWorker(
    `/api/conversations/${conversationId}/messages/${encodeURIComponent(messageId)}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ content: body.content.trim() }),
    },
  );
  if (!workerRes.ok) {
    const text = await workerRes.text().catch(() => "");
    return NextResponse.json({ error: text || "Could not edit message" }, { status: workerRes.status });
  }
  const data = await workerRes.json().catch(() => ({ success: true }));
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
