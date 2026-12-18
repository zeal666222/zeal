const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const test = require("node:test");
const { runInNewContext } = require("node:vm");
const { ModuleKind, ScriptTarget, transpileModule } = require("typescript");

function load(path, imports = {}) {
  const exports = {};
  const { outputText } = transpileModule(readFileSync(resolve(__dirname, "..", path), "utf8"), {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, { exports, Response, require: (name) => imports[name] });
  return exports;
}

function catalogFixture(failFirst = false) {
  const reads = [];
  const category = { id: "category", name: "Astrology" };
  const service = { id: "service", name: "Vedic astrology" };
  const { GET } = load("app/api/consultants/catalog/route.ts", {
    "@/lib/cache": load("lib/cache.ts"),
    "@zeal/database/server": {
      createAdminClient: () => ({
        from(table) {
          return {
            select() { return this; },
            eq() { return this; },
            async order() {
              reads.push(table);
              if (failFirst && reads.length === 1) return { data: null, error: { message: "Unavailable" } };
              return { data: [table === "Category" ? category : service], error: null };
            },
          };
        },
      }),
    },
  });
  return { GET, reads, expected: { categories: [category], services: [service] } };
}

test("cold requests share a catalog read and warm requests return the same JSON", async () => {
  const { GET, reads, expected } = catalogFixture();
  const responses = await Promise.all(Array.from({ length: 12 }, () => GET()));
  for (const response of responses) {
    assert.equal(response.headers.get("X-Cache"), "MISS");
    assert.deepEqual(await response.json(), expected);
  }
  const cached = await GET();
  assert.equal(cached.headers.get("X-Cache"), "HIT");
  assert.deepEqual(await cached.json(), expected);
  assert.deepEqual(reads, ["Category", "Service"]);
});

test("a partial outage preserves the fallback shape without caching it", async () => {
  const { GET, reads, expected } = catalogFixture(true);
  const failure = await GET();
  assert.equal(failure.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await failure.json(), { categories: [], services: expected.services });
  const retry = await GET();
  assert.equal(retry.headers.get("X-Cache"), "MISS");
  assert.deepEqual(await retry.json(), expected);
  assert.deepEqual(reads, ["Category", "Service", "Category", "Service"]);
});
