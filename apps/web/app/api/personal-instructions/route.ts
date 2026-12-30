import { NextResponse } from "next/server";
import { resolveWorkerAuth } from "@/lib/auth/access-token";
import { fetchChatWorker } from "@/lib/chat/worker";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const auth = await resolveWorkerAuth();
  if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!auth.accessToken) return NextResponse.json({ error: "Worker auth failed" }, { status: 503 });

  const workerRes = await fetchChatWorker("/api/personal-instructions", {
    method: "GET",
    headers: { Authorization: `Bearer ${auth.accessToken}` },
  });
  if (workerRes.status === 404) {
    return NextResponse.json({ instructions: null }, { status: 200, headers: { "Cache-Control": "private, no-store" } });
  }
  const data = await workerRes.json().catch(() => ({ instructions: null }));
  return NextResponse.json(data, { status: workerRes.status, headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(req: Request) {
  const auth = await resolveWorkerAuth();
  if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!auth.accessToken) return NextResponse.json({ error: "Worker auth failed" }, { status: 503 });

  let body: unknown = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const workerRes = await fetchChatWorker("/api/personal-instructions", {
    method: "PUT",
    headers: { Authorization: `Bearer ${auth.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await workerRes.json().catch(() => ({ error: "Failed" }));
  return NextResponse.json(data, { status: workerRes.status, headers: { "Cache-Control": "private, no-store" } });
}
