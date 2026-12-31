import {NextResponse} from "next/server";
import {requireAdminAPI} from "@/lib/auth/api-guard";
import {createAdminClient} from "@zeal/database/server";
import {snapshotAi} from "@/lib/monitoring/ai-metrics";
import { fetchChatWorker } from "@/lib/chat/worker";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Live operations snapshot for /admin/operations: AI engine metrics from the
// in-process ring buffer, a direct database probe, the chat worker's health
// endpoint, and the newest admin-audit entries as the ops activity feed.
export async function GET() {
  const guard = await requireAdminAPI("SUPER_ADMIN");
  if (!guard.ok) return guard.response;
  const t0 = Date.now();

  // ─── Database probe ─────────────────────────────────────────────────────
  const dbStart = Date.now();
  let db: { status: "ok" | "down"; latencyMs: number; error?: string };
  try {
    const probe = createAdminClient();
    const {error} = await probe.from("User").select("id", {count: "exact", head: true}).limit(1);
    db = error
      ? {status: "down", latencyMs: Date.now() - dbStart, error: error.message}
      : {status: "ok", latencyMs: Date.now() - dbStart};
  } catch (err) {
    db = {
      status: "down",
      latencyMs: Date.now() - dbStart,
      error: err instanceof Error ? err.message : "probe failed",
    };
  }

  // ─── Chat worker probe ──────────────────────────────────────────────────
  // fetchChatWorker() resolves CHAT_WORKER_URL or the default production origin
  // (https://zeal-chat.zeal666-app.workers.dev). Always probe /api/health.
  let worker: {
    configured: boolean;
    status: "ok" | "down" | "unconfigured";
    latencyMs: number;
    error?: string;
    detail?: unknown;
  };
  const wStart = Date.now();
  try {
    const res = await fetchChatWorker("/api/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    let detail: unknown;
    try { detail = await res.json(); } catch { /* non-JSON health is fine */ }
    worker = {
      configured: true,
      status: res.ok ? "ok" : "down",
      latencyMs: Date.now() - wStart,
      detail,
    };
  } catch (err) {
    worker = {
      configured: true,
      status: "down",
      latencyMs: Date.now() - wStart,
      error: err instanceof Error ? err.message : "worker unreachable",
    };
  }

  // ─── Recent admin audit entries (ops feed) ──────────────────────────────
  const {data: audit} = await guard.admin
    .from("AdminAuditLog")
    .select("id, action_name, actor_email, actor_role, target_type, target_id, success, created_at")
    .order("created_at", {ascending: false})
    .limit(20);

  // ─── Persistent AI usage telemetry (last 24h) ───────────────────────────
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { data: metricRows, error: metricErr } = await guard.admin
    .from("AIUsageMetric")
    .select('provider, "consultantId", "ttftMs", "totalMs", "tpotMs", "cacheHit", "isError"')
    .gte("createdAt", since)
    .order("createdAt", { ascending: false })
    .limit(1000);

  let ai = snapshotAi();
  if (!metricErr && Array.isArray(metricRows) && metricRows.length > 0) {
    const pct = (arr: number[], p: number) => {
      if (arr.length === 0) return 0;
      const sorted = [...arr].sort((a, b) => a - b);
      const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
      return sorted[idx] ?? 0;
    };
    const rows = metricRows as Array<{
      provider?: string | null;
      consultantId?: string | null;
      ttftMs?: number | null;
      totalMs?: number | null;
      tpotMs?: number | null;
      cacheHit?: boolean | null;
      isError?: boolean | null;
    }>;
    const ttfts = rows.map((r) => Number(r.ttftMs ?? 0));
    const tpots = rows.map((r) => Number(r.tpotMs ?? 0));
    const totals = rows.map((r) => Number(r.totalMs ?? 0));
    const errorCount = rows.filter((r) => r.isError).length;
    const cacheCount = rows.filter((r) => r.cacheHit).length;

    const byProvider: Record<string, { samples: number; ttftP95: number; errorRate: number }> = {};
    const providerBuckets = new Map<string, typeof rows>();
    for (const r of rows) {
      const key = r.provider || "unknown";
      const list = providerBuckets.get(key) ?? [];
      list.push(r);
      providerBuckets.set(key, list);
    }
    for (const [k, list] of providerBuckets.entries()) {
      byProvider[k] = {
        samples: list.length,
        ttftP95: pct(list.map((x) => Number(x.ttftMs ?? 0)), 95),
        errorRate: list.filter((x) => x.isError).length / list.length,
      };
    }

    const byConsultant: Record<string, { samples: number; ttftP95?: number; errorRate?: number }> = {};
    const consBuckets = new Map<string, typeof rows>();
    for (const r of rows) {
      const key = r.consultantId || "unknown";
      const list = consBuckets.get(key) ?? [];
      list.push(r);
      consBuckets.set(key, list);
    }
    for (const [k, list] of consBuckets.entries()) {
      byConsultant[k] = {
        samples: list.length,
        ttftP95: pct(list.map((x) => Number(x.ttftMs ?? 0)), 95),
        errorRate: list.filter((x) => x.isError).length / list.length,
      };
    }

    ai = {
      samples: rows.length,
      ttft: { p50: pct(ttfts, 50), p95: pct(ttfts, 95), p99: pct(ttfts, 99), max: pct(ttfts, 100) },
      tpot: { p50: pct(tpots, 50), p95: pct(tpots, 95) },
      total: { p50: pct(totals, 50), p95: pct(totals, 95), p99: pct(totals, 99) },
      errorRate: errorCount / rows.length,
      cacheHitRate: cacheCount / rows.length,
      byProvider,
      byConsultant,
    };
  }

  return NextResponse.json(
    {
      ts: new Date().toISOString(),
      tookMs: Date.now() - t0,
      ai,
      db,
      worker,
      audit: audit ?? [],
    },
    {headers: {"Cache-Control": "no-store"}},
  );
}
