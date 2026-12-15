const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");

function loadModule(file, createAdminClient) {
  const exports = {};
  const source = readFileSync(resolve(__dirname, "..", file), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, {
    exports,
    URL,
    require(name) {
      if (name === "next/server") return require("next/server");
      if (name === "@zeal/database/server") return { createAdminClient };
      if (name === "server-only") return {};
      if (name === "./consultant-presence") return loadModule("lib/services/consultant-presence.ts", createAdminClient);
      if (name === "@/lib/services/live-human-directory") {
        return loadModule("lib/services/live-human-directory.ts", createAdminClient);
      }
      throw new Error(`Unexpected dependency: ${name}`);
    },
    console,
  });
  return exports;
}

function loadExploreRoute(createAdminClient) {
  return loadModule("app/api/explore/consultants/route.ts", createAdminClient).GET;
}

test("live human browsing uses approved active rows and filters online before pagination", async () => {
  const calls = [];
  const query = {
    select(fields) { assert.match(fields, /user:User!userId!inner/); assert.doesNotMatch(fields, /subdomain|email/); return this; },
    eq(key, value) { calls.push([key, value]); return this; },
    gte(key, value) { assert.equal(key, "user.lastSeenAt"); assert.ok(Date.parse(value)); return this; },
    order() { return this; },
    range(first, last) {
      calls.push([first, last]);
      return { data: [{ id: "human", userId: "user", user: {
        name: "Human Guide", is_online: true, lastSeenAt: new Date().toISOString(), role: "CLIENT_ADMIN",
      } }], count: 5, error: null };
    },
  };
  const get = loadExploreRoute(() => ({
    from(table) { assert.equal(table, "Consultant"); return query; }, rpc: assert.fail,
  }));
  const response = await get(new Request("https://zeal.test/api/explore/consultants?human=true&online=true&limit=2&offset=2"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const data = await response.json();
  assert.deepEqual(calls, [["status", "VERIFIED"], ["isActive", true], ["user.role", "CLIENT_ADMIN"], ["user.is_online", true], [2, 3]]);
  assert.equal(data.total, 5);
  assert.equal(data.consultants[0].isAI, false);
  assert.equal(data.consultants[0].is_online, true);
});

test("human service search joins saved service tags and keeps them out of the public payload", async () => {
  const filters = [];
  const query = {
    select(fields) { assert.match(fields, /tags:ConsultantService!inner\(service:Service!inner\(slug\)\)/); return this; },
    eq(key, value) { filters.push([key, value]); return this; },
    order() { return this; },
    range() { return { data: [{ id: "guide", user: {}, tags: [{ service: { slug: "reiki" } }] }], error: null, count: 1 }; },
  };
  const get = loadExploreRoute(() => ({ from: () => query, rpc: assert.fail }));
  const body = await (await get(new Request("https://zeal.test/api/explore/consultants?human=true&service=reiki"))).json();
  assert.deepEqual(filters, [["status", "VERIFIED"], ["isActive", true], ["user.role", "CLIENT_ADMIN"], ["tags.service.slug", "reiki"]]);
  assert.equal(body.consultants[0].id, "guide");
  assert.ok(!Object.hasOwn(body.consultants[0], "tags"));
});

test("mixed materialized directory keeps its AI and human results", async () => {
  const consultants = [{ id: "ai", isAI: true }, { id: "human", isAI: false }];
  const get = loadExploreRoute(() => ({
    rpc: async () => ({ data: { source: "mv", consultants, total: 2 }, error: null }), from: assert.fail,
  }));
  const response = await get(new Request("https://zeal.test/api/explore/consultants"));
  assert.deepEqual((await response.json()).consultants, consultants);
});

test("service catalog supports both checked-in Service schemas and surfaces database failures", async () => {
  for (const schema of ["industrial", "consolidated", "unavailable"]) {
    const { GET } = loadModule("app/api/consultants/service-catalog/route.ts", () => ({
      from(table) {
        let columns;
        return {
          select(fields) { columns = fields; return this; },
          eq() { return this; },
          async order() {
            if (table === "Category") return { data: [{ id: "tarot", display_name: "Tarot", sort_order: 1 }] };
            assert.equal(table, "Service");
            if (schema === "unavailable") return { error: { code: "08000" } };
            if (schema === "consolidated" && !columns.includes("parent_category:category_id")) {
              return { error: { code: "42703", message: "column Service.parent_category does not exist" } };
            }
            return { data: [{ id: "service", slug: "oracle-cards", parent_category: "tarot" }] };
          },
        };
      },
    }));
    const response = await GET();
    assert.equal(response.status, schema === "unavailable" ? 503 : 200);
    if (response.ok) assert.equal((await response.json()).groups[0].services[0].slug, "oracle-cards");
  }
});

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
