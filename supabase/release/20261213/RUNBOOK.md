# Zeal-dev profile and graph release

Run the local rehearsal first. Production steps require approval, the pinned release checkout, an authenticated Cloudflare CLI in the verified production account, and a PostgreSQL service named `zeal-dev-release` for the verified zeal-dev database operator. Use an encrypted backup directory outside the checkout. Hold main-branch auto-deployment through cutover.

## 1. Review and rehearse locally

```bash
set -euo pipefail
umask 077
release=supabase/release/20261213
batch=$(mktemp /tmp/zeal-20261213-batch.XXXXXX.sql)
bash "$release/build-batch.sh" > "$batch"
sha256sum "$batch" supabase/migrations/20261213*.sql
python3 "$release/test-archive.py" "$HOME/zeal-backups/zeal-dev-pre-release-20261214-130327.dump"
node --test --test-isolation=none apps/chat-worker/evaluation/profile-sync.test.mjs
git diff --check
```

Use Node 22 or newer with `node:sqlite`, PostgreSQL 17 `pg_restore`, and a local PostgreSQL server binary for the synthetic rehearsal. The test defaults to the installed PostgreSQL 14 binary directory. Set `--pg-bin` for another installation.

## 2. After approval, capture production state and compare profiles

Confirm that the database host belongs to zeal-dev and that the Worker’s Supabase URL, service-role access and JWT issuer match that project. Hold profile writes during the baseline comparison and cutover. Record the prior Vercel deployment URL and Worker version.

```bash
PG17_BIN=/usr/lib/postgresql/17/bin
"$PG17_BIN/pg_dump" --dbname='service=zeal-dev-release' -Fc -f "$BACKUP_DIR/zeal-dev-before-cutover.dump"
"$PG17_BIN/pg_restore" -l "$BACKUP_DIR/zeal-dev-before-cutover.dump" > "$BACKUP_DIR/zeal-dev-before-cutover.toc"
"$PG17_BIN/pg_restore" --schema=public --table=BirthProfile --data-only \
  --file="$BACKUP_DIR/supabase-birth-profiles.sql" "$BACKUP_DIR/zeal-dev-before-cutover.dump"
( cd apps/chat-worker
  npx --no-install wrangler deployments list -c wrangler.toml
  npx --no-install wrangler d1 time-travel info DB -c wrangler.toml
  npx --no-install wrangler d1 export DB --remote -c wrangler.toml --output="$BACKUP_DIR/zeal-chat-before-cutover.sql"
  npx --no-install wrangler d1 export DB --remote -c wrangler.toml --table=seeker_profile \
    --output="$BACKUP_DIR/d1-seeker-profiles.sql"
  npx --no-install wrangler d1 execute DB --remote -c wrangler.toml \
    --command 'SELECT name FROM d1_migrations ORDER BY id;'
)
```

Compare the encrypted exports by exact UUID and verify D1-only IDs against zeal-dev. A missing D1 profile can import from Supabase. An overlapping D1 profile can fill gaps when its populated fields agree with Supabase. Divergent populated fields keep the row quarantined. Resolve them with the account owner and a separately reviewed, revision-checked correction for that user. Keep their original D1 row in the backup, preserve consent and leave `mirror_reconciled=0` so the Worker can verify the corrected baseline. Keep prior-project rows unclaimed until ownership is established.

## 3. Apply the five-file Supabase batch

Use the batch hash reviewed in step 1. It applies `20261213000100` through `20261213000500` in one transaction. It checks the schema and effective privileges and compares existing profiles, portraits and training data before commit. Stop on any error or unexpected result. Record the hash and results in the release log. Leave the historical Supabase migration ledger untouched.

```bash
psql -X --dbname='service=zeal-dev-release' -v ON_ERROR_STOP=1 --file="$batch"
psql -X --dbname='service=zeal-dev-release' -v ON_ERROR_STOP=1 --file="$release/verify.sql"
```

Require graph counts `3 / 41 / 44`, the existing complete-profile count and zero claimed profiles before Worker traffic.

## 4. Apply D1 and switch the application in the approved window

The D1 ledger must show only the pending suffix of `007` through `012`. Migration `010` activates all 44 v3 graphs and preserves the current portraits. If it was previously applied, retain its history and verify portrait values separately before proceeding.

```bash
( cd apps/chat-worker
  npx --no-install wrangler d1 migrations list DB --remote -c wrangler.toml
  npx --no-install wrangler d1 migrations apply DB --remote -c wrangler.toml
  npx --no-install wrangler d1 execute DB --remote -c wrangler.toml --command \
    'SELECT version, COUNT(*) FROM consultant_graph_active GROUP BY version;
     SELECT mirror_reconciled, COUNT(*) FROM seeker_profile GROUP BY mirror_reconciled;
     PRAGMA foreign_key_check;'
)
```

Require 44 active v3 pointers, no foreign-key failures, and all pre-existing D1 profiles quarantined. Verify the dashboard variables and existing native AI binding before using `--keep-vars`. Keep online geocoding and personalized chart narration inactive. With deployment approval, deploy the Worker and verify its Supabase check explicitly before staging Vercel.

```bash
( cd apps/chat-worker
  npx --no-install wrangler deploy -c wrangler.toml --dry-run --keep-vars
  npx --no-install wrangler deploy -c wrangler.toml --keep-vars
)
vercel pull --yes --environment=production
vercel build --prod
vercel deploy --prebuilt --prod --skip-domain
vercel inspect "$CANDIDATE_VERCEL_URL"
```

Use designated accounts to verify lazy reconciliation, a stale edit returning 409, an owner-authorized clear, and cross-room refresh. Verify both stores after at least two cron cycles and confirm divergent rows remain quarantined. After promotion approval run `vercel promote "$CANDIDATE_VERCEL_URL"`. Release the write hold after rechecking the production domain, consultant catalogue, profile settings and old chat history. Health reads and private local chart actions can verify this cutover without live AI prompts.

If a failure occurs after a profile has been claimed, hold the affected writes and preserve the new revisions before rollback. Older profile writers cannot edit claimed birth details. Use a compatible version or a reviewed forward correction. Retain the additive migrations and chat history.
