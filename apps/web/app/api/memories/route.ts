import { NextResponse } from "next/server";
import { resolveWorkerAuth } from "@/lib/auth/access-token";
import { fetchChatWorker } from "@/lib/chat/worker";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const auth = await resolveWorkerAuth();
  if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!auth.accessToken) return NextResponse.json({ error: "Worker auth failed" }, { status: 503 });

  const workerRes = await fetchChatWorker("/api/memories", {
    method: "GET",
    headers: { Authorization: `Bearer ${auth.accessToken}` },
  });
  const data = await workerRes.json().catch(() => ({ memories: [], enabled: true }));
  return NextResponse.json(data, { status: workerRes.status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request) {
  const auth = await resolveWorkerAuth();
  if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!auth.accessToken) return NextResponse.json({ error: "Worker auth failed" }, { status: 503 });

  let body: { content?: unknown } = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const workerRes = await fetchChatWorker("/api/memories", {
    method: "POST",
    headers: { Authorization: `Bearer ${auth.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ content: body.content }),
  });
  const data = await workerRes.json().catch(() => ({ error: "Failed" }));
  return NextResponse.json(data, { status: workerRes.status, headers: { "Cache-Control": "private, no-store" } });
}
