# Staging environment for the AI consultant retest

This runbook builds an isolated copy of the stack (Chat Worker, Astro Worker, web app, Supabase and D1), so the 660-case retest never touches production. **Every step that creates, deploys or signs in is the owner's to approve and run.** Nothing in this file has been executed against Cloudflare, Vercel or Supabase.

| Piece | Production | Staging | Config |
|---|---|---|---|
| Chat Worker | `zeal-chat` | `zeal-chat-staging` (workers.dev, no cron, `RESOURCE_SCOPE=staging`) | `apps/chat-worker/wrangler.staging.toml` |
| Chat D1 | `zeal-chat-db` | `zeal-chat-staging-db` (14 migrations + seeds + `staging` marker) | `npm run db:setup:staging` |
| Chat R2 | `zeal` | `zeal-chat-staging` | — |
| Astro Worker | `zeal-astro` | `zeal-astro-staging` (stateless) | `apps/astro-worker/wrangler.staging.toml` |
| Web | Vercel production | Vercel **Preview** deployment of the staging branch | Preview-scoped env, `scripts/staging/web.env.example` |
| Supabase | project `zyrunsnweznyrhuroduo` | a **new** staging project | schema copied from production, test data only |
| Admin realtime | `zeal-admin-realtime` | not deployed; `ADMIN_BUS_URL` unset | — |
| Payments | live keys | Razorpay **test** keys; Instamojo unset | — |

## Guards (already in the branch)

- **Preflight.** `scripts/staging/preflight.mjs` refuses:
  - placeholders left unfilled;
  - the production D1 database, R2 bucket, Worker URLs, Supabase project or site host;
  - cron triggers;
  - live Razorpay keys;
  - Instamojo keys;
  - the production admin bus.

  It prints names only, never values. Both `deploy:staging` scripts run it first.
- **Staging scope.** `RESOURCE_SCOPE=staging` makes the staging Worker answer **503** unless its D1 carries the `staging` marker, which no production database has. This was rehearsed locally: the marked database answers 200, the unmarked one 503.
- **E2E target.** The E2E framework has no default target. `--base-url` (or `ZEAL_E2E_BASE_URL`) is required, production is refused without `--allow-production`, and sessions are stored per host.

## 0. Before anything else (owner)

1. **Vercel preview builds.** Pushing a branch builds a Vercel preview automatically. Before the first push:
   - either add the branch to `git.deploymentEnabled` in `vercel.json` with `false`;
   - or set **Preview**-scoped environment variables for that branch first (step 4).

   Otherwise the preview may inherit production values.
2. **Sign in on this laptop.** Run these in your own terminal; the tokens stay in your home directory:

```bash
npx wrangler login
```

```bash
npm i -g vercel && vercel login && vercel link --cwd apps/web
```

```bash
npx supabase login
```

## 1. Cloudflare: staging D1, R2 and Astro Worker

From `apps/chat-worker`:

```bash
npx wrangler d1 create zeal-chat-staging-db
```

```bash
npx wrangler r2 bucket create zeal-chat-staging
```

Then put the printed `database_id` in place of `REPLACE_ME_STAGING_D1_ID` in `wrangler.staging.toml`.

From `apps/astro-worker`:

```bash
npm run deploy:staging
```

Put the printed workers.dev subdomain in place of `REPLACE_ME_ACCOUNT_SUBDOMAIN` in `apps/chat-worker/wrangler.staging.toml`. Then check the config:

```bash
node scripts/staging/preflight.mjs chat
```

## 2. Supabase staging project

Use the PostgreSQL 17 client tools. The system's default `pg_dump` is version 14, which is older than Supabase's server.

```bash
export PGBIN=/usr/lib/postgresql/17/bin
```

1. **Create the project** in the Supabase dashboard (free tier is enough), in the same region as production. Note its ref and its database password.
2. **Copy the schema from production.** This is read-only: no data, but with grants, so the migrations' `REVOKE` and `GRANT` rules carry over. Type your own production connection string in your terminal:

```bash
$PGBIN/pg_dump --schema-only --no-owner --schema=public --schema=zeal_training "$PROD_DB_URL" > /tmp/zeal-schema.sql
```

3. **Generate what that dump leaves out**, also read-only:
   - the `auth.users` sign-up triggers;
   - the RLS policies on `realtime` and `storage`;
   - the `supabase_realtime` publication tables;
   - the `storage.buckets` definitions.

```bash
$PGBIN/psql "$PROD_DB_URL" -XAt -v ON_ERROR_STOP=1 -f scripts/staging/supabase-extras.sql > /tmp/zeal-extras.sql
```

4. **Apply both files to staging**, in this order:

```bash
$PGBIN/psql "$STAGING_DB_URL" -X -v ON_ERROR_STOP=1 -f /tmp/zeal-schema.sql
```

```bash
$PGBIN/psql "$STAGING_DB_URL" -X -v ON_ERROR_STOP=1 -f /tmp/zeal-extras.sql
```

5. **Check that the schemas match.** The diff should be empty:

```bash
$PGBIN/pg_dump --schema-only --no-owner --schema=public --schema=zeal_training "$STAGING_DB_URL" | diff /tmp/zeal-schema.sql - && echo SCHEMA_MATCH
```

```bash
shred -u /tmp/zeal-schema.sql /tmp/zeal-extras.sql
```

6. **Set up authentication** in the staging dashboard:
   - Set the Site URL and the redirect allow-list to the Vercel preview URL, plus `https://*-<team>.vercel.app/**` if preview URLs change.
   - Email sign-in is enough for the two test users. Google sign-in is optional; if wanted, it needs its own OAuth client for the staging callback URL.
   - Note the JWT signing mode. New projects sign with asymmetric keys, which the chat Worker verifies through the project's public keys (JWKS), so `SUPABASE_JWT_SECRET` is only needed if the project uses the legacy HS256 secret.
7. **Seed the 44 AI consultants.** The script defaults to the **production** URL when the variable is unset, so always set it explicitly. Node 24 runs the TypeScript directly:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<staging-ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<staging key> node scripts/apply-ai-consultants-seed.ts
```

8. **Create two test users** in the staging project:
   - `main`, with a consented, fictional birth profile;
   - `no-profile`, with no birth profile.

   The sign-up triggers from step 3 create their app rows.

## 3. Chat Worker

Secrets point at the **staging** Supabase project. Skip `SUPABASE_JWT_SECRET` if the project signs with asymmetric keys (§2 step 6). Production's `GROQ_API_KEY`, `CF_AI_TOKEN` and `CF_ACCOUNT_ID` are **not** needed: the only approved provider is the Workers AI binding.

```bash
cd apps/chat-worker && for s in SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY SUPABASE_JWT_SECRET; do npx wrangler secret put $s --config wrangler.staging.toml; done
```

```bash
npm run db:setup:staging
```

This runs preflight, applies the 14 migrations, loads the 3 seeds and writes the staging marker.

```bash
npm run deploy:staging
```

```bash
curl -s https://zeal-chat-staging.<subdomain>.workers.dev/api/health
```

The last command should report `"status":"ok"`, with d1, r2 and supabase all `ok`.

## 4. Web (Vercel Preview)

1. Set every variable in `scripts/staging/web.env.example` with **Preview** scope, limited to the staging branch.
2. Check the values without printing them:

```bash
vercel env pull --environment=preview --git-branch=<branch> /tmp/zeal-staging.env
```

```bash
node scripts/staging/preflight.mjs web /tmp/zeal-staging.env && shred -u /tmp/zeal-staging.env
```

3. Push the branch, which builds the preview. **This needs your approval.**
4. Note the preview URL. That is `STAGING` for the retest.

## 5. Retest

See `apps/web/e2e/ai-consultants/runs/full-660/staging-prep/STAGING-RETEST-PLAN.md`. Every command passes `--base-url $STAGING`.

## Rollback

Staging owns nothing in production, so a rollback is a teardown:

```bash
npx wrangler delete --config apps/chat-worker/wrangler.staging.toml
```

```bash
npx wrangler delete --config apps/astro-worker/wrangler.staging.toml
```

```bash
npx wrangler d1 delete zeal-chat-staging-db
```

```bash
npx wrangler r2 bucket delete zeal-chat-staging
```

Then:

1. Remove the Vercel preview deployment and its Preview variables.
2. Pause or delete the staging Supabase project.

If a staging deploy goes wrong, redeploy the previous staging version:

```bash
npx wrangler rollback --config apps/chat-worker/wrangler.staging.toml
```

Production is unaffected throughout.

### Production rollback (for the later release, not part of staging)

| Change | How to roll it back |
|---|---|
| Worker | `npx wrangler rollback` in `apps/chat-worker` (previous version), or redeploy `main`. |
| D1 migration 014 | Only adds "Hinglish on request" to 21 graph notes, and the previous Worker works with or without it. To revert the text, run `UPDATE consultant_graph_node SET body = replace(replace(body, ', Hinglish on request.', '.'), ', with Hinglish on request;', ';') WHERE kind = 'language';` |
| Web | Promote the previous Vercel deployment. |
