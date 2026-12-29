import { NextResponse } from "next/server";
import { resolveWorkerAuth } from "@/lib/auth/access-token";
import { fetchChatWorker, isAiConversationId } from "@/lib/chat/worker";
import { isChatRoomUuid } from "@/lib/chat/read-rpc";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; attachmentId: string }> },
) {
  const { id, attachmentId } = await params;
  if (!isAiConversationId(id) || !isChatRoomUuid(id.slice(3)) || !attachmentId) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const auth = await resolveWorkerAuth();
  if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!auth.accessToken) return NextResponse.json({ error: "Worker auth failed" }, { status: 503 });

  const workerRes = await fetchChatWorker(
    `/api/conversations/${id}/attachments/${encodeURIComponent(attachmentId)}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    },
  );
  if (!workerRes.ok) {
    const data = await workerRes.json().catch(() => ({ error: "Not found" }));
    return NextResponse.json(data, {
      status: workerRes.status,
      headers: { "Cache-Control": "private, no-store" },
    });
  }

  return new NextResponse(workerRes.body, {
    status: 200,
    headers: {
      "Content-Type": workerRes.headers.get("Content-Type") ?? "application/octet-stream",
      "Content-Disposition": workerRes.headers.get("Content-Disposition") ?? "attachment",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string; attachmentId: string }> },
) {
  const { id, attachmentId } = await params;
  if (!isAiConversationId(id) || !isChatRoomUuid(id.slice(3)) || !attachmentId) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const auth = await resolveWorkerAuth();
  if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!auth.accessToken) return NextResponse.json({ error: "Worker auth failed" }, { status: 503 });

  const workerRes = await fetchChatWorker(
    `/api/conversations/${id}/attachments/${encodeURIComponent(attachmentId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    },
  );
  const data = await workerRes.json().catch(() => ({ error: "Delete failed" }));
  return NextResponse.json(data, {
    status: workerRes.status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
