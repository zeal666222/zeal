const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");

function loadExploreRoute(createAdminClient) {
  const exports = {};
  const source = readFileSync(resolve(__dirname, "../app/api/explore/consultants/route.ts"), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, {
    exports,
    URL,
    require(name) {
      if (name === "next/server") return require("next/server");
      if (name === "@zeal/database/server") return { createAdminClient };
      throw new Error(`Unexpected dependency: ${name}`);
    },
    console,
  });
  return exports.GET;
}

test("guide search falls back to useful words from a longer query", async () => {
  const calls = [];
  const guides = [
    { id: "guide-1", name: "Tarot guide" },
    { id: "guide-2", name: "Today's guide" },
  ];
  const get = loadExploreRoute(() => ({
    async rpc(_name, { p_filters }) {
      calls.push(p_filters.q);
      if (p_filters.q === "I want a tarot reading today") {
        return { data: { consultants: [], total: 0 }, error: null };
      }
      if (p_filters.q === "Find a tarot guide") {
        return { data: { consultants: [], total: 0 }, error: null };
      }
      if (p_filters.q === "tarot") {
        return { data: { consultants: [guides[0]], total: 1 }, error: null };
      }
      if (p_filters.q === "reading") {
        return { data: { consultants: [guides[0], guides[1]], total: 2 }, error: null };
      }
      return { data: { consultants: [], total: 0 }, error: null };
    },
  }));

  const response = await get(new Request(
    "https://zeal.test/api/explore/consultants?q=I%20want%20a%20tarot%20reading%20today&limit=1",
  ));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.total, 2);
  assert.deepEqual(result.consultants.map((guide) => guide.id), ["guide-1"]);
  assert.deepEqual(calls, ["I want a tarot reading today", "tarot", "reading", "today"]);

  calls.length = 0;
  const shortResponse = await get(new Request(
    "https://zeal.test/api/explore/consultants?q=Find%20a%20tarot%20guide",
  ));
  const shortResult = await shortResponse.json();
  assert.equal(shortResponse.status, 200);
  assert.deepEqual(shortResult.consultants.map((guide) => guide.id), ["guide-1"]);
  assert.deepEqual(calls, ["Find a tarot guide", "tarot"]);
});

test("category aliases search directory slugs when text search has no match", async () => {
  const calls = [];
  const get = loadExploreRoute(() => ({
    async rpc(_name, { p_filters }) {
      calls.push(p_filters);
      if (p_filters.q) return { data: { consultants: [], total: 0 }, error: null };
      if (p_filters.category === "astrology") {
        return {
          data: { consultants: [{ id: "astrologer-1", category: "ASTROLOGER" }], total: 1 },
          error: null,
        };
      }
      return { data: { consultants: [], total: 0 }, error: null };
    },
  }));

  const response = await get(new Request(
    "https://zeal.test/api/explore/consultants?q=astrology",
  ));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.total, 1);
  assert.equal(result.consultants[0].id, "astrologer-1");
  assert.deepEqual(calls.map(({ q, category }) => [q, category]), [
    ["astrology", undefined],
    [null, "astrology"],
  ]);
});

test("home search terms for kundali and horoscope find astrology guides", async () => {
  const calls = [];
  const get = loadExploreRoute(() => ({
    async rpc(_name, { p_filters }) {
      calls.push(p_filters);
      if (p_filters.q) return { data: { consultants: [], total: 0 }, error: null };
      return {
        data: { consultants: [{ id: "astrologer-1" }], total: 1 },
        error: null,
      };
    },
  }));

  for (const term of ["kundali", "kundli", "horoscope", "rashifal"]) {
    const response = await get(new Request(
      `https://zeal.test/api/explore/consultants?q=${term}`,
    ));
    const result = await response.json();

    assert.equal(response.status, 200);
    assert.equal(result.total, 1, `${term} should find astrology guides`);
    assert.deepEqual(
      calls.slice(-2).map(({ q, category }) => [q, category]),
      [[term, undefined], [null, "astrology"]],
    );
  }
});

test("palmistry category retries with the legacy consultant category value", async () => {
  const calls = [];
  const get = loadExploreRoute(() => ({
    async rpc(_name, { p_filters }) {
      calls.push(p_filters);
      if (p_filters.category === "PALMIST") {
        return {
          data: { consultants: [{ id: "palmist-1" }], total: 1 },
          error: null,
        };
      }
      return { data: { consultants: [], total: 0 }, error: null };
    },
  }));

  const response = await get(new Request(
    "https://zeal.test/api/explore/consultants?category=palmistry",
  ));
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.total, 1);
  assert.equal(result.consultants[0].id, "palmist-1");
  assert.deepEqual(calls.map(({ category }) => category), ["palmistry", "PALMIST"]);
});
