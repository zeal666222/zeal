const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const runtime = require("react/jsx-runtime");
const { transpileModule, ModuleKind, ScriptTarget, JsxEmit } = require("typescript");
const { NextResponse } = require("next/server");
const { spawnSync } = require("node:child_process");

function load(file, dependencies, globals = {}) {
  const exports = {};
  const source = readFileSync(resolve(__dirname, "..", file), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, jsx: JsxEmit.ReactJSX },
  });
  runInNewContext(outputText, {
    exports, URL, URLSearchParams, console: { error() {}, warn() {} }, ...globals,
    require: (id) => dependencies[id] ?? require(id),
  });
  return exports;
}

const expert = "10000000-0000-4000-8000-000000000001";
const ai = "ai-10000000-0000-4000-8000-000000000002";

test("Messages keeps the archive count and visible rows in sync across mutations, tabs and reload", async () => {
  const rows = [
    { sessionId: expert, partnerName: "Expert Sage", isAI: false, isArchived: false },
    { sessionId: ai, partnerName: "AI Nova", isAI: true, isArchived: true },
  ];
  function mount(archiveUnavailable = false) {
    const hooks = [];
    let cursor;
    let buttons;
    let search;
    let fail = false;
    let fetches = 0;
    const capture = (factory) => (tag, props, key) => {
      if (tag === "button" && props["aria-label"]) buttons.set(props["aria-label"], props.onClick);
      if (tag === "input") search = props.onChange;
      return factory(tag, props, key);
    };
    const { InstagramInboxList } = load("components/chat/InstagramInboxList.tsx", {
      react: {
        useState(initial) {
          const index = cursor++;
          if (!(index in hooks)) hooks[index] = initial;
          return [hooks[index], (value) => { hooks[index] = typeof value === "function" ? value(hooks[index]) : value; }];
        },
        useMemo: (fn) => fn(),
        useEffect() {},
      },
      "react/jsx-runtime": { ...runtime, jsx: capture(runtime.jsx), jsxs: capture(runtime.jsxs) },
      "next/navigation": { usePathname: () => "/chat" },
      "next/link": { __esModule: true, default: ({ href, children }) => createElement("a", { href }, children) },
      "@/hooks/useConversations": { useConversations(_user, _initial, endpoint) {
        assert.match(endpoint, /includeArchived=1/);
        return { conversations: rows, archiveUnavailable, refresh: async () => { fetches++; } };
      } },
      "@/lib/chat/attachment-types": { humanMessageText: (text) => text },
      "@zeal/ui": { cn: (...classes) => classes.filter(Boolean).join(" ") },
      "./ChatExpertPicker": {},
      "framer-motion": { motion: { div: ({ children }) => children }, AnimatePresence: ({ children }) => children },
    }, {
      fetch: async (url, options) => {
        assert.equal(options.method, "PATCH");
        if (fail) return { ok: false };
        const row = rows.find(({ sessionId }) => url === "/api/chat/" + sessionId);
        row.isArchived = JSON.parse(options.body).isArchived;
        return { ok: true };
      },
    });
    function render() {
      cursor = 0;
      buttons = new Map();
      return renderToStaticMarkup(createElement(InstagramInboxList, { currentUserId: "owner", initialConversations: [] }));
    }
    return {
      render, click(label) { render(); assert.ok(buttons.has(label), label); buttons.get(label)(); },
      query(value) { render(); search({ target: { value } }); },
      fail() { fail = true; },
      refreshes: () => fetches,
    };
  }
  const tick = () => new Promise((done) => setImmediate(done));
  let page = mount();
  assert.match(page.render(), /Archived<\/span><span[^>]*>1</);
  assert.match(page.render(), /Expert Sage/);
  assert.doesNotMatch(page.render(), /AI Nova/);
  page.click("Experts");
  page.click("Archive conversation");
  await tick();
  assert.doesNotMatch(page.render(), /Expert Sage/);
  assert.match(page.render(), /Archived<\/span><span[^>]*>2</);
  page.click("AI");
  assert.doesNotMatch(page.render(), /AI Nova/);
  assert.equal(page.refreshes(), 1);

  page = mount();
  page.click("Archived");
  assert.match(page.render(), /Expert Sage/);
  assert.match(page.render(), /AI Nova/);
  page.query("sage");
  assert.match(page.render(), /Expert Sage/);
  assert.doesNotMatch(page.render(), /AI Nova/);
  page.click("Unarchive conversation");
  await tick();
  assert.match(page.render(), /Archived<\/span><span[^>]*>1</);
  page.query("");
  page.click("Unarchive conversation");
  await tick();
  assert.match(page.render(), /No archived chats/);
  page.click("All");
  assert.match(page.render(), /Expert Sage/);
  assert.match(page.render(), /AI Nova/);
  page.fail();
  page.click("Archive conversation");
  await tick();
  assert.match(page.render(), /Could not archive this conversation/);
  assert.equal(rows.filter((row) => row.isArchived).length, 0);

  rows[0].isArchived = undefined;
  const degraded = mount(true);
  assert.match(degraded.render(), /Expert Sage/);
  degraded.click("Archived");
  assert.match(degraded.render(), /Some archive information is unavailable/);
  assert.doesNotMatch(degraded.render(), /No archived chats/);
});

test("archive API scopes expert writes to the authenticated member and forwards AI changes", async () => {
  let userId = null;
  let member = false;
  let failure = false;
  const changes = [];
  const { isChatRoomUuid } = load("lib/chat/read-rpc.ts", { "./attachment-types": {} });
  const { PATCH } = load("app/api/chat/[id]/route.ts", {
    "next/server": { NextResponse },
    "@/lib/chat/read-rpc": { isChatRoomUuid },
    "@/lib/chat/conversation-id": { isAiConversationId: (id) => id.startsWith("ai-") },
    "@/lib/auth": { getUserId: async () => userId },
    "@/lib/auth/access-token": { resolveWorkerAuth: async () => ({ accessToken: "fixture-token" }) },
    "@/lib/chat/worker": { fetchChatWorker: async (path, { headers, body }) => {
      assert.equal(path, "/api/conversations/" + ai);
      assert.equal(headers.Authorization, "Bearer fixture-token");
      assert.deepEqual(JSON.parse(body), { isArchived: true });
      return Response.json({ success: true, updated: true });
    } },
    "@/lib/chat/maintenance": {},
    "@/lib/errors": {
      AppError: class extends Error { constructor(message, status) { super(message); this.status = status; } },
      ErrorCode: {},
      withErrorHandler: (handler) => async (...args) => {
        try { return await handler(...args); } catch (error) {
          if (!error.status) throw error;
          return Response.json({ error: error.message }, { status: error.status });
        }
      },
    },
    "@zeal/database/server": { createServerClientFromCookies: async () => ({
      async rpc(name, params) {
        assert.equal(name, "human_chat_room_access");
        assert.equal(params.p_room, expert);
        return { data: member };
      },
      from(table) {
        assert.equal(table, "ConversationArchive");
        return {
          async upsert(row, options) {
            assert.equal(options.ignoreDuplicates, true);
            changes.push(["archive", row.conversationId, row.userId]);
            return { error: failure };
          },
          delete() {
            return { eq(key, id) {
              assert.equal(key, "conversationId");
              return { async eq(ownerKey, owner) {
                assert.equal(ownerKey, "userId");
                changes.push(["unarchive", id, owner]);
                return { error: failure };
              } };
            } };
          },
        };
      },
    }) },
  });
  const patch = (id, isArchived) => PATCH(new Request("https://zeal.test/api/chat/" + id, {
    method: "PATCH", body: JSON.stringify({ isArchived }),
  }), { params: Promise.resolve({ id }) });
  assert.equal((await patch(expert, true)).status, 401);
  userId = "owner";
  assert.equal((await patch(expert, true)).status, 404);
  assert.deepEqual(changes, []);
  member = true;
  assert.equal((await patch(expert, true)).status, 200);
  assert.equal((await patch(expert, false)).status, 200);
  assert.deepEqual(changes, [["archive", expert, userId], ["unarchive", expert, userId]]);
  failure = true;
  assert.equal((await patch(expert, true)).status, 503);
  assert.equal((await patch(ai, true)).status, 200);
});

test("expert archive persists per participant under PostgreSQL RLS", {
  skip: !process.env.ZEAL_ARCHIVE_FIXTURE_PORT && "requires a fresh disposable loopback PostgreSQL cluster",
}, () => {
  const migrations = resolve(__dirname, "../../../supabase/migrations");
  const read = (file) => readFileSync(resolve(migrations, file), "utf8");
  const phase2 = read("20261215000100_human_chat_phase2.sql");
  const membership = phase2.slice(phase2.indexOf("CREATE FUNCTION public.human_chat_member("),
    phase2.indexOf("CREATE FUNCTION public.human_chat_client_legacy_room("));
  const [owner, partner, outsider] = [1, 2, 3].map((id) => `20000000-0000-4000-8000-00000000000${id}`);
  const db = spawnSync("psql", [
    "-X", "-w", "-h", "127.0.0.1", "-p", process.env.ZEAL_ARCHIVE_FIXTURE_PORT,
    "-U", "zeal_archive_fixture", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt",
  ], {
    encoding: "utf8",
    input: `
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
        $$SELECT current_setting('fixture.actor')::uuid$$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE TABLE public."Conversation" (id uuid PRIMARY KEY, metadata jsonb);
      CREATE TABLE public."ConversationParticipant" (
        "conversationId" uuid REFERENCES public."Conversation"(id), "userId" uuid,
        PRIMARY KEY ("conversationId", "userId")
      );
      ${membership}
      ${read("20261230000100_expert_conversation_archive.sql")}
      INSERT INTO public."Conversation" VALUES ('${expert}', '{}');
      INSERT INTO public."ConversationParticipant" VALUES ('${expert}', '${owner}'), ('${expert}', '${partner}');
      SET ROLE authenticated;
      SET fixture.actor TO '${owner}';
      INSERT INTO public."ConversationArchive" ("conversationId") VALUES ('${expert}'), ('${expert}')
        ON CONFLICT ("userId", "conversationId") DO NOTHING;
      RESET ROLE;
      SET ROLE authenticated;
      SET fixture.actor TO '${owner}';
      SELECT 'owner after new session: ' || count(*) FROM public."ConversationArchive";
      SET fixture.actor TO '${partner}';
      SELECT 'partner before archive: ' || count(*) FROM public."ConversationArchive";
      DELETE FROM public."ConversationArchive" WHERE "userId" = '${owner}';
      INSERT INTO public."ConversationArchive" ("conversationId") VALUES ('${expert}');
      SET fixture.actor TO '${outsider}';
      DO $$BEGIN
        INSERT INTO public."ConversationArchive" ("conversationId") VALUES ('${expert}');
        RAISE EXCEPTION 'non-member was able to archive';
      EXCEPTION WHEN insufficient_privilege THEN NULL;
      END$$;
      SET ROLE anon;
      DO $$BEGIN
        PERFORM 1 FROM public."ConversationArchive";
        RAISE EXCEPTION 'anonymous user was able to read archive';
      EXCEPTION WHEN insufficient_privilege THEN NULL;
      END$$;
      SET ROLE authenticated;
      SET fixture.actor TO '${owner}';
      SELECT 'owner after partner delete attempt: ' || count(*) FROM public."ConversationArchive";
      DELETE FROM public."ConversationArchive" WHERE "conversationId" = '${expert}';
      SELECT 'owner after unarchive: ' || count(*) FROM public."ConversationArchive";
      SET fixture.actor TO '${partner}';
      SELECT 'partner after owner unarchive: ' || count(*) FROM public."ConversationArchive";
    `,
  });
  assert.equal(db.status, 0, db.error?.message ?? db.stderr);
  assert.deepEqual(db.stdout.trim().split(/\r?\n/), [
    "owner after new session: 1", "partner before archive: 0", "owner after partner delete attempt: 1",
    "owner after unarchive: 0", "partner after owner unarchive: 1",
  ]);
});
