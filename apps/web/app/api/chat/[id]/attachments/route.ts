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

  const workerRes = await fetchChatWorker(`/api/conversations/${id}/attachments`, {
    method: "GET",
    headers: { Authorization: `Bearer ${auth.accessToken}` },
  });
  const data = await workerRes.json().catch(() => ({ attachments: [] }));
  return NextResponse.json(data, {
    status: workerRes.status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isAiConversationId(id) || !isChatRoomUuid(id.slice(3))) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }
  const auth = await resolveWorkerAuth();
  if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!auth.accessToken) return NextResponse.json({ error: "Worker auth failed" }, { status: 503 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data" }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing file field" }, { status: 400 });
  }

  const forward = new FormData();
  forward.set("file", file, file.name);

  const workerRes = await fetchChatWorker(`/api/conversations/${id}/attachments`, {
    method: "POST",
    headers: { Authorization: `Bearer ${auth.accessToken}` },
    body: forward,
  });
  const data = await workerRes.json().catch(() => ({ error: "Upload failed" }));
  return NextResponse.json(data, {
    status: workerRes.status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
