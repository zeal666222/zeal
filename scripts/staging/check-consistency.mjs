// Cross-checks the staging config, npm scripts, preflight, runbook, env template and retest plan. Run from the repo root:
//   node scripts/staging/check-consistency.mjs
import { readFileSync, existsSync, readdirSync } from "node:fs";
const R = (p) => readFileSync(p, "utf8");
const chatT = R("apps/chat-worker/wrangler.staging.toml"), astroT = R("apps/astro-worker/wrangler.staging.toml");
const runbook = R("scripts/staging/RUNBOOK.md"), envEx = R("scripts/staging/web.env.example"), pre = R("scripts/staging/preflight.mjs");
const planPath = "apps/web/e2e/ai-consultants/runs/full-660/staging-prep/STAGING-RETEST-PLAN.md"; // private, gitignored
const plan = existsSync(planPath) ? R(planPath) : null;
const chatPkg = JSON.parse(R("apps/chat-worker/package.json")).scripts, astroPkg = JSON.parse(R("apps/astro-worker/package.json")).scripts;
const v = (t, k) => t.match(new RegExp(`^\\s*${k}\\s*=\\s*"([^"]*)"`, "m"))?.[1];
const out = []; const ok = (c, m) => out.push(`${c ? "✓" : "✗"} ${m}`);
const chat = v(chatT, "name"), astro = v(astroT, "name"), db = v(chatT, "database_name"), bucket = v(chatT, "bucket_name");
ok(chat === "zeal-chat-staging" && astro === "zeal-astro-staging", `worker names: ${chat}, ${astro}`);
for (const [what, text] of [["RUNBOOK", runbook], ["package scripts", JSON.stringify(chatPkg)]]) ok(text.includes(db), `${what} uses D1 name ${db}`);
ok(runbook.includes(`r2 bucket create ${bucket}`) && runbook.includes(`r2 bucket delete ${bucket}`), `RUNBOOK creates and deletes R2 bucket ${bucket}`);
ok(new URL(v(chatT, "ASTRO_WORKER_URL")).hostname.startsWith(astro + "."), "chat ASTRO_WORKER_URL points at the astro staging Worker name");
ok(envEx.includes(`${chat}.`) && envEx.includes(`${astro}.`), "web.env.example uses both staging Worker hosts");
ok(/zeal-chat-staging\\\./.test(pre), "preflight requires CHAT_WORKER_URL on zeal-chat-staging");
const migs = readdirSync("apps/chat-worker/migrations").filter((f) => /^\d{3}_.*\.sql$/.test(f));
ok(runbook.includes(`${migs.length} migrations`), `RUNBOOK says ${migs.length} migrations (found ${migs.length})`);
const seeds = [...chatPkg["db:setup:staging"].matchAll(/--file=(\S+)/g)].map((m) => m[1]);
ok(seeds.length === 3 && seeds.every((f) => existsSync("apps/chat-worker/" + f)), `db:setup:staging seeds exist: ${seeds.join(", ")}`);
ok(chatPkg["db:setup:staging"].startsWith("node ../../scripts/staging/preflight.mjs chat") && chatPkg["deploy:staging"].startsWith("node ../../scripts/staging/preflight.mjs chat"), "chat db:setup/deploy run the preflight first");
ok(astroPkg["deploy:staging"]?.startsWith("node ../../scripts/staging/preflight.mjs astro"), "astro deploy runs the preflight first");
ok(chatPkg["db:setup:staging"].includes("npm run db:mark:staging") && chatPkg["db:mark:staging"].includes("'staging'"), "db:setup marks the D1 'staging'");
ok(v(chatT, "RESOURCE_SCOPE") === "staging" && v(chatT, "ENVIRONMENT") === "staging", "chat scope and environment are staging");
ok(v(chatT, "migrations_dir") === "migrations", "D1 migrations_dir is set");
const secrets = runbook.match(/for s in ([A-Z_ ]+); do npx wrangler secret put/)?.[1].trim().split(/\s+/) ?? [];
ok(secrets.join() === "SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,SUPABASE_JWT_SECRET", `RUNBOOK secrets: ${secrets.join(", ")}`);
if (plan) ok(plan.includes("scripts/staging/RUNBOOK.md") && plan.includes("ZEAL_E2E_BASE_URL"), "retest plan points at RUNBOOK and sets ZEAL_E2E_BASE_URL");
ok(!/--base-url https:\/\/zealer/.test((plan ?? "") + runbook), "no command targets production");
ok(!/--no-privileges/.test(runbook), "RUNBOOK schema copy keeps GRANT/REVOKE (no --no-privileges)");
ok(/auth\.users/.test(runbook) && /realtime/.test(runbook) && /storage\.buckets/.test(runbook), "RUNBOOK copies auth.users triggers, realtime and storage setup");
ok(/PGBIN=\/usr\/lib\/postgresql\/17\/bin/.test(runbook) && !/^pg_dump /m.test(runbook) && /\$PGBIN\/pg_dump/.test(runbook), "RUNBOOK uses pg_dump 17 (system default is 14)");
ok(/node scripts\/apply-ai-consultants-seed\.ts/.test(runbook) && !/npx tsx/.test(runbook), "seed runs with node 24 (tsx not installed)");
ok(existsSync("scripts/staging/supabase-extras.sql") && runbook.includes("scripts/staging/supabase-extras.sql"), "RUNBOOK uses supabase-extras.sql");
console.log(out.join("\n"));
if (out.some((line) => line.startsWith("✗"))) process.exitCode = 1;
