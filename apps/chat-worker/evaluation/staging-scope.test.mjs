// A hosted staging Worker (RESOURCE_SCOPE = "staging") serves only from a D1 database carrying the staging marker,
// so a staging config that points at the production database by mistake refuses every request.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { bundleWorker } from "./worker-fixture.mjs";

const sqliteD1 = () => {
  const db = new DatabaseSync(":memory:");
  const statement = (query, args = []) => ({
    bind: (...values) => statement(query, values),
    async first() { return db.prepare(query).get(...args) ?? null; },
    async run() { const result = db.prepare(query).run(...args); return { meta: { changes: Number(result.changes) } }; },
  });
  return { prepare: (query) => statement(query) };
};
const STAGING_HOST = new URL("https://zeal-chat-staging.example.workers.dev/api/health");

test("staging scope: refused without the marker, with the wrong ENVIRONMENT, or with another scope's marker", async () => {
  const { resourceScopeAllows } = await bundleWorker();
  const DB = sqliteD1();
  const staging = { DB, ENVIRONMENT: "staging", RESOURCE_SCOPE: "staging" };
  assert.equal(await resourceScopeAllows(staging, STAGING_HOST), false, "a database without the marker (e.g. production) is refused");
  await DB.prepare("CREATE TABLE zeal_resource_scope (scope TEXT PRIMARY KEY)").run();
  await DB.prepare("INSERT INTO zeal_resource_scope VALUES ('local-mock')").run();
  assert.equal(await resourceScopeAllows(staging, STAGING_HOST), false, "another scope's marker does not count");
  assert.equal(await resourceScopeAllows({ ...staging, ENVIRONMENT: "production" }, STAGING_HOST), false);
});

test("staging scope: serves its hosted workers.dev URL once its own database is marked", async () => {
  const { resourceScopeAllows } = await bundleWorker();
  const DB = sqliteD1();
  await DB.prepare("CREATE TABLE zeal_resource_scope (scope TEXT PRIMARY KEY)").run();
  await DB.prepare("INSERT INTO zeal_resource_scope VALUES ('staging')").run();
  assert.equal(await resourceScopeAllows({ DB, ENVIRONMENT: "staging", RESOURCE_SCOPE: "staging" }, STAGING_HOST), true);
  // Local scopes still require loopback.
  const local = sqliteD1();
  await local.prepare("CREATE TABLE zeal_resource_scope (scope TEXT PRIMARY KEY)").run();
  await local.prepare("INSERT INTO zeal_resource_scope VALUES ('local-mock')").run();
  assert.equal(await resourceScopeAllows({ DB: local, ENVIRONMENT: "development", AI_PROVIDER_MODE: "mock", RESOURCE_SCOPE: "local-mock" }, STAGING_HOST), false);
});

test("wrangler.staging.toml is isolated from production", () => {
  const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
  const staging = read("wrangler.staging.toml");
  const production = read("wrangler.toml");
  const value = (toml, key) => toml.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`, "m"))?.[1];
  assert.equal(value(staging, "name"), "zeal-chat-staging");
  assert.equal(value(staging, "ENVIRONMENT"), "staging");
  assert.equal(value(staging, "RESOURCE_SCOPE"), "staging");
  assert.equal(value(staging, "database_name"), "zeal-chat-staging-db");
  assert.notEqual(value(staging, "database_id"), value(production, "database_id"));
  assert.notEqual(value(staging, "bucket_name") ?? "", value(production, "bucket_name"));
  assert.doesNotMatch(staging, /zeal-astro\.zeal666-app|zeal-chat\.zeal666-app|zealer\.co\.in/u, "no production URLs");
  assert.doesNotMatch(staging, /^\[triggers\]/mu, "no cron");
  // The model and the deterministic tools match production so results stay comparable with run full-660.
  for (const key of ["CF_AI_MODEL", "AI_CHAT_APPROVED_PROVIDERS", "AI_CHART_INTERPRETATION_MODE", "AI_CHAT_PRIVATE_KUNDALI",
    "AI_CHAT_SHARED_PROFILE", "AI_CHAT_GEOCODER"]) {
    assert.equal(value(staging, key), value(production, key), key);
  }
});

test("staging preflight: refuses placeholders and production resources, accepts an isolated config", async () => {
  const { checkChat, checkAstro, checkWebEnv } = await import("../../../scripts/staging/preflight.mjs");
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const production = read("../wrangler.toml");
  const template = read("../wrangler.staging.toml");
  assert.deepEqual(checkChat(template, production), ["wrangler.staging.toml still has REPLACE_ME placeholders"]);
  const filled = template.replace("REPLACE_ME_STAGING_D1_ID", "11111111-2222-4333-8444-555555555555")
    .replace("REPLACE_ME_ACCOUNT_SUBDOMAIN", "example-team");
  assert.deepEqual(checkChat(filled, production), []);
  const prodId = production.match(/database_id = "([^"]+)"/)[1];
  assert.match(checkChat(filled.replace("11111111-2222-4333-8444-555555555555", prodId), production).join("\n"), /production database/);
  assert.match(checkChat(filled.replace("zeal-astro-staging.example-team", "zeal-astro.zeal666-app"), production).join("\n"), /staging Astro Worker/);
  assert.match(checkChat(filled + "\n[triggers]\ncrons = [\"* * * * *\"]\n", production).join("\n"), /cron/);
  assert.deepEqual(checkAstro(read("../../astro-worker/wrangler.staging.toml")), []);

  const web = {
    NEXT_PUBLIC_SUPABASE_URL: "https://stagingref123.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "x", SUPABASE_SERVICE_ROLE_KEY: "x",
    CHAT_WORKER_URL: "https://zeal-chat-staging.example-team.workers.dev", ASTRO_WORKER_URL: "https://zeal-astro-staging.example-team.workers.dev",
    NEXT_PUBLIC_APP_URL: "https://zeal-git-staging.vercel.app", NEXT_PUBLIC_SITE_URL: "https://zeal-git-staging.vercel.app",
    RAZORPAY_KEY_ID: "rzp_test_abc", NEXT_PUBLIC_RAZORPAY_KEY_ID: "rzp_test_abc",
  };
  assert.deepEqual(checkWebEnv(web), []);
  const problems = (patch) => checkWebEnv({ ...web, ...patch }).join("\n");
  assert.match(problems({ NEXT_PUBLIC_SUPABASE_URL: "https://zyrunsnweznyrhuroduo.supabase.co" }), /production Supabase/);
  assert.match(problems({ CHAT_WORKER_URL: undefined }), /CHAT_WORKER_URL is missing/, "unset would fall back to the production Worker");
  assert.match(problems({ CHAT_WORKER_URL: "https://zeal-chat.zeal666-app.workers.dev" }), /production Chat Worker/);
  assert.match(problems({ RAZORPAY_KEY_ID: "rzp_live_abc" }), /not a Razorpay test key/);
  assert.match(problems({ ADMIN_BUS_URL: "https://zeal-admin-realtime.zeal666-app.workers.dev" }), /production admin bus/);
  assert.match(problems({ NEXT_PUBLIC_SITE_URL: "https://zealer.co.in" }), /production site/);
  assert.match(problems({ INSTAMOJO_API_KEY: "x" }), /Instamojo/);
});
