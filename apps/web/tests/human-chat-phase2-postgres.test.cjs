const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { startBatchBPostgres } = require("./fixtures/batch-b-postgres.cjs");

const setupPath = process.env.ZEAL_CHAT_TEST_POSTGRES;
const root = resolve(__dirname, "../../..");
const read = (path) => readFile(resolve(root, path), "utf8");
const migration = "supabase/migrations/20261215000100_human_chat_phase2.sql";
const release = "supabase/release/human-chat-phase2";
const id = (n) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const buyer = id(1), consultant = id(2), outsider = id(3), room = id(900), otherRoom = id(901), legacy = id(902);
const stamp = "2026-12-14T10:00:00.000001Z";

async function seed(client) {
  // Minimal primary schema and intentionally permissive legacy policies. No
  // historical batches, billing objects, providers or credentials are needed.
  await client.query(`
    CREATE ROLE authenticated;
    CREATE ROLE anon;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE SCHEMA realtime;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$SELECT nullif(current_setting('fixture.actor', true), '')::uuid$$;
    CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql STABLE AS
      $$SELECT current_setting('fixture.topic', true)$$;
    CREATE TABLE public."Conversation" (id uuid PRIMARY KEY, metadata jsonb);
    CREATE TABLE public."ConversationParticipant" (
      "conversationId" uuid REFERENCES public."Conversation" ON DELETE CASCADE, "userId" uuid,
      "lastReadAt" timestamptz, PRIMARY KEY ("conversationId", "userId")
    );
    CREATE TABLE public."Message" (
      id uuid PRIMARY KEY, "conversationId" uuid REFERENCES public."Conversation", "senderId" uuid,
      content text NOT NULL, type text, "createdAt" timestamptz NOT NULL DEFAULT now(), "editedAt" timestamptz, "deletedAt" timestamptz
    );
    CREATE TABLE realtime.messages (topic text, extension text, event text, payload jsonb, private boolean);
    CREATE FUNCTION realtime.send(payload jsonb, event text, topic text, private boolean) RETURNS void LANGUAGE sql AS
      $$INSERT INTO realtime.messages VALUES ($3, 'broadcast', $2, $1, $4)$$;
    CREATE FUNCTION public.publish_server_event(text,text,jsonb) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
    REVOKE ALL ON FUNCTION public.publish_server_event(text,text,jsonb) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public.publish_server_event(text,text,jsonb) TO service_role;
    CREATE FUNCTION public.broadcast_message_changes() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM realtime.send('{}', 'INSERT', 'fixture-legacy', true); RETURN NEW; END; $$;
    CREATE FUNCTION public.broadcast_message_to_inboxes() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN PERFORM realtime.send('{}', 'INSERT', 'fixture-legacy-inbox', true); RETURN NEW; END; $$;
    CREATE TRIGGER trg_broadcast_message AFTER INSERT OR UPDATE OR DELETE ON public."Message" FOR EACH ROW EXECUTE FUNCTION public.broadcast_message_changes();
    CREATE TRIGGER trg_broadcast_message_to_inboxes AFTER INSERT ON public."Message" FOR EACH ROW EXECUTE FUNCTION public.broadcast_message_to_inboxes();
    ALTER TABLE public."Conversation" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public."Message" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public."ConversationParticipant" ENABLE ROW LEVEL SECURITY;
    ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA realtime, auth TO authenticated, anon;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."Message", public."ConversationParticipant", public."Conversation" TO authenticated;
    GRANT SELECT, INSERT ON realtime.messages TO authenticated, anon;
    CREATE POLICY fixture_messages ON public."Message" FOR ALL TO authenticated USING (true) WITH CHECK (true);
    CREATE POLICY fixture_members ON public."ConversationParticipant" FOR ALL TO authenticated USING (true) WITH CHECK (true);
    CREATE POLICY fixture_conversations ON public."Conversation" FOR ALL TO authenticated USING (true) WITH CHECK (true);
    CREATE POLICY fixture_realtime ON realtime.messages FOR ALL TO authenticated, anon USING (true) WITH CHECK (true);
    CREATE POLICY fixture_existing_write_guard ON realtime.messages AS RESTRICTIVE FOR INSERT TO authenticated, anon
      WITH CHECK (split_part(realtime.topic(), ':', 1) NOT IN ('room', 'user'));
    INSERT INTO public."Conversation" VALUES ('${room}', NULL), ('${otherRoom}', NULL), ('${legacy}', '{"aiConsultantId":"legacy-id"}');
    INSERT INTO public."ConversationParticipant" ("conversationId", "userId") VALUES
      ('${room}', '${buyer}'), ('${room}', '${consultant}'), ('${otherRoom}', '${buyer}'), ('${legacy}', '${buyer}');
    INSERT INTO public."Message" (id,"conversationId","senderId",content,type,"createdAt")
    SELECT ('00000000-0000-4000-8000-' || lpad(to_hex(n), 12, '0'))::uuid, '${room}',
      CASE WHEN n % 2 = 0 THEN '${consultant}'::uuid ELSE '${buyer}'::uuid END, 'synthetic ' || n, 'text', '${stamp}'
    FROM generate_series(10, 459) n;
    INSERT INTO public."Message" VALUES ('${id(800)}','${otherRoom}','${buyer}','other room','text','${stamp}',NULL,NULL);
    TRUNCATE realtime.messages;
  `);
}

test("Human Chat Phase 2 on a disposable PostgreSQL cluster", { skip: !setupPath && "set ZEAL_CHAT_TEST_POSTGRES to the local embedded-postgres dependency path" }, async (t) => {
  const db = await startBatchBPostgres(setupPath, seed);
  t.after(db.stop);
  await db.sql(await read(`${release}/diagnostics.sql`));
  await db.sql(await read(migration));
  await db.sql(await read(`${release}/verify.sql`));

  const as = (actor, statement, role = "authenticated", topic = "") => db.sql(
    `BEGIN; SET LOCAL ROLE ${role}; SET LOCAL fixture.actor = '${actor}'; SET LOCAL fixture.topic = '${topic}'; ${statement}; COMMIT;`,
  );
  const history = async (actor, cursor) => JSON.parse(await as(actor, `SELECT public.human_chat_history('${room}', ${
    cursor ? `'${cursor.createdAt}', '${cursor.id}'` : "NULL, NULL"}, 100)`));

  await t.test("tuple history continues past 200 equal timestamps and a missed multi-page window", async () => {
    const received = [];
    let page = await history(buyer);
    for (;;) {
      received.push(...page.messages.map((message) => message.id));
      if (!page.hasMore) break;
      page = await history(buyer, page.messages.at(-1));
    }
    assert.deepEqual(received, Array.from({ length: 450 }, (_, offset) => id(459 - offset)));
    assert.deepEqual(await history(outsider), { isParticipant: false, hasMore: false, messages: [] });
    const oldCheckpoint = received[324];
    let recovered = [];
    page = await history(consultant);
    while (!page.messages.some(({ id }) => id === oldCheckpoint)) {
      recovered.push(...page.messages.map(({ id }) => id));
      page = await history(consultant, page.messages.at(-1));
    }
    recovered.push(...page.messages.slice(0, page.messages.findIndex(({ id }) => id === oldCheckpoint)).map(({ id }) => id));
    assert.deepEqual(recovered, received.slice(0, 324));
  });

  await t.test("unread last sender and read tuple are durable, monotonic and scoped to the caller", async () => {
    const inbox = async (actor) => JSON.parse(await as(actor, `SELECT row_to_json(s) FROM public.human_chat_inbox_summary() s WHERE s.id = '${room}'`));
    assert.equal((await inbox(buyer)).unreadCount, 225);
    assert.equal((await inbox(buyer)).lastMessageSenderId, buyer);
    assert.equal(await as(buyer, `SELECT public.human_chat_mark_read('${room}', '${id(230)}')`), "t");
    assert.equal(await as(buyer, `SELECT public.human_chat_mark_read('${room}', '${id(229)}')`), "t");
    assert.equal((await inbox(buyer)).unreadCount, 114);
    assert.equal((await inbox(consultant)).unreadCount, 225);
    const receipts = JSON.parse(await as(consultant, `SELECT public.human_chat_read_state('${room}')`));
    assert.equal(receipts.find((row) => row.userId === buyer).lastReadMessageId, id(230));
    assert.equal(await as(outsider, `SELECT public.human_chat_mark_read('${room}', '${id(459)}')`), "f");
    assert.equal(await as(buyer, `SELECT public.human_chat_mark_read('${room}', '${id(800)}')`), "f");
    assert.equal(await as(outsider, `SELECT count(*) FROM public."Message" WHERE "conversationId" = '${room}'`), "0");
    assert.equal(await as(outsider, `SELECT count(*) FROM public."ConversationParticipant" WHERE "conversationId" = '${room}'`), "0");
    assert.equal(await as(buyer, `WITH changed AS (UPDATE public."ConversationParticipant" SET "lastReadAt"=now() WHERE "conversationId" = '${room}' RETURNING 1) SELECT count(*) FROM changed`), "0");
    await assert.rejects(as(outsider, `INSERT INTO public."ConversationParticipant" VALUES ('${room}', '${outsider}', NULL, NULL)`), /row-level security/);
    await assert.rejects(as(buyer, `UPDATE public."Conversation" SET metadata = '{"aiConsultantId":"fake"}' WHERE id = '${room}'`), /server-managed/);
  });

  await t.test("only trusted senders can persist, concurrent retries publish once, and legacy trigger behavior survives", async () => {
    const messageId = id(1000);
    const store = `SELECT public.human_chat_store_message('${room}','${buyer}','${messageId}','hello')`;
    const replay = await Promise.all([as("", store, "service_role"), as("", store, "service_role")]);
    assert.deepEqual(JSON.parse(replay[0]), JSON.parse(replay[1]));
    assert.equal(await db.sql(`SELECT count(*) FROM public."Message" WHERE id = '${messageId}'`), "1");
    const events = JSON.parse(await db.sql("SELECT jsonb_agg(jsonb_build_object('topic',topic,'private',private,'payload',payload) ORDER BY topic) FROM realtime.messages"));
    assert.deepEqual(events.map(({ topic }) => topic), [`room:${room}:messages`, `user:${buyer}:inbox`, `user:${consultant}:inbox`]);
    assert(events.every(({ private: secure, payload }) => secure && payload.type === "INSERT" && payload.record.id === messageId));
    assert.equal(await as("", store.replace("'hello'", "'different'"), "service_role"), "");
    assert.equal(await as("", store.replace(buyer, outsider), "service_role"), "");
    await assert.rejects(as(buyer, store), /permission denied/);
    await assert.rejects(as(buyer, `INSERT INTO public."Message" (id,"conversationId","senderId",content) VALUES ('${id(1001)}','${room}','${buyer}','bypass')`), /row-level security/);
    assert.equal(await as(consultant, `SELECT public.human_chat_own_message('${room}','${messageId}')`), "");
    assert.equal(JSON.parse(await as(buyer, `SELECT public.human_chat_own_message('${room}','${messageId}')`)).id, messageId);
    await db.sql(`INSERT INTO public."Message" (id,"conversationId","senderId",content) VALUES ('${id(1001)}','${legacy}','${buyer}','legacy fixture')`);
    assert.equal(await db.sql("SELECT count(*) FROM realtime.messages WHERE topic LIKE 'fixture-legacy%'"), "2");
  });

  await t.test("private Presence accepts room members only and all protected browser Broadcast writes fail", async () => {
    const topic = `chat-presence:${room}`;
    const insert = (extension) => `INSERT INTO realtime.messages VALUES (realtime.topic(),'${extension}','test','{}',true)`;
    await as(buyer, insert("presence"), "authenticated", topic);
    assert.equal(await as(consultant, `SELECT count(*) FROM realtime.messages WHERE topic = '${topic}'`, "authenticated", topic), "1");
    assert.equal(await as(outsider, `SELECT count(*) FROM realtime.messages WHERE topic = '${topic}'`, "authenticated", topic), "0");
    await assert.rejects(as(outsider, insert("presence"), "authenticated", topic), /row-level security/);
    await assert.rejects(as("", insert("presence"), "anon", topic), /row-level security/);
    for (const target of [topic, `room:${room}:messages`, `user:${buyer}:inbox`, `presence:room:${room}:typing`]) {
      await assert.rejects(as(buyer, insert("broadcast"), "authenticated", target), /row-level security/);
    }
  });

  await t.test("rollback preserves rows and cursors and restores the original triggers", async () => {
    const before = await db.sql('SELECT count(*) FROM public."Message"');
    await db.sql(await read(`${release}/rollback.sql`));
    assert.equal(await db.sql('SELECT count(*) FROM public."Message"'), before);
    assert.equal(await db.sql(`SELECT "lastReadMessageId" FROM public."ConversationParticipant" WHERE "conversationId" = '${room}' AND "userId" = '${buyer}'`), id(230));
    assert.equal(await db.sql("SELECT count(*) FROM pg_trigger WHERE tgname = 'trg_broadcast_message' AND tgqual IS NULL"), "1");
    await db.sql('CREATE INDEX zeal_message_room_created_id_idx ON public."Message" ("conversationId", "createdAt" DESC, id DESC)');
    await db.sql(await read(migration));
    await db.sql(await read(`${release}/verify.sql`));
    assert.equal(await db.sql("SELECT to_regclass('public.zeal_human_message_cursor_idx') IS NULL"), "t");
  });
});
