import { NextResponse } from "next/server";
import { resolveWorkerAuth } from "@/lib/auth/access-token";
import { fetchChatWorker, isAiConversationId } from "@/lib/chat/worker";
import { isChatRoomUuid } from "@/lib/chat/read-rpc";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isAiConversationId(id) || !isChatRoomUuid(id.slice(3))) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }
  const auth = await resolveWorkerAuth();
  if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!auth.accessToken) return NextResponse.json({ error: "Worker auth failed" }, { status: 503 });

  const workerRes = await fetchChatWorker(`/api/conversations/${id}/summary`, {
    method: "GET",
    headers: { Authorization: `Bearer ${auth.accessToken}` },
  });
  const data = await workerRes.json().catch(() => ({ summary: null }));
  return NextResponse.json(data, { status: workerRes.status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isAiConversationId(id) || !isChatRoomUuid(id.slice(3))) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }
  const auth = await resolveWorkerAuth();
  if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!auth.accessToken) return NextResponse.json({ error: "Worker auth failed" }, { status: 503 });

  const workerRes = await fetchChatWorker(`/api/conversations/${id}/summary`, {
    method: "POST",
    headers: { Authorization: `Bearer ${auth.accessToken}` },
  });
  const data = await workerRes.json().catch(() => ({ error: "Failed" }));
  return NextResponse.json(data, { status: workerRes.status, headers: { "Cache-Control": "private, no-store" } });
}
