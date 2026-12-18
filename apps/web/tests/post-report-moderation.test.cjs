const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { join, resolve } = require("node:path");
const { test } = require("node:test");
const { startBatchBPostgres } = require("./fixtures/batch-b-postgres.cjs");

const postgres = process.env.ZEAL_CHAT_TEST_POSTGRES;
const migrations = resolve(__dirname, "../../../supabase/migrations");
const reporter = "00000000-0000-4000-8000-000000000001";
const second = "00000000-0000-4000-8000-000000000002";
const reviewer = "00000000-0000-4000-8000-000000000003";
const post = "10000000-0000-4000-8000-000000000001";

async function tableDefinition(file, table) {
  const source = await readFile(join(migrations, file), "utf8");
  const start = source.indexOf(`CREATE TABLE IF NOT EXISTS public."${table}" (`);
  assert.notEqual(start, -1);
  return source.slice(start, source.indexOf("\n);", start) + 3);
}

for (const [shape, baseline] of [
  ["contentId", "0000_consolidated_idempotent.sql"],
  ["targetId", "1202_content_moderation.sql"],
]) {
  test(`post moderation persists and resolves reports with ${shape}`, { skip: !postgres }, async (t) => {
    const db = await startBatchBPostgres(postgres, async (client) => {
      await client.query(`
        CREATE ROLE anon;
        CREATE ROLE authenticated;
        CREATE ROLE service_role BYPASSRLS;
        CREATE TABLE public."User" (id uuid PRIMARY KEY, name text, username text);
        CREATE TABLE public."Post" (id uuid PRIMARY KEY, "deletedAt" timestamptz,
          "isArchived" boolean NOT NULL DEFAULT false, "isFlagged" boolean DEFAULT false);
        ${await tableDefinition(baseline, "ContentReport")}
        ${await tableDefinition("0000_consolidated_idempotent.sql", "Notification")}
        ALTER TABLE public."ContentReport" ENABLE ROW LEVEL SECURITY;
        GRANT SELECT ON public."Post", public."User", public."ContentReport" TO service_role;
        INSERT INTO public."User" VALUES ('${reporter}', 'Reporter', 'reporter'),
          ('${second}', 'Second', 'second'), ('${reviewer}', 'Reviewer', 'reviewer');
        INSERT INTO public."Post" (id) VALUES ('${post}');
      `);
      await client.query(await readFile(join(migrations, "20261218000400_post_report_moderation.sql"), "utf8"));
    });
    t.after(db.stop);

    function report(actor, role = "service_role") {
      return db.sql(`SET ROLE ${role}; SELECT public.record_post_report('${post}', '${actor}', 'spam', 'details');`);
    }
    function moderate(action) {
      return db.sql(`SET ROLE service_role; SELECT public.moderate_reported_posts(ARRAY['${post}']::uuid[], '${reviewer}', '${action}');`);
    }

    for (const role of ["anon", "authenticated"]) {
      await assert.rejects(report(reporter, role), { code: "42501" });
      await assert.rejects(db.sql(`SET ROLE ${role}; SELECT * FROM public.pending_post_reports;`), { code: "42501" });
      await assert.rejects(db.sql(`SET ROLE ${role}; SELECT public.moderate_reported_posts(ARRAY['${post}']::uuid[], '${reviewer}', 'reject');`), { code: "42501" });
    }

    const attempts = (await Promise.all([report(reporter), report(reporter)])).map(JSON.parse);
    assert.equal(attempts[0].id, attempts[1].id);
    assert.deepEqual(attempts.map((result) => result.duplicate).sort(), [false, true]);
    assert.equal(attempts.find((result) => !result.duplicate).notificationSaved, true);
    assert.equal(await db.sql(`SELECT "userId", type FROM public."Notification";`), `${reporter}|system`);
    assert.equal(await db.sql(`SET ROLE service_role; SELECT username, reason FROM public.pending_post_reports;`), "reporter|spam");
    assert.equal(await db.sql(`SELECT "isFlagged", "isArchived" FROM public."Post";`), "f|f");

    assert.equal(JSON.parse(await report(second)).duplicate, false);
    await moderate("dismiss");
    assert.equal(await db.sql(`SELECT count(*) FROM public.post_report_records WHERE status = 'dismissed'
      AND "reviewedBy" = '${reviewer}' AND "reviewedAt" IS NOT NULL;`), "2");
    assert.equal(await db.sql(`SELECT count(*) FROM public.pending_post_reports;`), "0");

    await db.sql(`ALTER TABLE public."Notification" ADD CHECK (type <> 'system') NOT VALID;`);
    assert.equal(JSON.parse(await report(reporter)).notificationSaved, false);
    assert.equal(await db.sql(`SELECT description FROM public.post_report_records WHERE status = 'pending';`), "details");
    await moderate("reject");
    assert.equal(await db.sql(`SELECT "isArchived" FROM public."Post";`), "t");
    assert.equal(await db.sql(`SELECT count(*) FROM public.post_report_records WHERE status = 'resolved';`), "1");
    assert.deepEqual(JSON.parse(await report(reporter)), { error: "post_not_found" });
    await moderate("restore");
    assert.equal(await db.sql(`SELECT "isArchived" FROM public."Post";`), "f");
  });
}
