const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { createClient } = require("@supabase/supabase-js");
const { QueryClient, QueryObserver } = require("@tanstack/react-query");
const { transpileModule, ModuleKind } = require("typescript");

function load(path, imports = {}) {
  const exports = {};
  const source = readFileSync(resolve(__dirname, "..", path), "utf8");
  const { outputText } = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS } });
  runInNewContext(outputText, { exports, URL, console, require: (id) => imports[id] ?? require(id) });
  return exports;
}

const searchPatterns = load("lib/admin/search-pattern.ts");
const balram = {
  id: "post-1", content: "for testing new", mediaUrls: ["https://example.test/post.jpg"],
  isFlagged: false, isArchived: false, cheerCount: 4, commentCount: 2,
  author: { id: "author-1", name: "Balram Astro Expert", username: "balram", avatar: null },
};

test("moderation sends a valid embedded filter and preserves a Balram fixture's full response", async () => {
  for (const [term, filter] of [
    ["B", "all"], ["Balram", "all"], ["balram astro expert", "all"],
    ["for testing new", "all"], ["missing", "all"], ["", "all"], ["Balram", "flagged"],
  ]) {
    const found = term !== "missing";
    let calls = 0;
    const admin = createClient("http://test.local", "test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: async (url, options) => {
        calls++;
        const { pathname, searchParams } = new URL(url);
        assert.equal(pathname, "/rest/v1/Post");
        assert.equal(searchParams.get("isArchived"), filter === "all" ? "eq.false" : null);
        assert.equal(searchParams.get("isFlagged"), filter === "flagged" ? "eq.true" : null);
        assert.equal(searchParams.get("limit"), "20");
        assert.match(searchParams.get("select"), /author:User!authorId\(id,name,username,avatar\)/);
        assert.equal(options.headers.get("prefer"), "count=exact");
        if (term) {
          assert.match(searchParams.get("select"), /authorMatch:User!authorId\(\)/);
          assert.equal(searchParams.get("authorMatch.or"), `(name.ilike."%${term}%",username.ilike."%${term}%")`);
          assert.equal(searchParams.get("or"), `(content.ilike."%${term}%",authorMatch.not.is.null)`);
        } else {
          assert.equal(searchParams.has("or"), false);
        }
        return Response.json(found ? [{ ...balram, isFlagged: filter === "flagged" }] : [], {
          headers: { "content-range": found ? "0-0/1" : "*/0" },
        });
      } },
    });
    const route = load("app/api/admin/content/posts/route.ts", {
      "next/server": { NextResponse: Response },
      "@/lib/auth/api-guard": { requireAdminAPI: async (role) => {
        assert.equal(role, "SUPPORT");
        return { ok: true, admin };
      } },
      "@/lib/posts/engagement": {},
      "@/lib/admin/search-pattern": searchPatterns,
    });
    const params = new URLSearchParams({ q: term, filter });
    const response = await route.GET(new Request(`http://test.local/api/admin/content/posts?${params}`));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      items: found ? [{ ...balram, isFlagged: filter === "flagged" }] : [],
      total: found ? 1 : 0, page: 1, pageSize: 20, pages: 1,
    });
    assert.equal(calls, 1);
  }
});

test("Users API combines name, email and username with role and pagination in one request", async () => {
  let calls = 0;
  const admin = createClient("http://test.local", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url) => {
      calls++;
      const { pathname, searchParams } = new URL(url);
      assert.equal(pathname, "/rest/v1/User");
      assert.equal(searchParams.get("role"), "eq.SUPPORT");
      assert.equal(searchParams.get("or"), '(email.ilike."%Balram, Expert%",name.ilike."%Balram, Expert%",username.ilike."%Balram, Expert%")');
      assert.equal(searchParams.get("offset"), "25");
      assert.equal(searchParams.get("limit"), "25");
      return Response.json([balram.author], { headers: { "content-range": "25-25/26" } });
    } },
  });
  const { GET } = load("app/api/admin/users/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/auth/api-guard": { requireAdminAPI: async () => ({ ok: true, admin }) },
    "@/lib/errors": { withErrorHandler: (handler) => handler },
    "@/lib/infra/guards": {},
    "@/lib/admin/search-pattern": searchPatterns,
  });
  const params = new URLSearchParams({ search: " Balram, Expert ", role: "SUPPORT", page: "2", limit: "25" });
  const response = await GET(new Request(`http://test.local/api/admin/users?${params}`));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { users: [balram.author], pagination: { page: 2, limit: 25, total: 26, pages: 2 } });
  assert.equal(calls, 1);
});

test("search observers deduplicate requests and discard a late response for an older term", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
  const pending = new Map();
  const options = (term) => ({
    queryKey: ["admin", "users", term, "", 1],
    queryFn: ({ signal }) => new Promise((resolve) => {
      assert.equal(pending.has(term), false);
      pending.set(term, { signal, resolve });
    }),
  });
  const older = options("B");
  const latest = options("Balram");
  const observer = new QueryObserver(client, older);
  const unsubscribe = observer.subscribe(() => {});
  const duplicate = client.fetchQuery(older);
  const cancelled = assert.rejects(duplicate, { name: "Error", message: "CancelledError" });
  try {
    observer.setOptions(latest);
    assert.equal(pending.get("B").signal.aborted, true);
    const latestResult = client.fetchQuery(latest);
    pending.get("Balram").resolve([balram.author]);
    await latestResult;
    pending.get("B").resolve([]);
    await cancelled;
    assert.deepEqual(observer.getCurrentResult().data, [balram.author]);
    assert.deepEqual(await client.fetchQuery(latest), [balram.author]);
  } finally {
    unsubscribe();
    client.clear();
  }
});
