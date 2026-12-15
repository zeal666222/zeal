const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { ModuleKind, ScriptTarget, transpileModule } = require("typescript");

const owner = randomUUID();
const otherOwner = randomUUID();
const draft = (ownerId = owner) => {
  const key = `posts/drafts/${ownerId}/${randomUUID()}.webp`;
  return {
    id: randomUUID(), owner_id: ownerId, object_key: key, provider: "r2",
    public_url: `https://media.example.test/${key}`, locked_until: "2026-12-05T04:30:00Z",
  };
};

function load(path, globals) {
  const exports = {};
  const source = readFileSync(resolve(__dirname, path), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, { exports, ...globals });
  return exports;
}

test("cleanup deletes only claimed objects with matching ownership and keeps failed claims", async () => {
  const abandoned = draft();
  const unavailable = draft();
  const wrongOwner = { ...draft(owner), owner_id: otherOwner };
  const storage = [];
  const completed = [];
  let claims = [abandoned, unavailable, wrongOwner];
  let storageAvailable = false;
  const db = {
    rpc: async (name) => {
      assert.equal(name, "claim_abandoned_post_uploads");
      return { data: claims };
    },
    from(table) {
      assert.equal(table, "post_draft_uploads");
      return {
        delete() {
          const predicates = {};
          const query = {
            eq(column, value) {
              predicates[column] = value;
              if (column !== "locked_until") return query;
              completed.push(predicates);
              return { error: null };
            },
          };
          return query;
        },
      };
    },
  };
  const { cleanAbandonedPostUploads } = load("../lib/storage/post-drafts.ts", {
    require(name) {
      if (name === "@zeal/database/server") return { createAdminClient: () => db };
      if (name === ".") return {
        async deleteTrackedUpload(provider, key, url) {
          storage.push([provider, key, url]);
          if (key === unavailable.object_key && !storageAvailable) throw new Error("Storage timeout");
        },
      };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  assert.deepEqual({ ...await cleanAbandonedPostUploads() }, { removed: 1, failed: 2 });
  assert.deepEqual(storage, [abandoned, unavailable].map((upload) => [
    upload.provider, upload.object_key, upload.public_url,
  ]));
  assert.deepEqual(completed, [{
    id: abandoned.id, owner_id: owner, state: "deleting", locked_until: abandoned.locked_until,
  }]);
  const retry = { ...unavailable, locked_until: "2026-12-05T04:46:00Z" };
  claims = [retry];
  storageAvailable = true;
  assert.deepEqual({ ...await cleanAbandonedPostUploads() }, { removed: 1, failed: 0 });
  assert.deepEqual(storage.at(-1), [retry.provider, retry.object_key, retry.public_url]);
  assert.deepEqual(completed.at(-1), {
    id: retry.id, owner_id: owner, state: "deleting", locked_until: retry.locked_until,
  });
});

test("the cleanup cron denies absent, invalid and unconfigured authorization before invoking cleanup", async () => {
  const errors = load("../lib/errors.ts", { require, Request, Response, URL, crypto: { randomUUID }, console: { error() {} } });
  let calls = 0;
  const route = (secret) => load("../app/api/cron/post-uploads/route.ts", {
    process: { env: { CRON_SECRET: secret } },
    require(name) {
      if (name === "next/server") return { NextResponse: Response };
      if (name === "@/lib/errors") return errors;
      if (name === "@/lib/chat/maintenance") return { isHumanChatMaintenanceEnabled: () => false };
      if (name === "@/lib/chat/attachment-storage") return { cleanAbandonedChatUploads: async () => ({ removed: 0, failed: 0 }) };
      if (name === "@/lib/storage/post-drafts") return {
        cleanAbandonedPostUploads: async () => {
          calls++;
          return { removed: 0, failed: 1 };
        },
      };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  }).GET;
  const get = (authorization) => new Request("https://fixture.test/api/cron/post-uploads", {
    headers: authorization ? { authorization } : {},
  });
  assert.equal((await route(undefined)(get("Bearer undefined"))).status, 401);
  assert.equal((await route("configured")(get())).status, 401);
  assert.equal((await route("configured")(get("Bearer incorrect"))).status, 401);
  assert.equal(calls, 0);
  assert.equal((await route("configured")(get("Bearer configured"))).status, 503);
  assert.equal(calls, 1);
});

const postgresModule = process.env.ZEAL_TEST_PGLITE_MODULE;
test("PostgreSQL keeps published images, claims abandoned uploads, and rejects late or foreign attachments", {
  skip: !postgresModule && "requires a disposable PGlite installation",
}, async (t) => {
  const { PGlite } = require(postgresModule);
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public."Post" (
      id uuid PRIMARY KEY,
      "authorId" uuid NOT NULL,
      "mediaUrls" text[],
      media text
    );
    GRANT INSERT ON public."Post" TO authenticated;
  `);
  const migration = readFileSync(resolve(__dirname,
    "../../../supabase/migrations/20261205000100_post_draft_uploads.sql"), "utf8");
  const legacyId = randomUUID();
  const legacyUrl = "https://media.example.test/posts/legacy.webp";
  await db.query('INSERT INTO public."Post" VALUES ($1, $2, $3, NULL)', [legacyId, owner, [legacyUrl]]);
  await db.exec(migration);

  const uploaded = draft();
  const abandoned = draft();
  const active = draft();
  const add = (upload, expired) => db.query(`
    INSERT INTO public.post_draft_uploads (id, owner_id, object_key, provider, public_url, expires_at)
    VALUES ($1, $2, $3, $4, $5, now() + CASE WHEN $6 THEN interval '-1 hour' ELSE interval '1 hour' END)
  `, [upload.id, upload.owner_id, upload.object_key, upload.provider, upload.public_url, expired]);
  await add(uploaded, true);
  await add(abandoned, true);
  await add(active, false);

  const postId = randomUUID();
  const publish = (author, upload, id = randomUUID()) => db.query(
    'INSERT INTO public."Post" (id, "authorId", "mediaUrls") VALUES ($1, $2, $3)',
    [id, author, [upload.public_url]],
  );
  await db.exec("SET ROLE authenticated");
  await assert.rejects(publish(otherOwner, active), { code: "42501" });
  await assert.rejects(db.query("SELECT * FROM public.claim_abandoned_post_uploads()"), { code: "42501" });
  await publish(owner, uploaded, postId);
  await assert.rejects(publish(owner, abandoned, postId), { code: "23505" });
  await db.exec("RESET ROLE");
  const previousAlias = draft();
  await add(previousAlias, true);
  // Seed a post the earlier trigger let through without recording attachment.
  await db.exec('ALTER TABLE public."Post" DISABLE TRIGGER attach_post_draft_uploads');
  await publish(owner, { public_url: previousAlias.public_url.replace("/posts/drafts/", "/posts/%64rafts/") });
  await db.exec(migration);
  const existing = await db.query('SELECT "mediaUrls" FROM public."Post" WHERE id = $1', [legacyId]);
  assert.deepEqual(existing.rows, [{ mediaUrls: [legacyUrl] }]);
  assert.deepEqual((await db.query("SELECT state FROM public.post_draft_uploads WHERE id = $1", [previousAlias.id])).rows,
    [{ state: "attached" }]);
  assert.equal((await db.query(`SELECT count(*)::int AS count FROM pg_trigger
    WHERE tgname = 'attach_post_draft_uploads' AND NOT tgisinternal`)).rows[0].count, 1);
  await db.exec("SET ROLE service_role");
  const claim = () => db.query("SELECT id FROM public.claim_abandoned_post_uploads()");
  assert.deepEqual((await claim()).rows, [{ id: abandoned.id }]);
  assert.deepEqual((await claim()).rows, []);
  await db.exec("RESET ROLE");
  await db.query("UPDATE public.post_draft_uploads SET locked_until = now() - interval '1 second' WHERE id = $1", [abandoned.id]);
  await db.exec("SET ROLE service_role");
  assert.deepEqual((await claim()).rows, [{ id: abandoned.id }]);
  await db.exec("SET ROLE authenticated");
  await assert.rejects(publish(owner, abandoned), { code: "ZP001" });
  await db.exec("SET ROLE service_role");
  await db.query("DELETE FROM public.post_draft_uploads WHERE id = $1", [abandoned.id]);
  await db.exec("SET ROLE authenticated");
  await assert.rejects(publish(owner, abandoned), { code: "ZP001" });
  await db.exec("RESET ROLE");
  assert.deepEqual((await db.query("SELECT state FROM public.post_draft_uploads WHERE id = $1", [uploaded.id])).rows,
    [{ state: "attached" }]);

  await t.test("encoded aliases attach by storage identity and cannot be claimed", async () => {
    const target = draft();
    await add(target, true);
    const alias = target.public_url.replace("/posts/drafts/", "/posts/%64rafts/");
    assert.equal(decodeURIComponent(new URL(alias).pathname), new URL(target.public_url).pathname);
    const targetWithSpace = draft();
    targetWithSpace.public_url = targetWithSpace.public_url.replace("/posts/", "/tenant%20photos/posts/");
    await add(targetWithSpace, true);
    const spaceAlias = targetWithSpace.public_url.replace("/tenant%20photos/posts/", "/%74enant%20photos/%70osts/");
    const unused = draft();
    await add(unused, true);
    await db.exec("SET ROLE authenticated");
    await publish(owner, { public_url: `${alias.replace("media.example.test", "MEDIA.example.test:443")}?download=1&ignore=%2f#preview` });
    await publish(owner, { public_url: spaceAlias });
    await db.exec("SET ROLE service_role");
    assert.deepEqual((await claim()).rows, [{ id: unused.id }]);
    const { rows } = await db.query(
      "SELECT state FROM public.post_draft_uploads WHERE id IN ($1, $2) ORDER BY id",
      [target.id, targetWithSpace.id],
    );
    assert.deepEqual(rows, [{ state: "attached" }, { state: "attached" }]);
    await db.exec("RESET ROLE");
  });

  await t.test("rejects unsafe encodings and requires the registered origin, bucket and owner", async () => {
    const target = draft();
    target.provider = "supabase";
    target.public_url = `https://project.example.test/storage/v1/object/public/zeal-uploads/${target.object_key}`;
    await add(target, true);
    const invalid = [
      ...["%2F", "%5c", "%3f", "%23", "%25", "%", "%0", "%gg", "%00", "%FF"]
        .map((suffix) => `${target.public_url}${suffix}`),
      target.public_url.replace("/drafts/", "/%2564rafts/"),
      target.public_url.replace("/drafts/", "/drafts%2f"),
      target.public_url.replace("/drafts/", "/extra/%2e%2e/drafts/"),
      target.public_url.replace("/drafts/", "/extra/../drafts/"),
      target.public_url.replace("project.example.test", "project.example.test@other.example.test"),
      target.object_key,
    ];
    await db.exec("SET ROLE authenticated");
    for (const public_url of invalid) await assert.rejects(publish(owner, { public_url }), { code: "22023" });
    for (const public_url of [
      target.public_url.replace("project.example.test", "other.example.test"),
      target.public_url.replace("/zeal-uploads/", "/another-bucket/"),
    ]) {
      await assert.rejects(publish(owner, { public_url }), { code: "ZP001" });
    }
    const encoded = target.public_url.replace("/drafts/", "/%64rafts/");
    await assert.rejects(publish(otherOwner, { public_url: encoded }), { code: "42501" });
    for (const public_url of [
      "posts/legacy.webp",
      "https://media.example.test/posts/old%20photo.jpg",
      "https://media.example.test/posts/old%2Bphoto.jpg?redirect=posts/drafts/elsewhere",
    ]) {
      await publish(owner, { public_url });
    }
    await db.exec("SET ROLE service_role");
    assert.deepEqual((await claim()).rows, [{ id: target.id }]);
    await db.exec("RESET ROLE");
  });

  await t.test("reconciliation rolls back when a published upload was already claimed", async () => {
    const pending = draft();
    const claimed = draft();
    await add(pending, true);
    await add(claimed, true);
    await db.exec('ALTER TABLE public."Post" DISABLE TRIGGER attach_post_draft_uploads');
    for (const upload of [pending, claimed]) {
      await publish(owner, { public_url: upload.public_url.replace("/drafts/", "/%64rafts/") });
    }
    await db.query(
      "UPDATE public.post_draft_uploads SET state = 'deleting', locked_until = now() WHERE id = $1",
      [claimed.id],
    );
    await assert.rejects(db.exec(migration), (error) =>
      error.message.includes("Reconcile previously claimed") && error.message.includes(claimed.id));
    await db.exec("ROLLBACK");
    const { rows } = await db.query(
      "SELECT state FROM public.post_draft_uploads WHERE id IN ($1, $2) ORDER BY state",
      [pending.id, claimed.id],
    );
    assert.deepEqual(rows, [{ state: "deleting" }, { state: "pending" }]);
    assert.equal((await db.query(`SELECT tgenabled FROM pg_trigger
      WHERE tgname = 'attach_post_draft_uploads' AND NOT tgisinternal`)).rows[0].tgenabled, "D");
  });
});
