const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const test = require("node:test");
const { startBatchBPostgres } = require("./fixtures/batch-b-postgres.cjs");

const postgres = process.env.ZEAL_CHAT_TEST_POSTGRES;
const first = "00000000-0000-4000-8000-000000000001";
const second = "00000000-0000-4000-8000-000000000002";
const author = "00000000-0000-4000-8000-000000000003";
const post = "10000000-0000-4000-8000-000000000001";
const otherPost = "10000000-0000-4000-8000-000000000002";
const comment = "20000000-0000-4000-8000-000000000001";
const reply = "20000000-0000-4000-8000-000000000002";

const migrations = resolve(__dirname, "../../../supabase/migrations");

async function migration(name) {
  return readFile(resolve(migrations, name), "utf8");
}

async function seedLegacy(client) {
  await client.query(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE PUBLICATION supabase_realtime;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
    $$ SELECT nullif(current_setting('fixture.actor', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TABLE public."User"(id uuid PRIMARY KEY, username text, name text, avatar text);
    CREATE TABLE public."Post"(
      id uuid PRIMARY KEY, "authorId" uuid, content text DEFAULT '', "cheerCount" int, "commentCount" int,
      "isArchived" boolean DEFAULT false, "isFlagged" boolean DEFAULT false, "deletedAt" timestamptz,
      "createdAt" timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public."Comment"(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "postId" uuid NOT NULL REFERENCES public."Post" ON DELETE CASCADE,
      "authorId" uuid NOT NULL REFERENCES public."User" ON DELETE CASCADE,
      "parentId" uuid REFERENCES public."Comment" ON DELETE SET NULL,
      content text NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public."Cheer"(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "postId" uuid NOT NULL REFERENCES public."Post" ON DELETE CASCADE,
      "userId" uuid NOT NULL REFERENCES public."User" ON DELETE CASCADE
    );
    CREATE FUNCTION public.increment_comment_count(p_post_id uuid) RETURNS void
      LANGUAGE plpgsql AS $$ BEGIN UPDATE public."Post" SET "commentCount" = 5; END; $$;
    CREATE TABLE public.feed_events (event text, record jsonb, old_record jsonb);
    CREATE FUNCTION public.safe_broadcast(text, text, text, text, jsonb, jsonb) RETURNS void
      LANGUAGE sql AS $$ INSERT INTO public.feed_events VALUES ($2, $5, $6); $$;
    CREATE FUNCTION public.publish_server_event(text, text, jsonb) RETURNS boolean
      LANGUAGE plpgsql AS $$
      BEGIN
        IF current_setting('fixture.publisher_unavailable', true) = 'yes' THEN
          RAISE EXCEPTION 'Realtime unavailable';
        END IF;
        INSERT INTO public.feed_events VALUES ($2, $3->'record', $3->'old_record');
        RETURN true;
      END;
      $$;
    GRANT SELECT ON public."Post", public."Comment", public."Cheer" TO anon, authenticated;
    GRANT UPDATE ON public."Post" TO authenticated;
    CREATE POLICY post_owner_update ON public."Post" FOR UPDATE TO authenticated
      USING ("authorId" = auth.uid()) WITH CHECK ("authorId" = auth.uid());
    CREATE POLICY post_read ON public."Post" FOR SELECT USING (true);
    ALTER TABLE public."Post" ENABLE ROW LEVEL SECURITY;
    CREATE POLICY comment_read ON public."Comment" FOR SELECT USING (true);
    CREATE POLICY cheer_read ON public."Cheer" FOR SELECT USING (true);
    INSERT INTO public."User" VALUES ('${first}', 'first'), ('${second}', 'second'), ('${author}', 'author');
    INSERT INTO public."Post"(id, "authorId", "cheerCount", "commentCount")
      VALUES ('${post}', '${author}', 12, 21), ('${otherPost}', '${author}', 0, 0);
    INSERT INTO public."Comment"(id, "postId", "authorId", content)
      VALUES ('${comment}', '${post}', '${first}', 'Existing comment');
  `);
}

test("post engagement migration on disposable PostgreSQL", { skip: !postgres && "set ZEAL_CHAT_TEST_POSTGRES" }, async (t) => {
  const { sql, stop } = await startBatchBPostgres(postgres, async (client) => {
    await seedLegacy(client);
    await client.query(await migration("20261218000100_post_engagement.sql"));
  });
  t.after(stop);
  const as = (id, query) => sql(`SET ROLE authenticated; SET fixture.actor TO '${id}'; ${query}`);
  const counts = () => sql(`SELECT "cheerCount", "commentCount" FROM public."Post" WHERE id = '${post}'`);
  const cheer = (id, desired) => as(id, `SELECT public.set_post_cheer('${post}', ${desired})`).then(JSON.parse);
  const create = (id, content, parent = "NULL", candidate = "NULL", target = post) => as(id,
    `SELECT public.create_post_comment('${target}', '${content}', ${parent}, ${candidate})`).then(JSON.parse);

  await t.test("a deployment without the legacy broadcaster can still save cheers", async () => {
    await sql("DROP FUNCTION public.safe_broadcast(text, text, text, text, jsonb, jsonb)");
    await assert.rejects(cheer(first, true), {
      code: "42883",
      message: /function public\.safe_broadcast/,
    });
    assert.equal(await counts(), "0|1");

    const repair = resolve(__dirname, "../../../supabase/migrations/20261218000300_restore_engagement_broadcast_helper.sql");
    await sql(await readFile(repair, "utf8"));

    assert.deepEqual(await cheer(first, true), { success: true, cheered: true, cheers: 1 });
    assert.equal(await sql(`SELECT count(*) FROM public.feed_events
      WHERE event = 'UPDATE' AND record->>'id' = '${post}' AND record->>'cheerCount' = '1'`), "1");
    await as(first, `SET fixture.publisher_unavailable TO 'yes'; SELECT public.set_post_cheer('${post}', false)`);
    assert.equal(await counts(), "0|1");
    assert.equal(await sql("SELECT has_function_privilege('authenticated', 'public.safe_broadcast(text,text,text,text,jsonb,jsonb)', 'EXECUTE')"), "f");
  });

  await t.test("repairs legacy totals and protects the derived counters", async () => {
    assert.equal(await counts(), "0|1");
    await as(author, `UPDATE public."Post" SET "cheerCount" = 99 WHERE id = '${post}'`);
    await as(first, `SELECT public.increment_comment_count('${post}')`);
    assert.equal(await counts(), "0|1");
  });

  await t.test("rejects guests and explicit actors; serializes two users and repeated requests", async () => {
    await assert.rejects(sql(`SET ROLE anon; SELECT public.set_post_cheer('${post}', true)`), { code: "42501" });
    await assert.rejects(as(first, `SELECT public.toggle_cheer('${post}', '${second}')`), { code: "42501" });
    const results = await Promise.all([cheer(first, true), cheer(first, true), cheer(second, true)]);
    assert.equal(results.every((result) => result.cheered), true);
    assert.equal(await counts(), "2|1");
    assert.equal(await cheer(first, false).then((result) => result.cheers), 1);
    assert.equal(await cheer(first, false).then((result) => result.cheers), 1);
    const legacy = await as(first, `SELECT public.toggle_cheer('${post}')`).then(JSON.parse);
    assert.deepEqual(legacy, { success: true, cheered: true, cheers: 2 });
    await Promise.all([
      as(first, `SELECT public.toggle_cheer('${post}')`),
      as(first, `SELECT public.toggle_cheer('${post}')`),
    ]);
    assert.equal(await counts(), "2|1");
    await assert.rejects(
      sql(`INSERT INTO public."Cheer" ("postId", "userId") VALUES ('${post}', '${first}')`),
      { code: "23505" },
    );
  });

  await t.test("validates comment input, stores text literally, and retries once across sessions", async () => {
    assert.equal((await create(first, "    ")).error, "invalid_content");
    assert.equal((await create(first, "a".repeat(1001))).error, "invalid_content");
    assert.equal((await create(first, "Wrong post", `'${comment}'`, "NULL", otherPost)).error, "invalid_parent");
    const body = "<script>alert(1)</script> & नमस्ते";
    const results = await Promise.all([
      create(first, body, `'${comment}'`, `'${reply}'`),
      create(first, body, `'${comment}'`, `'${reply}'`),
    ]);
    assert.equal(results[0].comment.content, body);
    assert.equal(results[0].comment.parentId, comment);
    assert.equal(results[0].comment.author.username, "first");
    assert.deepEqual(results[0], results[1]);
    assert.equal((await create(second, body, `'${comment}'`, `'${reply}'`)).error, "comment_conflict");
    await assert.rejects(as(second, `DELETE FROM public."Comment" WHERE id = '${reply}'`), { code: "42501" });
    assert.equal(await counts(), "2|2");
  });

  await t.test("rolls back failed writes and keeps totals through deletion and moderation", async () => {
    await assert.rejects(as(first, `BEGIN; SELECT public.set_post_cheer('${post}', false); SELECT 1/0; COMMIT`), { code: "22012" });
    assert.equal(await counts(), "2|2");
    await sql(`DELETE FROM public."Comment" WHERE id = '${comment}'`);
    assert.equal(await sql(`SELECT "parentId" IS NULL FROM public."Comment" WHERE id = '${reply}'`), "t");
    assert.equal(await counts(), "2|1");
    await sql(`UPDATE public."Post" SET "isArchived" = true WHERE id = '${post}'`);
    assert.equal(await sql(`SET ROLE anon; SELECT count(*) FROM public."Comment" WHERE "postId" = '${post}'`), "0");
    assert.equal((await cheer(first, true)).error, "post_not_found");
    assert.equal((await create(first, "Hidden post")).error, "post_not_found");
    assert.equal(await sql(`SELECT count(*) FROM public.feed_events WHERE event = 'DELETE' AND old_record->>'id' = '${post}'`), "1");
    await sql(`DELETE FROM public."Post" WHERE id = '${post}'`);
    assert.equal(await sql('SELECT count(*) FROM public."Cheer"'), "0");
    assert.equal(await sql('SELECT count(*) FROM public."Comment"'), "0");
  });
});

test("staging rehearsal repairs legacy counters even when the installed broadcaster is broken", { skip: !postgres }, async (t) => {
  const { sql, stop } = await startBatchBPostgres(postgres, seedLegacy);
  t.after(stop);
  const preflight = await readFile(resolve(migrations, "../tools/post_engagement_staging_preflight.sql"), "utf8");
  await sql(await migration("100_feed_broadcast.sql"));
  await sql("DROP FUNCTION public.safe_broadcast(text, text, text, text, jsonb, jsonb)");
  const pending = await migration("20261218000100_post_engagement.sql");

  await assert.rejects(sql(`UPDATE public."Post" SET "cheerCount" = 13 WHERE id = '${post}'`), { code: "42883" });
  await sql(`INSERT INTO public."Cheer" ("postId", "userId") VALUES ('${post}', '${first}'), ('${post}', '${first}')`);
  assert.deepEqual((await sql(preflight)).split("\n").slice(0, 3), ["1|1", "1", "0|0|0"]);
  await assert.rejects(sql(pending), { code: "23505" });
  assert.equal(await sql('SELECT count(*) FROM public."Cheer"'), "2");
  assert.equal(await sql(`SELECT "cheerCount", "commentCount" FROM public."Post" WHERE id = '${post}'`), "12|21");

  // Rehearse the successful path using only the disposable fixture's rows.
  await sql(`DELETE FROM public."Cheer" WHERE id = (SELECT min(id::text)::uuid FROM public."Cheer")`);
  await sql(pending);
  await sql(await migration("20261218000200_public_feed_lookup_index.sql"));
  await sql(await migration("20261218000300_restore_engagement_broadcast_helper.sql"));
  assert.equal(await sql(`SELECT "cheerCount", "commentCount" FROM public."Post" WHERE id = '${post}'`), "1|1");
  const result = await sql(`SET ROLE authenticated; SET fixture.actor TO '${second}'; SELECT public.set_post_cheer('${post}', true)`);
  assert.equal(JSON.parse(result).cheers, 2);
  assert.equal(await sql("SELECT count(*) FROM public.feed_events WHERE event = 'UPDATE'"), "1");
  assert.deepEqual((await sql(preflight)).split("\n").slice(0, 3), ["0|0", "0", "0|0|0"]);
});
