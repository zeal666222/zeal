const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { renderToStaticMarkup } = require("react-dom/server");
const { transpileModule, ModuleKind, ScriptTarget, JsxEmit } = require("typescript");

const web = resolve(__dirname, "..");
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const customer = uid(1), consultant = uid(2), room = uid(3), legacyAI = uid(4), booked = uid(5), guide = uid(6);
const workerRoom = "ai-" + uid(7);
const code = "HUMAN_CHAT_MAINTENANCE";
const notice = "Human Chat is temporarily paused for maintenance";

function fixture({ flag = "true", user = customer, role = user === consultant ? "CLIENT_ADMIN" : "USER" } = {}) {
  const calls = [];
  const workerResponse = new Response(null, { status: 204 });
  const sessionData = [
    { id: room, userId: customer, consultantId: guide, conversationId: room, isAI: false, bookingId: null },
    { id: legacyAI, userId: customer, conversationId: legacyAI, isAI: true, bookingId: null },
    { id: booked, userId: customer, conversationId: room, isAI: false, bookingId: uid(8) },
  ];
  const acceptableWrites = new Set(["CallSession", "Conversation", "ConversationParticipant", "Message"]);
  const db = {
    auth: { getUser: async () => ({ data: { user: user ? { id: user } : null } }) },
    from(table) {
      const conditions = [];
      const query = {
        select() { return query; },
        eq(key, value) { conditions.push((row) => row[key] === value); return query; },
        is(key, value) { return query.eq(key, value); },
        not(key, operation, value) { assert.equal(operation, "is"); conditions.push((row) => row[key] !== value); return query; },
        delete() { assert(acceptableWrites.has(table)); calls.push("delete:" + table); return query; },
        async maybeSingle() {
          calls.push("read:" + table);
          const rows = {
            CallSession: sessionData,
            Consultant: [{ id: guide, userId: consultant }],
            Conversation: [{ id: room, metadata: {} }, { id: legacyAI, metadata: { aiConsultantId: "fixture-ai" } }],
            ConversationParticipant: [room, legacyAI].map((conversationId) => ({ conversationId, userId: user })),
            AIConsultant: [],
          }[table];
          assert(rows, "unexpected table " + table);
          return { data: rows.find((row) => conditions.every((matches) => matches(row))) ?? null };
        },
      };
      return query;
    },
    async rpc(name) {
      calls.push(name);
      if (flag === "true") assert.fail("called RPC against pre-migration fixture: " + name);
      return { data: name === "get_or_create_conversation" ? room : true };
    },
  };
  const deps = {
    "server-only": {},
    "@zeal/database/server": { createServerClientFromCookies: async () => db, createAdminClient: () => db, readVerifiedProfileRole: async () => role },
    "@zeal/database/session": { getSession: async () => ({ user: user ? { id: user } : null, role, supabase: db }) },
    "@/lib/auth": { getUserId: async () => user },
    "@/lib/auth/access-token": { resolveWorkerAuth: async () => ({ userId: user, accessToken: "fixture" }) },
    "@/lib/chat/fetch-conversations": {},
    "@/lib/chat/worker": {
      isAiConversationId: (id) => id.startsWith("ai-"),
      createConversation: async () => { calls.push("ai-create"); return { conversationId: workerRoom }; },
      getConversation: async () => ({ consultantId: "fixture-ai", consultant: { name: "Fixture AI" } }),
      readMessages: async () => ({ messages: [{ content: "AI history" }] }),
      fetchChatWorker: async () => { calls.push("ai-delete"); return workerResponse; },
    },
    "@/lib/chat/attachment-content": { verifyAttachment: assert.fail },
    "@/lib/chat/attachment-storage": {
      saveAttachment: assert.fail, withChatAttachments: assert.fail,
      cleanAbandonedChatUploads: async () => { calls.push("chat-cleanup"); return { removed: 0, failed: 0 }; },
    },
    "@/lib/storage/post-drafts": { cleanAbandonedPostUploads: async () => { calls.push("post-cleanup"); return { removed: 1, failed: 0 }; } },
    "@/lib/rate-limit": { checkRateLimit: async () => ({ ok: true }) },
    "@/lib/billing/session-service": Object.fromEntries(["start", "end", "resume", "heartbeat"].map((name) => [
      name + "Session", async () => { calls.push(name); return { success: true }; },
    ])),
    "next/navigation": { redirect: () => assert.fail("unexpected redirect"), notFound: () => assert.fail("unexpected notFound") },
    "@/components/session/ChatInterface": { ChatInterface: () => "Existing AI view" },
    "@/components/admin/chat/ChatShell": { ChatShell: () => assert.fail("mounted Human Chat during maintenance") },
    "@/lib/admin/chat/fetch-conversations": { fetchConsultantConversations: assert.fail },
  };
  const modules = {
    "@/lib/api/request-timing": "lib/api/request-timing.ts",
    "@/lib/chat/maintenance": "lib/chat/maintenance.ts",
    "./maintenance": "lib/chat/maintenance.ts",
    "@/lib/chat/maintenance-legacy-billing": "lib/chat/maintenance-legacy-billing.ts",
    "@/lib/chat/conversation-id": "lib/chat/conversation-id.ts",
    "@/lib/chat/read-rpc": "lib/chat/read-rpc.ts",
    "@/lib/chat/attachment-types": "lib/chat/attachment-types.ts",
    "./attachment-types": "lib/chat/attachment-types.ts",
    "@/components/chat/HumanChatMaintenance": "components/chat/HumanChatMaintenance.tsx",
    "@/lib/errors": "lib/errors.ts",
  };
  function load(file) {
    const mod = { exports: {} };
    const { outputText } = transpileModule(readFileSync(resolve(web, file), "utf8"), {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, jsx: JsxEmit.ReactJSX },
    });
    new Function("require", "module", "exports", "process", outputText)((name) =>
      modules[name] ? load(modules[name]) : Object.hasOwn(deps, name) ? deps[name] : require(name),
    mod, mod.exports, { env: { HUMAN_CHAT_MAINTENANCE: flag, CRON_SECRET: "fixture" } });
    return mod.exports;
  }
  const api = (path, method, body, id = room, headers) => load("app/api/" + path + "/route.ts")[method](
    new Request("https://cutover.fixture.invalid/", {
      method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }), { params: Promise.resolve({ id }) },
  );
  return { api, calls, load };
}

async function assertPaused(response) {
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const body = await response.json();
  assert.equal(body.code, code);
  assert.match(body.error, new RegExp(notice));
}

test("customer and consultant Human Chat mutations stop before any phase RPC or storage access", async () => {
  const buyer = fixture();
  const guideFixture = fixture({ user: consultant });
  for (const [actor, path, body, method = "POST"] of [
    [buyer, "chat/conversations", { partnerId: consultant }],
    [guideFixture, "chat/conversations", { partnerId: customer }],
    [buyer, "chat/[id]/messages", { content: "test" }],
    [guideFixture, "consultant-portal/chat/[id]/messages", { content: "test" }],
    [buyer, "chat/[id]/read", { messageId: uid(10) }],
    [guideFixture, "consultant-portal/chat/[id]/read"],
    [buyer, "chat/[id]/attachments"],
    [guideFixture, "chat/[id]/attachments"],
    [buyer, "chat/[id]/billing", { sessionId: uid(10), action: "heartbeat" }],
    [buyer, "chat/[id]", undefined, "DELETE"],
  ]) await assertPaused(await actor.api(path, method, body));
  assert.deepEqual(buyer.calls, ["read:ConversationParticipant", "read:Conversation"]);
  assert.deepEqual(guideFixture.calls, []);
  assert.equal((await fixture({ user: null }).api("chat/[id]/messages", "POST", {})).status, 401);
  assert.equal((await buyer.api("consultant-portal/chat/[id]/messages", "POST", {})).status, 403);
});

test("worker and legacy AI paths, booked billing and post cleanup stay available", async () => {
  const app = fixture();
  assert.equal((await app.api("chat/conversations", "POST", { partnerId: "fixture-ai" })).status, 200);
  assert.equal((await app.api("chat/[id]/messages", "GET", undefined, workerRoom)).status, 200);
  assert.equal((await app.api("chat/[id]/read", "POST", {}, workerRoom)).status, 200);
  assert.equal((await app.api("chat/[id]", "DELETE", undefined, workerRoom)).status, 200);
  assert.equal((await app.api("chat/[id]", "DELETE", undefined, legacyAI)).status, 200);
  assert.equal((await app.api("billing/session/start", "POST", { aiConsultantId: "fixture-ai", conversationId: legacyAI })).status, 200);
  assert.equal((await app.api("billing/session/heartbeat", "POST", { sessionId: booked })).status, 200);
  assert.equal((await app.api("billing/session/end", "POST", { sessionId: legacyAI })).status, 200);
  const cleanup = await app.api("cron/post-uploads", "GET", undefined, room, { authorization: "Bearer fixture" });
  assert.equal(cleanup.status, 200);
  assert.equal((await cleanup.json()).chat.paused, true);
  assert(app.calls.includes("ai-create") && app.calls.includes("ai-delete") && app.calls.includes("post-cleanup"));
  assert(!app.calls.includes("chat-cleanup"));
});

test("legacy human billing is blocked for the payer and the assigned consultant", async () => {
  const app = fixture();
  await assertPaused(await app.api("billing/session/start", "POST", { consultantId: guide, conversationId: room }));
  for (const action of ["heartbeat", "resume", "end"]) {
    await assertPaused(await app.api("billing/session/" + action, "POST", { sessionId: room }));
  }
  const guideFixture = fixture({ user: consultant });
  await assertPaused(await guideFixture.api("billing/session/end", "POST", { sessionId: room }));
  assert(!app.calls.some((call) => ["start", "heartbeat", "resume", "end"].includes(call)));
  assert(!guideFixture.calls.includes("end"));
});

test("room and deep-link pages render maintenance with only legacy schema reads; AI room still renders", async () => {
  const buyer = fixture();
  const guideFixture = fixture({ user: consultant });
  const customerPage = buyer.load("app/chat/[id]/page.tsx").default;
  const consultantLayout = guideFixture.load("app/admin/(consultant-portal)/consultant/chat/layout.tsx").default;
  assert.match(renderToStaticMarkup(await customerPage({ params: Promise.resolve({ id: room }) })), new RegExp(notice));
  assert.match(renderToStaticMarkup(await consultantLayout({ children: "private transcript" })), new RegExp(notice));
  const index = buyer.load("app/chat/page.tsx").default;
  assert.match(renderToStaticMarkup(await index({ searchParams: Promise.resolve({ consultantId: guide }) })), new RegExp(notice));
  assert.match(renderToStaticMarkup(await customerPage({ params: Promise.resolve({ id: workerRoom }) })), /Existing AI view/);
});

test("missing or false maintenance flags retain existing Human Chat mutations", async () => {
  for (const flag of ["", "false"]) {
    const app = fixture({ flag });
    assert.equal((await app.api("chat/conversations", "POST", { partnerId: consultant })).status, 200);
    assert.equal((await app.api("chat/[id]/read", "POST", { messageId: uid(10) })).status, 200);
    assert.deepEqual(app.calls, ["get_or_create_conversation", "human_chat_mark_read"]);
  }
  assert.equal(fixture({ flag: null }).load("lib/chat/maintenance.ts").humanChatMaintenanceResponse(), null);
});
