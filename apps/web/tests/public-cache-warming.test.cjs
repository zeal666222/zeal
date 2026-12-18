const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { ModuleKind, ScriptTarget, transpileModule } = require("typescript");

function load(file, imports = {}, globals = {}) {
  const exports = {};
  const source = readFileSync(resolve(__dirname, "..", file), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, { exports, Response, URL, AbortSignal, ...globals, require: (key) => imports[key] });
  return exports;
}

test("service counts return the same JSON after the first cache fill", async () => {
  let reads = 0;
  const { GET } = load("app/api/services/counts/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/cache": load("lib/cache.ts"),
    "@/lib/services/slug": { CATEGORY_ID_TO_NAME: { astrology: "Astrology" } },
    "@zeal/database/server": { createServerClientFromCookies: async () => ({ async rpc() {
      reads++;
      return { data: [{ categoryId: "astrology", count: 3, onlineCount: 1 }] };
    } }) },
  });
  const cold = await GET();
  const warm = await GET();
  assert.equal(cold.headers.get("X-Cache"), "MISS");
  assert.equal(warm.headers.get("X-Cache"), "HIT");
  assert.deepEqual(await cold.json(), { categories: [{ id: "astrology", name: "Astrology", count: 3, onlineCount: 1 }] });
  assert.deepEqual(await warm.json(), { categories: [{ id: "astrology", name: "Astrology", count: 3, onlineCount: 1 }] });
  assert.equal(reads, 1);
});

test("startup warming uses the server URL and reports failed or uncacheable responses", async () => {
  const { redis } = load("lib/cache.ts");
  const env = { NEXT_PUBLIC_SITE_URL: "https://public.example", ZEAL_CACHE_WARM_URL: "http://127.0.0.1:4324/web/" };
  const requests = [];
  let failing = true;
  const { warmHotCaches } = load("lib/ai/cache-warm.ts", { "@/lib/cache": { redis } }, {
    process: { env },
    async fetch(url, options) {
      requests.push(url.href);
      assert.equal(options.redirect, "manual");
      if (failing && url.pathname.endsWith("catalog")) return new Response(null, { status: 404 });
      if (failing && url.pathname.endsWith("counts")) return new Response("{}", { headers: { "Cache-Control": "no-store" } });
      return Response.json({});
    },
  });
  const partial = await warmHotCaches();
  assert.deepEqual(requests, ["zeal/categories", "consultants/catalog", "services/counts"].map((path) => env.ZEAL_CACHE_WARM_URL + "api/" + path));
  assert.deepEqual(Array.from(partial.skipped, ({ reason }) => reason).sort(), ["HTTP 404", "response is not cacheable"]);
  assert.equal(await redis.get("zeal:cache:warm:at"), null);

  failing = false;
  assert.equal((await warmHotCaches()).warmed.length, 3);
  assert.ok(await redis.get("zeal:cache:warm:at"));
  delete env.ZEAL_CACHE_WARM_URL;
  assert.equal((await warmHotCaches()).skipped[0].reason, "no server warm-up URL configured");
  assert.equal(requests.length, 6);
});

test("startup warming aborts stalled requests after five seconds without marking success", { timeout: 12_000 }, async (t) => {
  // Node's AbortSignal timeout is unref'ed, unlike a real pending HTTP request.
  const keepAlive = setTimeout(() => {}, 10_000);
  t.after(() => clearTimeout(keepAlive));
  const { redis } = load("lib/cache.ts");
  const abortNames = [];
  const { warmHotCaches } = load("lib/ai/cache-warm.ts", { "@/lib/cache": { redis } }, {
    process: { env: { ZEAL_CACHE_WARM_URL: "http://127.0.0.1:4324" } },
    fetch(_url, { signal }) {
      return new Promise((_, reject) => {
        signal.addEventListener("abort", () => {
          abortNames.push(signal.reason.name);
          reject(signal.reason);
        }, { once: true });
      });
    },
  });

  const result = await warmHotCaches();
  assert.ok(result.totalMs >= 4900, `aborted after ${result.totalMs} ms`);
  assert.equal(result.warmed.length, 0);
  assert.equal(result.skipped.length, 3);
  assert.deepEqual(abortNames, Array(3).fill("TimeoutError"));
  assert.equal(await redis.get("zeal:cache:warm:at"), null);
});
