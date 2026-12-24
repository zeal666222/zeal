#!/usr/bin/env node
// Staging preflight: refuses a staging deploy or retest whose configuration could reach production.
// Prints only variable NAMES and pass/fail reasons, never values.
//
//   node scripts/staging/preflight.mjs chat            # apps/chat-worker/wrangler.staging.toml
//   node scripts/staging/preflight.mjs astro           # apps/astro-worker/wrangler.staging.toml
//   node scripts/staging/preflight.mjs web FILE        # a staging env file (e.g. `vercel env pull --environment=preview FILE`)
//   node scripts/staging/preflight.mjs all FILE
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const PRODUCTION = {
  chatWorker: "zeal-chat.zeal666-app.workers.dev",
  astroWorker: "zeal-astro.zeal666-app.workers.dev",
  adminBus: "zeal-admin-realtime.zeal666-app.workers.dev",
  supabaseRef: "zyrunsnweznyrhuroduo",
  siteHosts: ["zealer.co.in", "www.zealer.co.in"],
  workerNames: ["zeal-chat", "zeal-astro", "zeal-admin-realtime", "zeal-web"],
};

const tomlValue = (toml, key) => toml.match(new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`, "m"))?.[1];
const hostOf = (value) => { try { return new URL(value).hostname; } catch { return undefined; } };

export function checkChat(staging, production) {
  const problems = [];
  if (staging.split("\n").some((line) => !/^\s*#/.test(line) && /REPLACE_ME/.test(line))) problems.push("wrangler.staging.toml still has REPLACE_ME placeholders");
  if (tomlValue(staging, "name") !== "zeal-chat-staging") problems.push("Worker name must be zeal-chat-staging");
  if (tomlValue(staging, "ENVIRONMENT") !== "staging") problems.push("ENVIRONMENT must be staging");
  if (tomlValue(staging, "RESOURCE_SCOPE") !== "staging") problems.push("RESOURCE_SCOPE must be staging");
  if (tomlValue(staging, "database_name") === tomlValue(production, "database_name")) problems.push("D1 database_name is the production database");
  if (tomlValue(staging, "database_id") === tomlValue(production, "database_id")) problems.push("D1 database_id is the production database");
  if (tomlValue(staging, "bucket_name") === tomlValue(production, "bucket_name")) problems.push("R2 bucket is the production bucket");
  if (/^\s*\[triggers\]/m.test(staging)) problems.push("staging must not declare cron triggers");
  const astro = hostOf(tomlValue(staging, "ASTRO_WORKER_URL") ?? "");
  if (!astro || astro === PRODUCTION.astroWorker) problems.push("ASTRO_WORKER_URL must be the staging Astro Worker");
  for (const host of [PRODUCTION.chatWorker, PRODUCTION.astroWorker, PRODUCTION.supabaseRef, ...PRODUCTION.siteHosts]) {
    if (staging.includes(host)) problems.push(`staging config mentions a production host (${host})`);
  }
  return problems;
}

export function checkAstro(staging) {
  const problems = [];
  if (tomlValue(staging, "name") !== "zeal-astro-staging") problems.push("Worker name must be zeal-astro-staging");
  if (tomlValue(staging, "ENVIRONMENT") !== "staging") problems.push("ENVIRONMENT must be staging");
  if (/^\s*\[triggers\]|^\s*routes?\s*=/m.test(staging)) problems.push("staging must not declare routes or crons");
  return problems;
}

export const WEB_REQUIRED = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY",
  "CHAT_WORKER_URL", "ASTRO_WORKER_URL", "NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_SITE_URL"];

export function parseEnv(text) {
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return env;
}

export function checkWebEnv(env) {
  const problems = [];
  for (const name of WEB_REQUIRED) if (!env[name]) problems.push(`${name} is missing`);
  const supabase = hostOf(env.NEXT_PUBLIC_SUPABASE_URL ?? "");
  if (supabase?.startsWith(PRODUCTION.supabaseRef + ".")) problems.push("NEXT_PUBLIC_SUPABASE_URL is the production Supabase project");
  if (hostOf(env.CHAT_WORKER_URL ?? "") === PRODUCTION.chatWorker) problems.push("CHAT_WORKER_URL is the production Chat Worker");
  if (env.CHAT_WORKER_URL && !/zeal-chat-staging\./.test(hostOf(env.CHAT_WORKER_URL) ?? "")) problems.push("CHAT_WORKER_URL must be the zeal-chat-staging Worker");
  if (hostOf(env.ASTRO_WORKER_URL ?? "") === PRODUCTION.astroWorker) problems.push("ASTRO_WORKER_URL is the production Astro Worker");
  for (const name of ["ADMIN_BUS_URL", "NEXT_PUBLIC_ADMIN_BUS_URL"]) {
    if (hostOf(env[name] ?? "") === PRODUCTION.adminBus) problems.push(`${name} is the production admin bus (leave it unset in staging)`);
  }
  for (const name of ["NEXT_PUBLIC_APP_URL", "NEXT_PUBLIC_SITE_URL"]) {
    if (PRODUCTION.siteHosts.includes(hostOf(env[name] ?? ""))) problems.push(`${name} is the production site`);
  }
  for (const name of ["RAZORPAY_KEY_ID", "NEXT_PUBLIC_RAZORPAY_KEY_ID"]) {
    if (env[name] && !env[name].startsWith("rzp_test_")) problems.push(`${name} is not a Razorpay test key`);
  }
  if (env.INSTAMOJO_API_KEY || env.INSTAMOJO_AUTH_TOKEN) problems.push("Instamojo keys must be unset in staging (no test mode is configured)");
  if (env.AI_PROVIDER_MODE === "mock") problems.push("AI_PROVIDER_MODE=mock would make the retest meaningless");
  if (env.R2_BUCKET_NAME && env.R2_BUCKET_NAME === "zeal") problems.push("R2_BUCKET_NAME is the production bucket");
  return problems;
}

function main([what = "all", envFile] = process.argv.slice(2)) {
  const read = (p) => readFileSync(new URL(p, `file://${ROOT}`), "utf8");
  const results = [];
  if (what === "chat" || what === "all") results.push(["chat", checkChat(read("apps/chat-worker/wrangler.staging.toml"), read("apps/chat-worker/wrangler.toml"))]);
  if (what === "astro" || what === "all") results.push(["astro", checkAstro(read("apps/astro-worker/wrangler.staging.toml"))]);
  if (what === "web" || (what === "all" && envFile)) {
    if (!envFile) throw new Error("web needs the staging env file path");
    results.push(["web", checkWebEnv(parseEnv(readFileSync(envFile, "utf8")))]);
  }
  let failed = 0;
  for (const [name, problems] of results) {
    if (!problems.length) console.log(`✓ ${name}: isolated from production`);
    for (const p of problems) { failed++; console.log(`✗ ${name}: ${p}`); }
  }
  if (failed) { console.log(`Staging preflight refused (${failed} problem${failed === 1 ? "" : "s"}).`); process.exitCode = 1; }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
