const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");

function loadModule(file, createAdminClient, stubs = {}) {
  const exports = {};
  const source = readFileSync(resolve(__dirname, "..", file), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, {
    exports,
    URL,
    require(name) {
      if (Object.hasOwn(stubs, name)) return stubs[name];
      if (name === "next/server") return require("next/server");
      if (name === "@zeal/database/server") return { createAdminClient };
      if (name === "server-only") return {};
      if (name.includes("human-directory-eligibility")) {
        return loadModule("lib/services/human-directory-eligibility.ts", createAdminClient);
      }
      if (name === "./consultant-presence") return loadModule("lib/services/consultant-presence.ts", createAdminClient);
      if (name === "@/lib/services/live-human-directory") {
        return loadModule("lib/services/live-human-directory.ts", createAdminClient);
      }
      if (name === "@/lib/services/consultant-visibility") {
        return loadModule("lib/services/consultant-visibility.ts", createAdminClient, stubs);
      }
      throw new Error(`Unexpected dependency: ${name}`);
    },
    console,
  });
  return exports;
}

const auth = (missing = []) => ({ admin: { async getUserById(id) {
  return missing.includes(id) ? { error: { status: 404 } } : { data: { user: { id } } };
} } });
const candidate = (id, role = "CLIENT_ADMIN", age = 0) => ({
  id, userId: id, status: "VERIFIED", isActive: true,
  user: { id, name: id, role, is_online: true, lastSeenAt: new Date(Date.now() - age).toISOString() },
});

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
      return { data: [candidate("orphan"), candidate("wrong-role", "USER"), candidate("stale", "CLIENT_ADMIN", 121000),
        candidate("first"), candidate("human")], count: 5, error: null };
    },
  };
  const get = loadExploreRoute(() => ({
    from(table) { assert.equal(table, "Consultant"); return query; }, rpc: assert.fail, auth: auth(["orphan"]),
  }));
  const response = await get(new Request("https://zeal.test/api/explore/consultants?human=true&online=true&limit=1&offset=1"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const data = await response.json();
  assert.deepEqual(calls, [["status", "VERIFIED"], ["isActive", true], ["user.role", "CLIENT_ADMIN"], ["user.is_online", true], [0, 99]]);
  assert.equal(data.total, 2);
  assert.equal(data.consultants[0].id, "human");
  assert.equal(data.consultants[0].isAI, false);
  assert.equal(data.consultants[0].is_online, true);
});

test("human service search joins saved service tags and keeps them out of the public payload", async () => {
  const filters = [];
  const query = {
    select(fields) { assert.match(fields, /tags:ConsultantService!inner\(service:Service!inner\(slug\)\)/); return this; },
    eq(key, value) { filters.push([key, value]); return this; },
    order() { return this; },
    range() { return { data: [{ ...candidate("guide"), tags: [{ service: { slug: "reiki" } }] }], error: null, count: 1 }; },
  };
  const get = loadExploreRoute(() => ({ from: () => query, rpc: assert.fail, auth: auth() }));
  const body = await (await get(new Request("https://zeal.test/api/explore/consultants?human=true&service=reiki"))).json();
  assert.deepEqual(filters, [["status", "VERIFIED"], ["isActive", true], ["user.role", "CLIENT_ADMIN"], ["tags.service.slug", "reiki"],
    ["tags.isActive", true], ["tags.service.is_active", true]]);
  assert.equal(body.consultants[0].id, "guide");
  assert.ok(!Object.hasOwn(body.consultants[0], "tags"));
});

test("mixed live directory keeps AI and eligible humans without trusting RPC presence", async () => {
  const row = (id) => ({ id, userId: id, isAI: false, status: "VERIFIED", isActive: true, is_online: true });
  const ai = { id: "ai", isAI: true };
  const consultants = [ai, row("orphan"), row("human"), row("stale")];
  const get = loadExploreRoute(() => ({
    rpc: async () => ({ data: { consultants, total: 4 }, error: null }),
    auth: auth(["orphan"]),
    from(table) {
      assert.equal(table, "User");
      return { select() { return this; }, in() { return this; }, eq() {
        return { data: [candidate("orphan").user, candidate("human").user, candidate("stale", "CLIENT_ADMIN", 121000).user] };
      } };
    },
  }));
  const response = await get(new Request("https://zeal.test/api/explore/consultants?online=true"));
  const body = await response.json();
  assert.equal(body.total, 2);
  assert.deepEqual(body.consultants, [ai, row("human")]);
});

test("both visibility routes retain their check key and report unknown service status explicitly", async () => {
  for (const [route, check] of [["consultant", "in_directory_mv"], ["consultant-portal", "in_public_directory"]]) {
    for (const count of [1, 0, null]) {
      const filters = [];
      const admin = {
        from(table) {
          assert.ok(["Consultant", "User", "ConsultantService"].includes(table));
          return {
            select(fields) {
              if (table === "ConsultantService") assert.match(fields, /service:Service!inner/);
              return this;
            },
            eq(field, value) { if (table === "ConsultantService") filters.push([field, value]); return this; },
            maybeSingle() { return { data: table === "User" ? candidate("owner").user : candidate("guide") }; },
            then(callback) { callback({ count, error: count === null ? { code: "08000" } : null }); },
          };
        },
      };
      const { GET } = loadModule(`app/api/${route}/visibility/route.ts`, () => admin, {
        "@/lib/auth/api-guard": { requireUserAPI: async () => ({ ok: true, userId: "owner", role: "CLIENT_ADMIN", admin }) },
        "@/lib/errors": { withErrorHandler: (handler) => handler },
        "@/lib/infra/guards": { safeQueryOne: async (query) => (await query).data },
      });
      const body = await (await GET()).json();
      assert.equal(body.checks[check], true);
      assert.equal(body.can_accept_human_chat, true);
      assert.equal(body.service_count, count);
      assert.equal(body.checks.has_services, count === null ? undefined : count > 0);
      assert.equal(body.service_error, count === null ? "service_status_unavailable" : undefined);
      assert.deepEqual(filters, [["consultant_id", "guide"], ["isActive", true], ["service.is_active", true]]);
    }
  }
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
    { id: "guide-1", name: "Tarot guide", isAI: true },
    { id: "guide-2", name: "Today's guide", isAI: true },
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
          data: { consultants: [{ id: "astrologer-1", category: "ASTROLOGER", isAI: true }], total: 1 },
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
        data: { consultants: [{ id: "astrologer-1", isAI: true }], total: 1 },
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
          data: { consultants: [{ id: "palmist-1", isAI: true }], total: 1 },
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
