const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");
const { NextResponse } = require("next/server");

class AppError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

function loadCommentsRoute(createAdminClient, getUserId = async () => null) {
  const exports = {};
  const modules = {
    "next/server": { NextResponse },
    "@zeal/database/server": {
      createAdminClient,
      createServerClientFromCookies: async () => ({}),
    },
    "@/lib/auth": { getUserId },
    "@/lib/errors": {
      AppError,
      ErrorCode: { INTERNAL_SERVER: "INTERNAL_SERVER", NOT_FOUND: "NOT_FOUND", AUTH_UNAUTHORIZED: "AUTH_UNAUTHORIZED" },
      withErrorHandler: (handler) => async (...args) => {
        try {
          return await handler(...args);
        } catch (error) {
          if (!(error instanceof AppError)) throw error;
          return NextResponse.json({ error: error.message }, { status: error.statusCode });
        }
      },
    },
    "@/lib/realtime/server": { serverPublish: async () => {} },
    "zod": require("zod"),
  };
  const source = readFileSync(resolve(__dirname, "../app/api/posts/[id]/comments/route.ts"), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, {
    exports,
    require(name) {
      assert.ok(Object.hasOwn(modules, name), name);
      return modules[name];
    },
  });
  return exports;
}

function makeAdmin({ post, postError = null, comments = [], commentError = null }) {
  const calls = [];
  let commentReads = 0;

  return {
    calls,
    get commentReads() {
      return commentReads;
    },
    from(table) {
      const filters = [];
      const query = {
        select(columns) {
          calls.push({ table, columns });
          return query;
        },
        eq(column, value) {
          filters.push([column, value]);
          return query;
        },
        or(expression) {
          filters.push(["or", expression]);
          return query;
        },
        maybeSingle: async () => {
          if (postError) return { data: null, error: postError };
          const flaggedFilter = filters.find(([column]) => column === "or");
          const archivedFilter = filters.find(([column]) => column === "isArchived");
          const publicPost = post
            && flaggedFilter?.[1] === "isFlagged.is.null,isFlagged.eq.false"
            && post.isFlagged !== true
            && archivedFilter?.[1] === false
            && post.isArchived === false;
          return { data: publicPost ? { id: post.id } : null, error: null };
        },
        order() {
          return query;
        },
        limit: async () => {
          commentReads++;
          return { data: comments, error: commentError };
        },
      };
      return query;
    },
  };
}

test("public active post comments remain readable without authentication", async () => {
  const admin = makeAdmin({
    post: { id: "post-1", isFlagged: null, isArchived: false },
    comments: [{ id: "comment-1", content: "Visible" }],
  });
  const { GET } = loadCommentsRoute(() => admin);

  const response = await GET(new Request("https://zeal.test/api/posts/post-1/comments"), {
    params: Promise.resolve({ id: "post-1" }),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    comments: [{ id: "comment-1", content: "Visible" }],
  });
  assert.deepEqual(admin.calls[0], { table: "Post", columns: "id" });
  assert.ok(admin.calls.some((call) => call.table === "Comment"));
});

test("flagged, missing, or archived posts never reach the admin comments query", async () => {
  for (const hiddenPost of [
    null,
    { id: "post-1", isFlagged: true, isArchived: false },
    { id: "post-1", isFlagged: false, isArchived: true },
  ]) {
    const admin = makeAdmin({ post: hiddenPost });
    const { GET } = loadCommentsRoute(() => admin);

    const response = await GET(new Request("https://zeal.test/api/posts/post-1/comments"), {
      params: Promise.resolve({ id: "post-1" }),
    });

    assert.equal(response.status, 404);
    assert.equal(admin.commentReads, 0);
    assert.deepEqual(admin.calls[0], { table: "Post", columns: "id" });
  }
});

test("comment lookup failures are surfaced without reading comments", async () => {
  const admin = makeAdmin({ post: null, postError: { message: "query failed" } });
  const { GET } = loadCommentsRoute(() => admin);

  const response = await GET(new Request("https://zeal.test/api/posts/post-1/comments"), {
    params: Promise.resolve({ id: "post-1" }),
  });

  assert.equal(response.status, 500);
  assert.equal(admin.commentReads, 0);
});

test("unauthenticated comment submissions are denied", async () => {
  const admin = makeAdmin({ post: { id: "post-1" } });
  const { POST } = loadCommentsRoute(() => admin);

  const response = await POST(new Request("https://zeal.test/api/posts/post-1/comments", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: "Should not be saved" }),
  }), { params: Promise.resolve({ id: "post-1" }) });

  assert.equal(response.status, 401);
  assert.equal(admin.commentReads, 0);
  assert.equal(admin.calls.length, 0);
});
