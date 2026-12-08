const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");
const { NextResponse } = require("next/server");

const web = resolve(__dirname, "..");
const roomId = "00000000-0000-0000-0000-000000000001";
const otherRoomId = "00000000-0000-0000-0000-000000000002";
const time = "2026-01-01T00:00:00.000Z";
const human = "app/api/chat/[id]/messages/route.ts";
const consultant = "app/api/consultant-portal/chat/[id]/messages/route.ts";
const detail = "app/api/chat/[id]/route.ts";
const room = {
  id: roomId, metadata: { aiConsultantId: "legacy", internal: "restricted" },
  partners: [{ userId: "partner" }], lastMessageAt: time, lastMessageText: "safe preview",
  isGroup: false, title: null, createdAt: time, updatedAt: time,
};
const message = {
  id: "message", conversationId: roomId, senderId: "partner", content: "removed",
  type: "text", createdAt: time, editedAt: null, deletedAt: time, metadata: { private: true },
};

function fixture({ user = "member", fail = false, rooms = [room] } = {}) {
  const calls = [];
  const db = {
    auth: { getUser: async () => ({ data: { user: user ? { id: user } : null } }) },
    async rpc(name, args) {
      calls.push([name, args]);
      if (fail) return { error: { message: "mock RPC failure" } };
      const visible = user === "member" ? rooms : [{ ...room, id: otherRoomId }];
      if (name === "chat_read_inbox") {
        return { data: args ? visible.filter(({ id }) => id === args.p_conversation_id.toLowerCase()) : visible };
      }
      assert.equal(name, "chat_read_history");
      const isParticipant = visible.some(({ id }) => id === args.p_conversation_id);
      const messages = isParticipant && !args.p_before ? [message, { ...message, id: "older" }] : [];
      return { data: { isParticipant, messages: messages.slice(0, args.p_limit) } };
    },
  };
  function from(scope, table) {
    assert(["User", "AIConsultant"].includes(table), table);
    const result = { data: [{ id: "legacy", name: "Legacy AI" }, { id: "partner", role: "AI", name: "Partner" }] };
    const query = {
      select: () => query,
      in: async (_key, ids) => {
        calls.push([scope, table, ids]);
        return { data: result.data.filter(({ id }) => ids.includes(id)) };
      },
      eq: () => query,
      maybeSingle: async () => ({ data: result.data[1] }),
    };
    return query;
  }
  db.from = from.bind(null, "session");
  const stubs = {
    "next/server": { NextResponse },
    "@zeal/database/server": {
      createServerClientFromCookies: async () => db,
      createAdminClient: () => ({ from: from.bind(null, "admin") }),
    },
    "@/lib/auth": { getUserId: async () => user },
    "@/lib/errors": {
      AppError: class extends Error { constructor(message, status) { super(message); this.status = status; } },
      ErrorCode: {},
      withErrorHandler: (get) => async (...args) => {
        try { return await get(...args); } catch (error) {
          if (!error.status) throw error;
          return Response.json({ error: error.message }, { status: error.status });
        }
      },
    },
    "@/lib/chat/conversation-id": { isAiConversationId: (id) => id.startsWith("ai-") },
    "@/lib/chat/worker": {
      isAiConversationId: (id) => id.startsWith("ai-"),
      readMessages: async (_token, id, limit) => {
        calls.push(["worker", id, limit]);
        return { messages: [{ id: "worker-message" }] };
      },
    },
    "@/lib/auth/access-token": { resolveWorkerAuth: async () => ({ userId: user, accessToken: "mock" }) },
    "@/lib/realtime/server": {},
  };
  function load(path) {
    const testModule = { exports: {} };
    const { outputText } = transpileModule(readFileSync(resolve(web, path), "utf8"), {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    });
    new Function("require", "module", "exports", outputText)((key) => {
      if (key === "@/lib/chat/read-rpc") return load("lib/chat/read-rpc.ts");
      assert(Object.hasOwn(stubs, key), key);
      return stubs[key];
    }, testModule, testModule.exports);
    return testModule.exports;
  }
  return {
    calls, load,
    get: (path, id = roomId, query = "") =>
      load(path).GET(new Request("http://mock.invalid/" + query), { params: Promise.resolve({ id }) }),
  };
}

test("human history retains fields, order, redaction and full-page hasMore", async () => {
  const f = fixture();
  const result = await (await f.get(human, roomId, "?limit=2")).json();
  assert.deepEqual(result, {
    messages: ["older", "message"].map((id) => ({
      id, conversationId: roomId, senderId: "partner", content: "[Message deleted]",
      type: "text", createdAt: time, editedAt: null, deletedAt: time,
    })),
    hasMore: true,
  });
  assert.deepEqual(await (await f.get(human, roomId, "?before=" + time)).json(), { messages: [], hasMore: false });
  assert.deepEqual(f.calls[1][1], { p_conversation_id: roomId, p_before: time, p_limit: 50 });
});

test("consultant history preserves six fields and limit clamps", async () => {
  const f = fixture();
  const { messages } = await (await f.get(consultant, roomId, "?limit=900")).json();
  assert.deepEqual(Object.keys(messages[0]), ["id", "conversationId", "senderId", "content", "type", "createdAt"]);
  assert.equal(messages[0].content, "[Message deleted]");
  assert.equal(f.calls[0][1].p_limit, 200);
  await f.get(consultant, roomId, "?limit=0");
  assert.equal(f.calls[1][1].p_limit, 1);
});

test("authorization, bad inputs and RPC errors remain distinct", async () => {
  for (const path of [human, consultant, detail]) {
    assert.equal((await fixture({ user: null }).get(path)).status, 401);
    assert.equal((await fixture({ user: "outsider" }).get(path)).status, path === detail ? 404 : 403);
    assert.equal((await fixture({ fail: true }).get(path)).status, 500);
    const f = fixture();
    assert.equal((await f.get(path, "bad-id")).status, path === detail ? 404 : 400);
    assert.deepEqual(f.calls, []);
  }
  const f = fixture();
  for (const query of ["?limit=2oops", "?before=2026-02-30T00:00:00Z", "?before="]) {
    assert.equal((await f.get(human, roomId, query)).status, 400);
  }
  assert.deepEqual(f.calls, []);
});

test("detail allows only approved metadata and AI worker history stays separate", async () => {
  const f = fixture();
  const result = await (await f.get(detail)).json();
  const { partners, metadata, ...fields } = room;
  assert.deepEqual(result.conversation, { ...fields, metadata: { aiConsultantId: "legacy" } });
  assert.equal(result.otherUser.id, "partner");
  assert.deepEqual(await (await f.get(human, "ai-" + roomId)).json(), { messages: [{ id: "worker-message" }] });
  assert.deepEqual(f.calls, [
    ["chat_read_inbox", { p_conversation_id: roomId }], ["worker", "ai-" + roomId, 50],
  ]);
});

test("inbox batches authorized profiles, retains legacy AI and isolates concurrent callers", async () => {
  const rooms = Array.from({ length: 101 }, (_, i) => ({
    ...room, id: "room-" + i, metadata: null, partners: [{ userId: "partner-" + i }],
  })).concat(room);
  const owner = fixture({ rooms });
  const outsider = fixture({ user: "outsider" });
  const path = "lib/chat/fetch-conversations.ts";
  const [mine, theirs] = await Promise.all([
    owner.load(path).fetchUserConversations("member"),
    outsider.load(path).fetchUserConversations("member"),
  ]);
  assert.deepEqual(theirs.map(({ sessionId }) => sessionId), [otherRoomId]);
  assert.deepEqual(owner.calls.filter((call) => call[1] === "User").map((call) => call[2].length), [100, 1]);
  assert.deepEqual(owner.calls[0], ["chat_read_inbox", undefined]);
  assert.equal(mine.at(-1).partnerName, "Legacy AI");
  assert.equal(mine.at(-1).lastMessage, "safe preview");
  const f = fixture();
  const list = await f.load("lib/admin/chat/fetch-conversations.ts").fetchConsultantConversations("member");
  assert.equal(list[0].isAI, true);
  assert.equal(list[0].partnerName, "Partner");
  assert.deepEqual(f.calls, [["chat_read_inbox", undefined], ["session", "User", ["partner"]]]);
});

test("10, 50 and 100 human rooms each use one inbox RPC and one profile batch", async () => {
  for (const size of [10, 50, 100]) {
    const rooms = Array.from({ length: size }, (_, i) => ({
      ...room, id: "room-" + i, metadata: null, partners: [{ userId: "partner-" + i }],
    }));
    const f = fixture({ rooms });
    const items = await f.load("lib/chat/fetch-conversations.ts").fetchUserConversations("member");
    assert.equal(items.length, size);
    assert.equal(f.calls.length, 2);
    assert.deepEqual(f.calls[0], ["chat_read_inbox", undefined]);
    assert.equal(f.calls[1][2].length, size);
  }
});
