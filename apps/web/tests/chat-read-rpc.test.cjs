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
const receipt = "app/api/chat/[id]/read/route.ts";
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

function fixture({ user = "member", role = "CLIENT_ADMIN", fail = false, rooms = [room], history, savedMessage, summaries = [] } = {}) {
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
      if (name === "human_chat_room_access" || name === "human_chat_mark_read") return { data: visible.some(({ id }) => id === args.p_room) };
      if (name === "human_chat_attachment_list") return { data: [] };
      if (name === "human_chat_send_with_attachments") {
        if (!visible.some(({ id }) => id === args.p_room)) return { data: { error: "forbidden" } };
        const saved = savedMessage?.() ?? savedMessage?.();
        return { data: saved?.content === args.p_content ? { message: saved } : { error: "message_conflict" } };
      }
      if (name === "human_chat_inbox_summary") return { data: summaries };
      if (name === "auto_start_chat_billing") return { data: { success: true, free: true } };
      if (name === "human_chat_history") {
        const isParticipant = visible.some(({ id }) => id === args.p_room);
        const rows = isParticipant ? (history ?? []).filter(({ id }) => !args.p_before_id || id < args.p_before_id) : [];
        return { data: { isParticipant, hasMore: rows.length > args.p_limit, messages: rows.slice(0, args.p_limit) } };
      }
      assert.equal(name, "chat_read_history");
      const isParticipant = visible.some(({ id }) => id === args.p_conversation_id);
      const messages = isParticipant ? history ?? (!args.p_before ? [message, { ...message, id: "older" }] : []) : [];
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
    "next/server": { NextResponse, after: (callback) => { void callback(); } },
    "@zeal/database/server": {
      createServerClientFromCookies: async () => db,
      createAdminClient: () => ({ from: from.bind(null, "admin"), rpc: db.rpc }),
      readVerifiedProfileRole: async () => role,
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
    "@/lib/chat/fetch-conversations": { fetchUserConversations: () => assert.fail("unexpected full inbox read") },
    "@/lib/realtime/server": { serverPublish: async () => true },
  };
  function load(path) {
    const testModule = { exports: {} };
    const { outputText } = transpileModule(readFileSync(resolve(web, path), "utf8"), {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    });
    new Function("require", "module", "exports", outputText)((key) => {
      if (key === "node:crypto") return require(key);
      if (key === "@/lib/chat/read-rpc") return load("lib/chat/read-rpc.ts");
      if (key === "@/lib/chat/maintenance") return load("lib/chat/maintenance.ts");
      if (key === "@/lib/api/request-timing") return load("lib/api/request-timing.ts");
      if (key === "server-only") return {};
      if (key === "./attachment-types") return load("lib/chat/attachment-types.ts");
      if (key === "@/lib/chat/attachment-storage") return load("lib/chat/attachment-storage.ts");
      if (key === "./attachment-content") return load("lib/chat/attachment-content.ts");
      if (key === "sharp") return require(key);
      if (key === "./human-messages" || key === "@/lib/chat/human-messages") return load("lib/chat/human-messages.ts");
      assert(Object.hasOwn(stubs, key), key);
      return stubs[key];
    }, testModule, testModule.exports);
    return testModule.exports;
  }
  return {
    calls, load, db,
    get: (path, id = roomId, query = "") =>
      load(path).GET(new Request("http://mock.invalid/" + query), { params: Promise.resolve({ id }) }),
    post: (path, body) => load(path).POST(new Request("http://mock.invalid/", {
      method: "POST", body: JSON.stringify(body),
    }), { params: Promise.resolve({ id: roomId }) }),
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

test("both chat routes pass the exact composite cursor to the human history RPC", async () => {
  const ids = ["00000000-0000-0000-0000-000000000003", otherRoomId, roomId];
  const history = ids.map((id) => ({ ...message, id }));
  for (const route of [human, consultant]) {
    const f = fixture({ history });
    const response = await f.get(route, roomId, `?before=${time}&beforeId=${ids[0]}&limit=1`);
    assert.equal(response.status, 200);
    const page = await response.json();
    assert.deepEqual(page.messages.map(({ id }) => id), [otherRoomId]);
    assert.equal(page.hasMore, true);
    assert.deepEqual(f.calls[0], ["human_chat_history", { p_room: roomId, p_before_at: time, p_before_id: ids[0], p_limit: 1 }]);
  }
});

test("same-message retries return the caller's persisted row without a separate billing request", async () => {
  const saved = { ...message, id: otherRoomId, senderId: "member", content: "hello", deletedAt: null };
  for (const route of [human, consultant]) {
    const f = fixture({ savedMessage: () => saved });
    const response = await f.post(route, { messageId: otherRoomId, content: "hello" });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).message.id, otherRoomId);
    assert.equal(f.calls.some(([name]) => name === "human_chat_store_message" || name === "auto_start_chat_billing"), false);
    assert.equal((await f.post(route, { messageId: otherRoomId, content: "different" })).status, 409);
    assert.equal((await f.post(route, { content: 15 })).status, 400);
    assert.equal((await fixture({ user: "outsider", savedMessage: () => saved }).post(route, { messageId: otherRoomId, content: "hello" })).status, 403);
  }
});

test("a concurrent insert collision acknowledges the committed message on both routes", async () => {
  const saved = { ...message, id: otherRoomId, senderId: "member", content: "hello", deletedAt: null };
  for (const route of [human, consultant]) {
    let lookups = 0;
    const f = fixture({ savedMessage: () => ++lookups === 1 ? null : saved });
    const response = await f.post(route, { messageId: otherRoomId, content: "hello" });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).message, saved);
    const expected = ["human_chat_send_with_attachments", {
      p_room: roomId, p_actor: "member", p_message: otherRoomId, p_content: "hello",
      p_accepted_rate_paise: null, p_customer: route === human, p_attachments: [],
    }];
    assert.deepEqual(f.calls.filter(([name]) => name === expected[0]), [expected]);
  }
});

test("a customer cannot send through the consultant-only route", async () => {
  const f = fixture({ role: "USER" });
  assert.equal((await f.post(consultant, { content: "hello" })).status, 403);
  assert.deepEqual(f.calls, []);
});

test("read cursor advances only within the caller's participant row and rejects failed writes", async () => {
  const present = fixture();
  assert.equal((await present.post(receipt, { messageId: otherRoomId })).status, 200);
  assert.deepEqual(present.calls, [["human_chat_mark_read", { p_room: roomId, p_message: otherRoomId }]]);
  assert.equal((await fixture({ user: "outsider" }).post(receipt, { messageId: otherRoomId })).status, 403);
  assert.equal((await fixture({ fail: true }).post(receipt, { messageId: otherRoomId })).status, 503);
  assert.equal((await present.post(receipt, { readAt: time })).status, 400);
});

test("live events, acknowledgements and history merge by ID while repeated text stays distinct", () => {
  const { hasSeenMessage, mergeHumanMessages, readMessageBroadcast } = fixture().load("lib/chat/human-messages.ts");
  const first = { ...message, id: roomId, content: "hello", createdAt: "2026-01-01T00:00:00.000003Z", deletedAt: null };
  const second = { ...first, id: otherRoomId, createdAt: "2026-01-01T00:00:00.000004Z" };
  let messages = mergeHumanMessages([], [{ ...second, _optimistic: true }]);
  messages = mergeHumanMessages(messages, [readMessageBroadcast({ eventType: "INSERT", new: second })]);
  messages = mergeHumanMessages(messages, [first]);
  assert.deepEqual(messages.map(({ id }) => id), [roomId, otherRoomId]);
  assert.equal(Boolean(messages[1]._optimistic), false);
  assert.equal(mergeHumanMessages(messages, [second]), messages);
  assert.equal(readMessageBroadcast({ type: "UPDATE", record: first }), null);
  const cursor = { lastReadAt: first.createdAt, lastReadMessageId: first.id };
  assert.equal(hasSeenMessage(cursor, first), true);
  assert.equal(hasSeenMessage(cursor, { ...second, createdAt: first.createdAt }), false);
  const attached = mergeHumanMessages(messages, [{ ...first, attachments: [{ id: otherRoomId, name: "test.txt", mime: "text/plain", size: 2 }] }]);
  assert.equal(mergeHumanMessages(attached, [readMessageBroadcast({ type: "INSERT", record: first })]), attached);
  const deleted = mergeHumanMessages(attached, [{ ...first, deletedAt: time, content: "[Message deleted]" }]);
  assert.deepEqual(deleted[0].attachments, []);
  assert.equal(mergeHumanMessages(deleted, [first]), deleted);
});

test("Human Chat unread badge uses the scoped summary without querying the Worker or full inbox", async () => {
  const path = "app/api/chat/conversations/route.ts";
  const owner = fixture({ summaries: [{ unreadCount: "4" }, { unreadCount: 6 }] });
  const response = await owner.get(path, roomId, "?humanUnread=1");
  assert.deepEqual(await response.json(), { unreadCount: 10 });
  assert.deepEqual(owner.calls, [["human_chat_inbox_summary", undefined]]);
  assert.equal((await fixture({ user: null }).get(path, roomId, "?humanUnread=1")).status, 401);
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
  const list = await f.load("lib/admin/chat/fetch-conversations.ts").fetchConsultantConversations(f.db);
  assert.equal(list[0].isAI, true);
  assert.equal(list[0].partnerName, "Partner");
  assert.deepEqual(f.calls, [["chat_read_inbox", undefined], ["human_chat_inbox_summary", undefined], ["admin", "User", ["partner"]]]);
});

test("10, 50 and 100 human rooms use a fixed number of inbox and profile queries", async () => {
  for (const size of [10, 50, 100]) {
    const rooms = Array.from({ length: size }, (_, i) => ({
      ...room, id: "room-" + i, metadata: null, partners: [{ userId: "partner-" + i }],
    }));
    const f = fixture({ rooms, summaries: [{ id: "room-0", unreadCount: "4", lastMessageSenderId: "partner-0",
      lastMessageId: roomId, lastMessageText: "Latest", lastMessageAt: time }] });
    const items = await f.load("lib/chat/fetch-conversations.ts").fetchUserConversations("member");
    assert.equal(items.length, size);
    assert.equal(f.calls.length, 3);
    assert.deepEqual(f.calls[0], ["chat_read_inbox", undefined]);
    assert.deepEqual(f.calls[1], ["human_chat_inbox_summary", undefined]);
    assert.equal(f.calls[2][2].length, size);
    assert.equal(items[0].unreadCount, 4);
    assert.equal(items[0].lastMessageSenderId, "partner-0");
  }
});
