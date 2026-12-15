const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { startBatchBPostgres, seedStorage } = require("./fixtures/batch-b-postgres.cjs");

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

test("paid Human Chat transactions on disposable PostgreSQL", { skip: !setupPath && "set ZEAL_CHAT_TEST_POSTGRES" }, async (t) => {
  const db = await startBatchBPostgres(setupPath, async (client) => {
    await seed(client);
    await seedStorage(client);
    await client.query(`
      CREATE TABLE public."User" (id uuid PRIMARY KEY);
      INSERT INTO public."User" VALUES ('${buyer}'),('${consultant}'),('${outsider}');
      CREATE TABLE public."Consultant" (id uuid PRIMARY KEY, "userId" uuid UNIQUE, status text, "isActive" bool,
        "chatRate" double precision, "perMinuteRate" double precision, earnings double precision DEFAULT 0, "updatedAt" timestamptz DEFAULT now());
      INSERT INTO public."Consultant" (id,"userId",status,"isActive","chatRate","perMinuteRate") VALUES ('${id(4)}','${consultant}','VERIFIED',true,10,22);
      CREATE TABLE public."Wallet" (id uuid PRIMARY KEY, "userId" uuid UNIQUE, balance double precision, escrow double precision DEFAULT 0,
        version int NOT NULL DEFAULT 0, "updatedAt" timestamptz DEFAULT now());
      INSERT INTO public."Wallet" (id,"userId",balance,escrow) VALUES ('${id(11)}','${buyer}',25,7),('${id(12)}','${consultant}',0,0),('${id(13)}','${outsider}',100,0);
      CREATE TABLE public."Transaction" (id uuid PRIMARY KEY, "walletId" uuid, type text, amount double precision, balance double precision,
        description text, "referenceId" text UNIQUE);
      CREATE TABLE public."CallSession" (id uuid DEFAULT gen_random_uuid() PRIMARY KEY,"conversationId" uuid,"userId" uuid,"bookingId" uuid,"isAI" boolean,status text,amount double precision DEFAULT 0);
      INSERT INTO public."ConversationParticipant" ("conversationId","userId") VALUES ('${otherRoom}','${consultant}');
    `);
  });
  t.after(db.stop);
  const phase3 = await read("supabase/migrations/20261215000200_human_chat_settlement.sql");
  const phase4 = await read("supabase/migrations/20261215000300_human_chat_attachments.sql");
  await assert.rejects(db.sql(phase3), /preflight|Phase 2/i);
  await assert.rejects(db.sql(phase4), /prerequisites/);
  await db.sql(await read(migration));
  await assert.rejects(db.sql(phase4), /prerequisites/);
  await db.sql(phase3);
  // Phase 3 web can continue operating against the additive Phase 4 schema.
  const legacySend = `SELECT public.human_chat_send_customer('${room}','${buyer}','${id(1499)}','fixture',NULL)->>'error'`;
  assert.equal(await db.sql(legacySend), "paid_chat_disabled");
  await db.sql(phase4);
  assert.equal(await db.sql(legacySend), "paid_chat_disabled");
  await db.sql(await read("supabase/release/human-chat-phase4/verify.sql"));
  await assert.rejects(db.sql(await read(`${release}/rollback.sql`)), /would break installed billing or attachments/);
  await t.test("legacy inventory classifies reference candidates without outputting urls or identities", async () => {
    const objectKey = `uploads/${buyer}/${id(1497)}.png`;
    const candidate = "https://dvnjzwvclulwgmsdssty.supabase.co/storage/v1/object/public/public-media/" + objectKey;
    await db.sql(`
      INSERT INTO storage.buckets VALUES ('public-media','public-media',true,NULL,NULL);
      INSERT INTO storage.objects VALUES ('public-media','${objectKey}');
      SELECT public.human_chat_store_message('${room}','${buyer}','${id(1497)}','![fixture](${candidate})');
      SELECT public.human_chat_store_message('${room}','${consultant}','${id(1498)}','[fixture](${candidate}) [unknown](https://outside.invalid/other)');
      INSERT INTO public."Message" (id,"conversationId","senderId",content,type)
      VALUES ('${id(1496)}','${legacy}','${buyer}','![legacy AI](${candidate})','text');
    `);
    const inventory = await db.sql(await read("supabase/release/human-chat-phase5/legacy-attachment-inventory.sql"));
    assert.equal(inventory, [
      "primary-supabase|candidate-storage-record|f|1|1|1",
      "primary-supabase|sender-mismatch|f|1|1|1",
      "unclassified|unverified-host|f|1|1|1",
    ].join("\n"));
  });
  const service = async (query) => JSON.parse(await db.sql(`BEGIN; SET LOCAL ROLE service_role; SELECT ${query}; COMMIT;`));
  const send = (target, message, accepted = "1000") => service(`public.human_chat_send_customer('${target}','${buyer}','${id(message)}','fixture chat',${accepted})`);
  const control = (session, action, actor = buyer) => service(`public.human_chat_paid_control('${room}','${actor}','${session}','${action}')`);
  const advance = (session, interval) => db.sql(`UPDATE public."HumanChatPaidSession" SET last_seen_at=clock_timestamp()-interval '${interval}' WHERE id='${session}'`);
  const money = () => db.sql(`SELECT balance,escrow,version FROM public."Wallet" WHERE id IN ('${id(11)}','${id(12)}') ORDER BY id`);
  let session;

  await t.test("private attachments are bound once and scoped to current participants", async () => {
    const file = id(1500), reply = id(1501), pending = id(1502), orphan = id(1503), wrongRoom = id(1504);
    const messageId = id(1510), replyId = id(1511);
    const as = (actor, query, role = "authenticated") => db.sql(
      `BEGIN; SET LOCAL ROLE ${role}; SET LOCAL fixture.actor = '${actor}'; ${query}; COMMIT;`,
    );
    const sendFile = (message, files, actor = buyer, customer = true) => service(
      `public.human_chat_send_with_attachments('${room}','${actor}','${message}','',
        ARRAY[${files.map((key) => "'" + key + "'").join(",")}]::uuid[],${customer},NULL)`,
    );
    await db.sql(`
      INSERT INTO public."HumanChatAttachment"(id, room_id, uploader_id, name, mime, size, digest, state)
      VALUES ('${file}','${room}','${buyer}','demo.txt','text/plain',11,repeat('a',64),'ready'),
        ('${reply}','${room}','${consultant}','reply.txt','text/plain',12,repeat('b',64),'ready'),
        ('${pending}','${room}','${buyer}','pending.txt','text/plain',8,repeat('c',64),'pending'),
        ('${orphan}','${room}','${buyer}','unused.txt','text/plain',8,repeat('c',64),'ready'),
        ('${wrongRoom}','${otherRoom}','${buyer}','other.txt','text/plain',8,repeat('c',64),'ready');
      INSERT INTO storage.buckets VALUES ('unrelated','unrelated',true,NULL,NULL);
      INSERT INTO storage.objects VALUES ('human-chat-private','fixture'), ('unrelated','fixture');
    `);
    assert.equal(await db.sql("SELECT public FROM storage.buckets WHERE id='human-chat-private'"), "f");
    for (const role of ["authenticated", "anon"]) {
      assert.equal(await as(buyer, "SELECT bucket_id FROM storage.objects ORDER BY bucket_id", role), "public-media\nunrelated");
      await assert.rejects(as(buyer, "INSERT INTO storage.objects VALUES ('human-chat-private','direct')", role), /row-level security/);
      assert.equal(await as(buyer, `WITH changed AS (UPDATE storage.buckets SET public=true
        WHERE id='human-chat-private' RETURNING 1) SELECT count(*) FROM changed`, role), "0");
    }
    await assert.rejects(as(buyer, 'SELECT * FROM public."HumanChatAttachment"'), /permission denied/);
    await assert.rejects(as("", `SELECT * FROM public.human_chat_attachment_access('${room}','${file}')`, "anon"), /permission denied/);
    const access = (actor, attachment, target = room) => as(actor,
      `SELECT count(*) FROM public.human_chat_attachment_access('${target}','${attachment}')`);
    assert.equal(await access(buyer, file), "0");
    assert.equal((await sendFile(messageId, [file])).error, "paid_chat_disabled");
    assert.equal(await db.sql(`SELECT count(*) FROM public."Message" WHERE id='${messageId}'`), "0");
    assert.equal(await db.sql(`SELECT count(*) FROM public."HumanChatAttachment" WHERE message_id IS NOT NULL`), "0");
    await db.sql(`UPDATE public."Consultant" SET "chatRate"=0 WHERE "userId"='${consultant}'`);
    assert.equal((await sendFile(messageId, [file, pending])).error, "attachments_unavailable");
    assert.equal((await sendFile(messageId, [file, reply])).error, "attachments_unavailable");
    assert.equal((await sendFile(messageId, [wrongRoom])).error, "attachments_unavailable");
    assert.equal((await sendFile(messageId, [file], outsider)).error, "forbidden");
    await assert.rejects(as(buyer, `SELECT public.human_chat_send_with_attachments('${room}','${buyer}','${messageId}','',ARRAY['${file}']::uuid[],true,NULL)`), /permission denied/);
    const results = await Promise.all([sendFile(messageId, [file]), sendFile(messageId, [file])]);
    assert(results.every(({ message }) => message?.content === "[Attachment]" && message.attachments[0].id === file));
    assert.equal(await db.sql(`SELECT count(*) FROM public."Message" WHERE id='${messageId}'`), "1");
    assert.equal((await sendFile(messageId, [orphan])).error, "message_conflict");
    assert.equal((await sendFile(id(1512), [file])).error, "attachments_unavailable");
    assert.equal((await sendFile(replyId, [reply], consultant, false)).message.attachments[0].id, reply);
    assert.equal(await access(consultant, file), "1");
    assert.equal(await access(buyer, reply), "1");
    assert.equal(await access(outsider, file), "0");
    assert.equal(await access(buyer, file, otherRoom), "0");
    assert.equal(await as(consultant, `SELECT id FROM public.human_chat_attachment_list('${room}',ARRAY['${messageId}']::uuid[])`), file);
    assert.equal(await as(outsider, `SELECT count(*) FROM public.human_chat_attachment_list('${room}',ARRAY['${messageId}']::uuid[])`), "0");
    await db.sql(`DELETE FROM public."ConversationParticipant" WHERE "conversationId"='${room}' AND "userId"='${consultant}'`);
    assert.equal(await access(consultant, file), "0");
    await db.sql(`INSERT INTO public."ConversationParticipant" ("conversationId","userId") VALUES ('${room}','${consultant}')`);
    await db.sql(`UPDATE public."Message" SET "deletedAt"=now() WHERE id='${messageId}'`);
    assert.equal(await access(buyer, file), "0");

    await db.sql(`UPDATE public."HumanChatAttachment" SET cleanup_after=now()-interval '1 second' WHERE id IN ('${pending}','${orphan}','${file}')`);
    const claim = 'SELECT jsonb_agg(id ORDER BY id) FROM public.human_chat_claim_orphan_uploads()';
    const claimed = await Promise.all([as(buyer, claim, "service_role"), as(buyer, claim, "service_role")]);
    assert.deepEqual(claimed.filter(Boolean).flatMap(JSON.parse).sort(), [pending, orphan]);
    assert.equal((await sendFile(id(1512), [orphan])).error, "attachments_unavailable");
    await db.sql(`UPDATE public."HumanChatAttachment" SET cleanup_after=now()-interval '1 second' WHERE id='${orphan}'`);
    assert.deepEqual(JSON.parse(await as(buyer, claim, "service_role")), [orphan]);
    assert.equal(await db.sql('SELECT count(*) FROM public."HumanChatPaidSession"'), "0");
    await db.sql(`UPDATE public."Consultant" SET "chatRate"=10 WHERE "userId"='${consultant}'`);
  });

  await t.test("disabled pricing, exact quote, concurrent start, replay, and a failed first insert", async () => {
    assert.equal((await send(room, 1100)).error, "paid_chat_disabled");
    await db.sql(`INSERT INTO public."HumanChatBillingPolicy" (singleton,enabled,model,fee_bps,fee_rounding,minimum_minutes,gap_seconds,idle_seconds,max_minutes)
      VALUES (true,true,'postpaid_completed_minutes',2000,'nearest_paise_per_minute',1,90,180,10)`);
    assert.equal((await send(room,1100)).error,'paid_chat_disabled');
    assert.equal(await service('public.human_chat_paid_expire()'),0);
    assert.equal((await send(room, 1100, "900")).error, "rate_confirmation_required");
    await db.sql(`CREATE FUNCTION public.fixture_fail_message() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.id='${id(1100)}' THEN RAISE EXCEPTION 'fixture message failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fixture_fail_message BEFORE INSERT ON public."Message" FOR EACH ROW EXECUTE FUNCTION public.fixture_fail_message();`);
    await assert.rejects(send(room, 1100), /fixture message failure/);
    assert.equal(await db.sql('SELECT count(*) FROM public."HumanChatPaidSession"'), "0");
    const replies = await Promise.all([send(room, 1101), send(room, 1101), send(room, 1102)]);
    session = replies[0].billing.sessionId;
    assert(replies.every((reply) => reply.billing.sessionId === session && reply.billing.rate === 10));
    assert.equal(await db.sql('SELECT count(*) FROM public."HumanChatPaidSession"'), "1");
    assert.equal(await db.sql(`SELECT count(*) FROM public."Message" WHERE id IN ('${id(1101)}','${id(1102)}')`), "2");
    assert.equal((await send(otherRoom, 1103)).error, "active_session_exists");
    assert.equal(await money(), "25|7|0\n0|0|0");
    await assert.rejects(db.sql(`INSERT INTO public."CallSession" ("conversationId","userId","isAI",status) VALUES ('${room}','${buyer}',false,'CONNECTED')`), /first-message transaction/);
  });

  await t.test("injected ledger failure rolls back both wallets; concurrent heartbeats charge each minute only once", async () => {
    assert.equal((await control(session, 'heartbeat', outsider)).error, 'forbidden');
    assert.equal((await control(session, 'heartbeat', consultant)).error, 'forbidden');
    await advance(session,'61 seconds');
    await db.sql(`CREATE FUNCTION public.fixture_fail_credit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.type='COMMISSION' THEN RAISE EXCEPTION 'fixture credit failure'; END IF; RETURN NEW; END $$;
      CREATE TRIGGER fixture_fail_credit BEFORE INSERT ON public."Transaction" FOR EACH ROW EXECUTE FUNCTION public.fixture_fail_credit();`);
    await assert.rejects(control(session,'heartbeat'), /fixture credit failure/);
    assert.equal(await money(), "25|7|0\n0|0|0");
    assert.equal(await db.sql('SELECT count(*) FROM public."Transaction"'), "0");
    await db.sql('DROP TRIGGER fixture_fail_credit ON public."Transaction"');
    const beats = await Promise.all([control(session,'heartbeat'),control(session,'heartbeat'),control(session,'heartbeat')]);
    assert(beats.every((beat) => beat.cost === 10 && beat.minutesBilled === 1));
    assert.equal(await money(), "15|7|1\n8|0|1");
    assert.equal(await db.sql('SELECT earnings FROM public."Consultant"'), "8");
  });

  await t.test("pause, resume and expiry do not bill unobserved time; settlement mismatch can be repaired and retried", async () => {
    assert.equal((await control(session,'pause')).state,'paused');
    await advance(session,'115 seconds');
    assert.equal((await control(session,'resume')).cost,10);
    await advance(session,'115 seconds');
    assert.equal((await control(session,'heartbeat')).state,'paused');
    await db.sql(`UPDATE public."Transaction" SET amount=9 WHERE "referenceId"='human-chat:${session}:1:earning'`);
    const pending = await control(session,'end');
    assert.equal(pending.state,'settlement_pending');
    assert.equal(await money(), "15|7|1\n8|0|1");
    await db.sql(`UPDATE public."Transaction" SET amount=8 WHERE "referenceId"='human-chat:${session}:1:earning'`);
    const ended = await control(session,'end');
    assert.equal(ended.cost,10);
    assert.equal(ended.state,'ended');
    assert.equal((await control(session,'end')).cost,10);
    assert.equal((await send(room,1101)).billing,null);
    const newSession = (await send(room,1104)).billing.sessionId;
    await advance(newSession,'181 seconds');
    assert.equal(await service('public.human_chat_paid_expire()'),1);
    assert.equal((await control(newSession,'heartbeat')).cost,0);
    assert.equal(await money(), "15|7|1\n8|0|1");
  });

  await t.test("insufficient funds stop at committed minutes and never overdraw or release another hold", async () => {
    const poorSession = (await send(room,1105)).billing.sessionId;
    await advance(poorSession,'62 seconds');
    assert.equal((await control(poorSession,'heartbeat')).cost,10);
    await advance(poorSession,'62 seconds');
    const ended = await control(poorSession,'heartbeat');
    assert.equal(ended.state,'ended');
    assert.equal(ended.reason,'insufficient_balance');
    assert.equal(ended.cost,10);
    assert.equal((await send(room,1106)).error,'insufficient_balance');
    assert.equal(await money(), "5|7|2\n16|0|2");
    assert.equal(await db.sql(`SELECT count(*) FROM public."Message" WHERE id='${id(1106)}'`),"0");
    await assert.rejects(db.sql(`BEGIN; SET LOCAL ROLE authenticated; SELECT public.human_chat_paid_control('${room}','${buyer}','${poorSession}','end'); COMMIT;`), /permission denied/);
  });

  await t.test("verification and stop-and-drain rollback preserve committed finance rows", async () => {
    const folder = "supabase/release/human-chat-phase3";
    await db.sql(await read(`${folder}/preflight.sql`));
    await db.sql(await read(`${folder}/verify.sql`));
    assert.equal(await db.sql(await read(`${folder}/reconciliation.sql`)), "");
    const before = await money();
    await db.sql(await read(`${folder}/rollback.sql`));
    assert.equal((await send(room,1107)).error,"paid_chat_disabled");
    assert.equal(await money(),before);
    assert.equal(await db.sql('SELECT count(*) FROM public."HumanChatChargedMinute"'),"2");
  });
});
