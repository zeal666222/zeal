import { redis } from "@/lib/cache";

interface WarmResult {
  warmed: string[];
  skipped: Array<{ key: string; reason: string }>;
  totalMs: number;
}

// The stats endpoint is no-store and has no cache to prime.
const targets = [
  { key: "zeal:categories", path: "api/zeal/categories" },
  { key: "consultants:catalog", path: "api/consultants/catalog" },
  { key: "services:counts", path: "api/services/counts" },
];

export async function warmHotCaches(): Promise<WarmResult> {
  const start = Date.now();
  const result: WarmResult = { warmed: [], skipped: [], totalMs: 0 };
  const configured = process.env.ZEAL_CACHE_WARM_URL?.trim()
    || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined);
  if (!configured) {
    result.skipped.push({ key: "*", reason: "no server warm-up URL configured" });
    return result;
  }

  const base = URL.canParse(configured) ? new URL(configured) : null;
  if (!base || !["http:", "https:"].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
    result.skipped.push({ key: "*", reason: "invalid server warm-up URL" });
    return result;
  }
  base.pathname = base.pathname.replace(/\/+$/, "") + "/";

  await Promise.all(targets.map(async ({ key, path }) => {
    try {
      const response = await fetch(new URL(path, base), {
        headers: { "x-warm": "1" },
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok || /\bno-store\b/i.test(response.headers.get("cache-control") ?? "")) {
        await response.body?.cancel();
        result.skipped.push({ key, reason: response.ok ? "response is not cacheable" : `HTTP ${response.status}` });
        return;
      }
      await response.arrayBuffer();
      result.warmed.push(key);
    } catch (error) {
      result.skipped.push({ key, reason: error instanceof Error ? error.message : String(error) });
    }
  }));

  if (result.warmed.length === targets.length) {
    await redis.setex("zeal:cache:warm:at", 24 * 3600, String(Date.now())).catch(() => null);
  }
  result.totalMs = Date.now() - start;
  return result;
}
