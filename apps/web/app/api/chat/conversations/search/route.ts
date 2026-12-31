import { NextResponse } from "next/server";
import { resolveWorkerAuth } from "@/lib/auth/access-token";
import { fetchChatWorker } from "@/lib/chat/worker";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const auth = await resolveWorkerAuth();
  if (!auth.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!auth.accessToken) {
    return NextResponse.json({ error: "Worker auth failed" }, { status: 503 });
  }

  const url = new URL(req.url);
  const qs = new URLSearchParams();
  qs.set("q", (url.searchParams.get("q") ?? "").trim().slice(0, 200));
  if (url.searchParams.get("archived") === "1") qs.set("archived", "1");
  const rawLimit = Number(url.searchParams.get("limit"));
  const rawOffset = Number(url.searchParams.get("offset"));
  qs.set("limit", String(Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.trunc(rawLimit), 100) : 20));
  qs.set("offset", String(Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.trunc(rawOffset) : 0));

  const workerRes = await fetchChatWorker(`/api/conversations/search?${qs.toString()}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${auth.accessToken}` },
  });
  if (!workerRes.ok) {
    const text = await workerRes.text().catch(() => "");
    return NextResponse.json({ error: text || "Search failed" }, { status: workerRes.status });
  }
  const data = await workerRes.json().catch(() => null);
  if (!Array.isArray(data?.conversations)) {
    return NextResponse.json({ error: "Invalid search response" }, { status: 502 });
  }
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
