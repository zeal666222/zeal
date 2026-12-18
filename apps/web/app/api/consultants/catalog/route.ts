// ZEAL_FIX_PHASE2_CATALOG
import { createAdminClient } from "@zeal/database/server";
import { redis } from "@/lib/cache";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const CACHE_KEY = "zeal:catalog:v2";
const CACHE_TTL_S = 300;

interface CatalogResult {
  body: string;
  cacheable: boolean;
}

let pendingCatalog: Promise<CatalogResult> | undefined;

async function loadCatalog(): Promise<CatalogResult> {
  const admin = createAdminClient();

  const [cats, svcs] = await Promise.all([
    admin
      .from("Category")
      .select("id, name, display_name, icon, sort_order")
      .eq("is_active", true)
      .order("sort_order", { ascending: true }),
    admin
      .from("Service")
      .select("id, name, slug, parent_category")
      .eq("is_active", true)
      .order("name", { ascending: true }),
  ]);

  const body = JSON.stringify({
    categories: cats.data ?? [],
    services: svcs.data ?? [],
  });
  const cacheable = !cats.error && !svcs.error;
  if (cacheable) {
    await redis.setex(CACHE_KEY, CACHE_TTL_S, { body }).catch(() => null);
  }
  return { body, cacheable };
}

export async function GET() {
  const cached = await redis.get<{ body: string }>(CACHE_KEY).catch(() => null);
  const result = cached
    ? { body: cached.body, cacheable: true }
    : await (pendingCatalog ??= loadCatalog().finally(() => { pendingCatalog = undefined; }));

  return new Response(result.body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": result.cacheable ? "public, s-maxage=300, stale-while-revalidate=600" : "no-store",
      "X-Cache": cached ? "HIT" : "MISS",
    },
  });
}
