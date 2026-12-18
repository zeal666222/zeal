const { execFile } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { mkdtemp, readFile, realpath, rm } = require("node:fs/promises");
const { createServer } = require("node:net");
const { tmpdir } = require("node:os");
const { dirname, join, resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { promisify } = require("node:util");

const exec = promisify(execFile);
const migrations = resolve(__dirname, "../../../../supabase/migrations");
const bootstrap = resolve(__dirname, "../../../../supabase/bootstrap");
const actorId = (n) => `00000000-0000-0000-0000-00000000000${n}`;

async function seedStorage(client) {
  await client.query(`
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (id text PRIMARY KEY, name text UNIQUE, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE storage.objects (bucket_id text REFERENCES storage.buckets, name text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated, service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON storage.buckets TO anon, authenticated, service_role;
    CREATE POLICY fixture_broad_storage ON storage.objects FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
    CREATE POLICY fixture_broad_buckets ON storage.buckets FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
  `);
}

async function allocatePort() {
  const server = createServer();
  await new Promise((accept, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", accept);
  });
  const { port } = server.address();
  await new Promise((accept, reject) => server.close((error) => error ? reject(error) : accept()));
  return port;
}

async function seed(client, { financialRepair = false } = {}) {
  await client.query(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE ROLE supabase_auth_admin;
    CREATE SCHEMA auth;
    CREATE SCHEMA realtime;
    CREATE SCHEMA extensions;
    CREATE TABLE auth.users (
      id uuid PRIMARY KEY, email text, raw_app_meta_data jsonb DEFAULT '{}',
      raw_user_meta_data jsonb DEFAULT '{}'
    );
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
    AS $$SELECT nullif(current_setting('fixture.actor', true), '')::uuid$$;
    CREATE FUNCTION realtime.topic() RETURNS text LANGUAGE sql STABLE
    AS $$SELECT current_setting('fixture.topic', true)$$;
    CREATE TABLE realtime.messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), extension text);
    CREATE TABLE realtime.fixture_events (payload jsonb, event text, topic text, private boolean);
    CREATE FUNCTION realtime.send(jsonb, text, text, boolean) RETURNS void LANGUAGE sql
    AS $$INSERT INTO realtime.fixture_events VALUES ($1, $2, $3, $4)$$;
    ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA auth, realtime TO authenticated, anon, service_role;
  `);
  for (const name of ["zeal_stage1_tables.sql", "zeal_stage2a_auth.sql", "zeal_stage2c_01_chat_reads.sql"]) {
    await client.query(await readFile(join(bootstrap, name), "utf8"));
  }
  // Batch B represents the legacy ledger contract used by credit_funds_safe.
  // Stage 1's development replica instead declares UUID ledger IDs.
  if (!financialRepair) await client.query('ALTER TABLE public."Transaction" ALTER COLUMN id TYPE text USING id::text');

  // Load only the legacy RPCs that the later migrations wrap. Stage 1 already
  // owns the table definitions, including the immutable search-vector helper.
  const legacy = await readFile(join(migrations, "0000_consolidated_idempotent.sql"), "utf8");
  for (const name of ["get_or_create_conversation", "auto_start_chat_billing",
    "resume_session", "end_call_session", ...(financialRepair ? [] : ["credit_funds_safe"])]) {
    const start = legacy.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
    const match = start === -1 ? null : legacy.slice(start).match(/\bAS\s+(\$\w*\$)/i);
    const end = match ? legacy.indexOf(`${match[1]};`, start + match.index + match[0].length) : -1;
    if (end === -1) throw new Error(`Missing legacy Batch B fixture RPC: ${name}`);
    await client.query(legacy.slice(start, end + match[1].length + 1));
  }

  // Supabase's transport is mocked by the HTTP harness. These policies
  // establish owned-row access so the real lifecycle guards are exercised.
  await client.query(`
    CREATE POLICY batch_user_read ON public."User" FOR SELECT TO authenticated USING (id = auth.uid());
    CREATE POLICY batch_user_update ON public."User" FOR UPDATE TO authenticated USING (id = auth.uid());
    CREATE POLICY batch_consultant_read ON public."Consultant" FOR SELECT TO authenticated USING ("userId" = auth.uid());
    CREATE POLICY batch_consultant_update ON public."Consultant" FOR UPDATE TO authenticated USING ("userId" = auth.uid());
    CREATE POLICY batch_booking_read ON public."Booking" FOR SELECT TO authenticated USING ("userId" = auth.uid());
    CREATE POLICY batch_booking_update ON public."Booking" FOR UPDATE TO authenticated USING ("userId" = auth.uid());
    CREATE POLICY batch_message_read ON public."Message" FOR SELECT TO authenticated
      USING (public.user_is_in_conversation("conversationId"));
    CREATE POLICY batch_message_insert ON public."Message" FOR INSERT TO authenticated
      WITH CHECK ("senderId" = auth.uid() AND public.user_is_in_conversation("conversationId"));
    GRANT EXECUTE ON FUNCTION public.immutable_array_to_string(text[],text) TO authenticated;
    GRANT SELECT, UPDATE ON public."User", public."Consultant", public."Booking" TO authenticated;
    GRANT SELECT, INSERT ON public."Message" TO authenticated;
    GRANT SELECT, INSERT ON realtime.messages TO authenticated;
  `);
  await seedStorage(client);
  for (const name of [
    "20261201000100_restrict_wallet_mutation_rpc.sql",
    "20261201000200_staff_authority.sql",
    "20261201000300_bind_human_conversation.sql",
    ...(financialRepair ? [] : ["20261201000400_booking_decisions.sql"]),
    "20261201000500_realtime_publisher_authority.sql",
    ...(financialRepair ? ["20261202000100_reserve_wallet_checkout.sql"] : [
      "20261201000600_recover_payment_webhook.sql", "20261201000700_reserve_booking_checkout.sql",
    ]),
    "20261215000100_human_chat_phase2.sql",
    "20261215000200_human_chat_settlement.sql",
    "20261215000300_human_chat_attachments.sql",
  ]) {
    await client.query(await readFile(join(migrations, name), "utf8"));
  }
  for (let n = 1; n <= 7; n++) {
    const id = actorId(n);
    const role = n === 4 || n === 5 ? "SUPER_ADMIN" : n === 2 ? "CLIENT_ADMIN" : "USER";
    await client.query("INSERT INTO auth.users(id, email) VALUES ($1, $2)", [id, `fixture${n}@example.test`]);
    await client.query('UPDATE public."User" SET role = $2, is_online = $3 WHERE id = $1', [id, role, n === 2]);
    await client.query(
      "UPDATE auth.users SET raw_app_meta_data = jsonb_build_object('role', $2::text) WHERE id = $1",
      [id, n === 5 ? "USER" : role],
    );
  }
  for (const n of [2, 6, 7]) {
    await client.query(`
      INSERT INTO public."Consultant"(id, "userId", status, "videoRate", "isActive")
      VALUES ($1, $2, $3, 100, true)
    `, [`10000000-0000-4000-8000-00000000000${n}`, actorId(n), n === 2 ? "VERIFIED" : "PENDING"]);
  }
  await client.query('UPDATE public."Wallet" SET balance = 100 WHERE "userId" = $1', [actorId(1)]);
  await client.query("INSERT INTO realtime.messages DEFAULT VALUES");
}

async function startBatchBPostgres(dependencyDirectory, seedDatabase = seed) {
  const modulePath = require.resolve("embedded-postgres", { paths: [resolve(dependencyDirectory)] });
  const { default: EmbeddedPostgres } = await import(pathToFileURL(modulePath).href);
  const port = await allocatePort();
  const tempRoot = await realpath(tmpdir());
  const databaseDir = await mkdtemp(join(tempRoot, "zeal-batch-b-"));
  const cluster = new EmbeddedPostgres({
    databaseDir, user: "postgres", password: randomUUID(), port, persistent: true,
    initdbFlags: ["--encoding=UTF8"],
    autoRehydrateSymlinks: true, postgresFlags: ["-h", "127.0.0.1"],
    onLog() {}, onError() {},
  });
  let started = false;

  async function stop() {
    if (started) {
      if (process.platform === "win32") {
        const bin = resolve(dirname(modulePath), "../../@embedded-postgres", `windows-${process.arch}/native/bin/pg_ctl.exe`);
        await exec(bin, ["stop", "-D", databaseDir, "-m", "fast", "-w", "-t", "10"], { windowsHide: true });
      } else {
        await cluster.stop();
      }
      started = false;
    }
    const target = await realpath(databaseDir);
    if (target !== databaseDir || dirname(target) !== tempRoot) throw new Error("Invalid Batch B cleanup path");
    await rm(target, { recursive: true });
  }

  async function sql(statement) {
    const client = cluster.getPgClient();
    try {
      await client.connect();
      // Match psql -XqAt's textual values, including JSON-valued booleans.
      const result = await client.query({ text: statement, rowMode: "array" });
      return (Array.isArray(result) ? result : [result]).flatMap(({ rows, fields }) => rows.map((row) =>
        row.map((value, index) => {
          if (value == null) return "";
          if ([114, 3802].includes(fields[index].dataTypeID)) return JSON.stringify(value);
          return typeof value === "boolean" ? (value ? "t" : "f") : String(value);
        }).join("|"),
      )).join("\n").trim();
    } finally {
      await client.end();
    }
  }

  try {
    await cluster.initialise();
    await cluster.start();
    started = true;
    const client = cluster.getPgClient();
    try {
      await client.connect();
      await seedDatabase(client);
    } finally {
      await client.end();
    }
  } catch (error) {
    await stop();
    throw error;
  }
  return { sql, stop };
}

module.exports = { startBatchBPostgres, seedStorage, seedFinancialRepair: (client) => seed(client, { financialRepair: true }) };
