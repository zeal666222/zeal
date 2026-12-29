const assert = require("node:assert/strict");
const { AsyncLocalStorage } = require("node:async_hooks");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const test = require("node:test");
const { runInNewContext } = require("node:vm");
const { ModuleKind, ScriptTarget, transpileModule } = require("typescript");

const id = "10000000-0000-4000-8000-000000000001";
const context = { params: Promise.resolve({ id }) };

function load(path, imports = {}) {
  const exports = {};
  const { outputText } = transpileModule(readFileSync(resolve(__dirname, "..", path), "utf8"), {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, {
    exports, Response, TextDecoder, URL, crypto, process, performance,
    console: { error() {}, warn() {} },
    require: (module) => imports[module] ?? require(module),
  });
  return exports;
}

function routes({ rpc, authenticated = true, read = () => ({ data: null, error: null }) } = {}) {
  const errors = load("lib/errors.ts");
  const base = { "@/lib/errors": errors };
  const builder = {
    from() { return this; },
    select() { return this; },
    eq() { return this; },
    is() { return this; },
    or() { return this; },
    order() { return this; },
    limit() { return this; },
    maybeSingle() { return Promise.resolve(read()); },
  };
  const imports = {
    ...base,
    "@/lib/infra/request-json": load("lib/infra/request-json.ts", base),
    "@/lib/posts/engagement": load("lib/posts/engagement.ts", base),
    "@/lib/infra/guards": {
      async withAuth() {
        if (!authenticated) throw new errors.AuthenticationError("Sign in");
        return { supabase: { rpc } };
      },
    },
    "@zeal/database/server": { createAdminClient: () => builder },
  };
  return {
    cheer: load("app/api/posts/[id]/cheer/route.ts", imports),
    comments: load("app/api/posts/[id]/comments/route.ts", imports),
    errorLog: load("app/api/error-log/route.ts", imports),
  };
}

function post(body) {
  return new Request("http://test.local/posts", { method: "POST", body });
}

test("cheer uses explicit state and preserves the legacy bodyless response", async () => {
  const calls = [];
  const { cheer } = routes({
    rpc: async (name, args) => {
      calls.push([name, args]);
      return { data: { success: true, cheered: args.p_cheered ?? true, cheers: args.p_cheered === false ? 0 : 1 } };
    },
  });
  assert.deepEqual(await (await cheer.POST(post(JSON.stringify({ cheered: false, userId: "ignored" })), context)).json(),
    { success: true, cheered: false, cheers: 0 });
  assert.deepEqual(await (await cheer.POST(post(), context)).json(), { success: true, cheered: true, cheers: 1 });
  assert.equal((await cheer.POST(post("{}"), context)).status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["set_post_cheer", { p_post_id: id, p_cheered: false }],
    ["toggle_cheer", { p_post_id: id }],
    ["toggle_cheer", { p_post_id: id }],
  ]);
});

test("comment validation rejects malformed, blank, long and oversized requests before the write", async () => {
  let writes = 0;
  const { comments } = routes({
    rpc: async (name, args) => {
      writes++;
      assert.equal(name, "create_post_comment");
      assert.equal(args.p_content, "नमस्ते <b>literal</b>");
      assert.equal(args.p_parent_id, null);
      assert.equal(args.p_comment_id, id);
      assert.equal("p_user_id" in args, false);
      return { data: { comment: { content: args.p_content }, commentCount: 1 } };
    },
  });
  for (const bad of ["{", JSON.stringify({ content: "  \t\n" }), JSON.stringify({ content: "a".repeat(1001) })]) {
    assert.equal((await comments.POST(post(bad), context)).status, 400);
  }
  assert.equal((await comments.POST(post("a".repeat(8193)), context)).status, 413);
  assert.equal(writes, 0);
  const successful = await comments.POST(post(JSON.stringify({
    content: "  नमस्ते <b>literal</b>  ", commentId: id, authorId: "ignored",
  })), context);
  assert.equal(successful.status, 200);
  assert.equal((await successful.json()).commentCount, 1);
  assert.equal(writes, 1);
});

test("authorization and failed database requests return errors instead of invented counts", async () => {
  const guest = routes({ authenticated: false, rpc: () => assert.fail("unauthenticated database write") });
  assert.equal((await guest.cheer.POST(post(), context)).status, 401);
  assert.equal((await guest.comments.POST(post(), context)).status, 401);
  assert.equal((await guest.errorLog.POST(post())).status, 401);

  const database = routes({
    rpc: () => ({ error: { code: "08006" } }),
    read: () => ({ error: { code: "08006" } }),
  });
  const req = new Request("http://test.local/posts");
  assert.equal((await database.cheer.POST(post(), context)).status, 500);
  assert.equal((await database.comments.POST(post(JSON.stringify({ content: "test" })), context)).status, 500);
  assert.equal((await database.comments.GET(req, context)).status, 500);
});

test("comment cursor uses the last returned row and rejects invalid cursor pairs", async () => {
  const createdAt = "2026-12-18T12:00:00.000+00:00";
  const comments = Array.from({ length: 201 }, (_, index) => ({ id: String(index), createdAt }));
  const { comments: api } = routes({ read: () => ({ data: { comments, commentCount: 500 } }) });
  const response = await api.GET(new Request("http://test.local/posts"), context);
  const page = await response.json();
  assert.equal(page.comments.length, 200);
  assert.equal(page.nextCursor.id, "199");
  assert.equal(page.commentCount, 500);
  assert.equal((await api.GET(new Request("http://test.local/posts?before=invalid"), context)).status, 400);
});

test("public post and author reads preserve visibility without anonymous access to User", async () => {
  const errors = load("lib/errors.ts");
  const base = { "@/lib/errors": errors };
  const createdAt = "2026-12-18T12:00:00.000Z";
  const row = { id, createdAt, mediaUrls: [], author: { id, username: "public" }, cheerCount: 3, commentCount: 2 };
  let feedRows = [row];
  const calls = [];
  let authReads = 0;
  let feedReads = 0;
  const viewerContext = new AsyncLocalStorage();
  const cheerReads = [];
  const query = {
    from(table) { assert.equal(table, "Post"); return this; },
    select(columns) { assert.match(columns, /User!authorId(?:!inner)?\(id, username, name, avatar\)|User!authorId!inner \(id, username, name, avatar\)/); return this; },
    or(filter) { calls.push(["or", filter]); return this; },
    eq(column, value) { calls.push([column, value]); return this; },
    is(column, value) { calls.push([column, value]); return this; },
    lte(column, value) { calls.push(["lte", column, value]); return this; },
    order() { return this; },
    limit() { feedReads++; return this; },
    then(onFulfilled, onRejected) { return Promise.resolve({ data: feedRows, error: null }).then(onFulfilled, onRejected); },
    maybeSingle() { return Promise.resolve({ data: row, error: null }); },
  };
  const dependencies = {
    ...base,
    "@/lib/posts/engagement": load("lib/posts/engagement.ts", base),
    "@/lib/storage": { normalizeMediaUrl: (url) => url },
    "@/lib/api/request-timing": load("lib/api/request-timing.ts"),
    "@zeal/database/server": {
      createAdminClient: () => ({
        from(table) {
          if (table === "Post") return query.from(table);
          assert.equal(table, "Cheer");
          let queriedViewerId;
          return {
            select() { return this; },
            eq(column, viewerId) {
              assert.equal(column, "userId");
              queriedViewerId = viewerId;
              cheerReads.push(viewerId);
              return this;
            },
            async in(column, ids) {
              assert.equal(column, "postId");
              assert.equal(ids.join(), id);
              return { data: queriedViewerId === "viewer-a" ? [{ postId: id }] : [], error: null };
            },
          };
        },
      }),
      createServerClientFromCookies: async () => ({ auth: { async getUser() {
        authReads++;
        const viewerId = viewerContext.getStore();
        return { data: { user: viewerId ? { id: viewerId } : null } };
      } } }),
    },
  };
  const { GET: feed } = load("app/api/posts/feed/route.ts", dependencies);
  const { GET: detail } = load("app/api/posts/[id]/route.ts", dependencies);
  const visible = [["or", "isFlagged.is.null,isFlagged.eq.false"], ["isArchived", false], ["deletedAt", null]];

  assert.equal((await (await feed(new Request("http://test.local/posts/feed?viewer=false"))).json()).posts[0].author.username, "public");
  assert.deepEqual(calls.splice(0), visible);
  assert.equal(authReads, 0);
  assert.equal((await (await detail(new Request(`http://test.local/posts/${id}`), context)).json()).post.author.username, "public");
  assert.deepEqual(calls, [["id", id], ...visible]);
  assert.equal(authReads, 1);

  const requestFeed = (query = "") => feed(new Request(`http://test.local/posts/feed?${query}`));
  const joined = await Promise.all([
    requestFeed("viewer=false"),
    requestFeed(),
    requestFeed("viewer=false&limit=12"),
  ]);
  assert.equal(feedReads, 3, "same-size first pages share a read");
  assert.equal(authReads, 2, "viewer auth remains per request");
  assert.ok(joined.every((response) => response.status === 200 && response.headers.get("cache-control") === "private, no-store"));
  await requestFeed("viewer=false");
  assert.equal(feedReads, 4, "a later request reads fresh rows");

  const [viewerA, viewerB, guest] = await Promise.all([
    viewerContext.run("viewer-a", () => requestFeed()),
    viewerContext.run("viewer-b", () => requestFeed()),
    requestFeed(),
  ]);
  assert.equal(feedReads, 5, "a mixed-account burst shares only the public query");
  assert.equal(authReads, 5);
  assert.deepEqual(cheerReads.sort(), ["viewer-a", "viewer-b"]);
  for (const [response, cheered] of [[viewerA, true], [viewerB, false], [guest, false]]) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal((await response.json()).posts[0].cheered, cheered);
  }

  calls.length = 0;
  const cursorId = "10000000-0000-4000-8000-000000000003";
  const nextId = "10000000-0000-4000-8000-000000000002";
  feedRows = [{ ...row, id: nextId }, row];
  const page = await (await requestFeed(new URLSearchParams({
    viewer: "false", limit: "1", cursor: createdAt, cursorId,
  }))).json();
  assert.equal(feedReads, 6, "the bounded cursor still reads one page");
  assert.deepEqual(calls, [
    ...visible,
    ["lte", "createdAt", createdAt],
    ["or", `createdAt.lt.${createdAt},and(createdAt.eq.${createdAt},id.lt.${cursorId})`],
  ]);
  assert.deepEqual(page.posts.map((post) => post.id), [nextId]);
  assert.equal(page.nextCursor, createdAt);
  assert.equal(page.nextCursorId, nextId);
});
