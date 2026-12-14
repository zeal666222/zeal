# D1 production release 006–012

Target `zeal-chat-db`, UUID `5cd68855-a38b-47ea-b426-adf5b5807a0c`, through binding `DB` in the production `wrangler.toml`. This runbook ends at database verification. Run production commands only in an approved database change window. Keep any Worker that can mirror profiles out of production traffic and scheduled execution until `012` and the postchecks pass.

## Migration review

| Files | Prerequisites and effects |
|---|---|
| `001–005` | Keep `001` in the ledger. `002` already supplied room ownership, both ownership indexes and the seeker table. `003` supplied the three identity columns and their defaults. `004` supplied timezone. `005` is a no-op because `001` already supplies consultant gender. Replaying the historical `ALTER TABLE` statements would fail on duplicate columns. |
| `006` | Creates `ai_chat_turn`, its room index, and the delete-cascading foreign key to `conversation`. Existing rooms and messages are untouched. |
| `007` | Adds seeker revisions, mirror retry state, nullable sharing consent, and the initial pending index. Existing rows start at revision `0`, mirrored revision `-1` and no sharing choice. |
| `008 → 009 → 010` | Creates the graph schema and 3 v1 revisions, adds 41 v2 revisions, then copies each reviewed base into its v3 revision and switches all 44 pointers. `008` fills missing pilot identity metadata and adjusts Arjun's bio and persona. `010` adjusts three psychology names and bios. Both preserve portraits, billing fields, IDs and statistics. No catalogue seeds are needed. |
| `011` | Creates chart-egress policy and receipt tables with zero approvals and receipts. |
| `012` | Requires `007`. Adds `mirror_reconciled` with default `0` and replaces the pending index so only reconciled rows can be selected for mirroring. Both ordinary Worker mirror paths also check this flag. The approved Worker checks Supabase before claiming a legacy profile. |

Use an insert-only repair of the existing `d1_migrations` ledger, followed by native Wrangler migration apply. `baseline.sql` checks the only ledger row, applicable column types and defaults, index shape and absence of partial `006–012` objects inside the same statement as the insert. It returns exactly four names on success and zero rows on a rejected baseline or rerun. This intentionally requires the ownership index predicate and key order specified by `002`. Wrangler records each pending migration with its SQL. Treat `006–012` as a sequence of migrations with separately committed steps. [Cloudflare D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/) · [D1 transaction semantics](https://developers.cloudflare.com/d1/sql-api/sql-statements/#transactions)

## 1. Rehearse locally

From the repository root with Node 22 or newer:

```bash
PYTHONDONTWRITEBYTECODE=1 python3 apps/chat-worker/release/d1-006-012/test-release.py
node --test --test-isolation=none apps/chat-worker/evaluation/profile-sync.test.mjs
```

The fixture uses 44 consultants, 54 conversations, 347 messages, 108 participants and 16 profiles, with DOB and birthplace on all 16, time on nine and timezone on zero. Its exercised overlap of three with six synthetic Supabase profiles is test data.

## 2. Record and verify the production baseline

Use the approved checkout, Wrangler version and Cloudflare account. Confirm that the database info reports the exact UUID above. Confirm that both backups and recovery points are usable and cover the current data, and record the D1 pre-change bookmark. Hold D1 writes, including transcript writes, for the before/after count comparison. If the counts have changed since the audit, reconcile the difference and record the new baseline before moving on. No user IDs are needed for the count comparison.

```bash
set -euo pipefail
umask 077
cd apps/chat-worker
release=release/d1-006-012
audit=$(mktemp -d /tmp/zeal-d1-release.XXXXXX)
npx --no-install wrangler d1 info zeal-chat-db -c wrangler.toml --json
npx --no-install wrangler d1 time-travel info DB -c wrangler.toml
sha256sum "$release"/{baseline,inventory,verify}.sql migrations/00[6-9]*.sql migrations/01[0-2]*.sql
npx --no-install wrangler d1 execute DB --remote -c wrangler.toml --json \
  --command="$(cat "$release/inventory.sql")" > "$audit/before.json"
jq -e '.[0].results == [{"name":"001_schema.sql"}]' "$audit/before.json"
jq '.[1].results' "$audit/before.json"
npx --no-install wrangler d1 execute DB --remote -c wrangler.toml --json \
  --command 'SELECT id, is_active FROM ai_consultant ORDER BY id;' > "$audit/roster.json"
jq -e --slurpfile roster evaluation/manifest.v1.json \
  '(.[0].results | length) == 44 and all(.[0].results[]; .is_active == 1) and
   ((.[0].results | map(.id) | sort) == ($roster[0].consultants | map(.id) | sort))' "$audit/roster.json"
```

Check that the approved checkout has just `001–012` under `migrations/`. Supabase needs the reviewed profile mirror migration and the matching zeal-dev issuer/service access before Worker cutover. The D1 batch alone neither claims Supabase profiles nor enables narration.

### Compare UUID overlap in a protected session

Set `PROTECTED_DIR` to an existing encrypted, access-restricted directory. From `apps/chat-worker`, use a read-authorized `zeal-dev-release` PostgreSQL service. These queries export only the two lists of profile UUIDs and leave them in that directory until it is cleaned up under the operator's retention policy. The script HMACs the UUIDs with one random in-memory key shared across both lists and prints only aggregate counts.

```bash
ids=$(mktemp -d "$PROTECTED_DIR/zeal-profile-ids.XXXXXX")
npx --no-install wrangler d1 execute DB --remote -c wrangler.toml --json \
  --command 'SELECT user_id FROM seeker_profile;' > "$ids/d1.json"
psql -XAtq -v ON_ERROR_STOP=1 --dbname='service=zeal-dev-release' \
  --command 'SELECT "userId"::text FROM public."BirthProfile";' > "$ids/supabase.txt"
python3 "$release/overlap.py" "$ids/d1.json" "$ids/supabase.txt"
```

Overlap is an inventory check. Shared UUIDs still need compatible profile values before claiming a baseline. D1-only UUIDs should be checked against `public."User"` in the current zeal-dev project before any manual reconciliation. Leave conflicting or prior-project rows quarantined. Keep UUIDs, digests and profile values out of the release ticket and shared logs.

## 3. Reconcile the ledger and apply 006–012

From the same shell and directory, after production approval:

```bash
npx --no-install wrangler d1 execute DB --remote -c wrangler.toml --json \
  --command="$(cat "$release/baseline.sql")" > "$audit/baseline.json"
jq -e '.[0].success and (.[0].results | map(.name)) ==
  ["002_ai_conversations.sql","003_consultant_identity.sql","004_seeker_timezone.sql","005_consultant_gender.sql"]' \
  "$audit/baseline.json"
npx --no-install wrangler d1 migrations list DB --remote -c wrangler.toml
```

Stop if the guarded repair returns zero rows, the schema differs, or Wrangler lists anything except the exact seven files below. Keep the observed evidence and diagnose drift before continuing.

```text
006_ai_chat_turn.sql
007_seeker_profile_revision.sql
008_consultant_knowledge_graph.sql
009_consultant_graph_roster.sql
010_consultant_graph_release.sql
011_chart_egress_policy.sql
012_seeker_profile_mirror_reconciliation.sql
```

```bash
npx --no-install wrangler d1 migrations apply DB --remote -c wrangler.toml
npx --no-install wrangler d1 execute DB --remote -c wrangler.toml --json \
  --command="$(cat "$release/inventory.sql")" > "$audit/after.json"
jq -S '.[1].results' "$audit/before.json" > "$audit/counts-before.json"
jq -S '.[1].results' "$audit/after.json" > "$audit/counts-after.json"
diff -u "$audit/counts-before.json" "$audit/counts-after.json"
printf '%s\n' migrations/*.sql | sed 's|^migrations/||' > "$audit/expected-ledger.txt"
jq -r '.[0].results[].name' "$audit/after.json" > "$audit/actual-ledger.txt"
diff -u "$audit/expected-ledger.txt" "$audit/actual-ledger.txt"
npx --no-install wrangler d1 execute DB --remote -c wrangler.toml --json \
  --command="$(cat "$release/verify.sql")" > "$audit/verify.json"
jq -e --slurpfile before "$audit/before.json" '
  ($before[0][1].results[0].profiles) as $total
  | all(.[]; .success)
    and .[0].results == [{"version":"graph-v1","revisions":3},
                         {"version":"graph-v2","revisions":41},
                         {"version":"graph-v3","revisions":44}]
    and .[1].results == [{"version":"graph-v3","active":44}]
    and .[2].results == [{"active_consultants_without_v3":0}]
    and .[3].results == [{"v3_without_active_consultant":0}]
    and .[4].results == [{"profiles":$total,"quarantined_legacy_profiles":$total,"mirror_candidates":0}]
    and (.[5].results[0].mirror_index | contains("WHERE mirror_reconciled = 1 AND mirrored_revision < revision"))
    and .[6].results == [{"existing_turns":0}]
    and .[7].results == [{"chart_egress_approvals":0,"chart_egress_receipts":0}]
    and .[8].results == []
' "$audit/verify.json"
```

Require one contiguous ledger from `001` to `012`, equal before/after counts, revision counts `3 / 41 / 44`, exactly 44 active v3 graphs and zero catalogue mismatches. Require every existing profile to be quarantined, zero mirror candidates, the readiness predicate in the pending index, zero turn records and chart-egress grants, and no foreign-key violations. Confirm the postchecks before any Worker release approval. Geocoding and live personalized narration stay disabled.

## 4. Failure and rollback

If the baseline guard rejects, keep the ledger unchanged and inspect the live definitions in a read-only session. If a migration fails or the connection drops, retain successfully applied migrations and inspect both the ledger and object definitions before resuming. A contiguous verified prefix can resume at the next pending migration with Wrangler. An unrecorded partial schema needs review before another apply. Leave a valid, already-recorded `002–005` baseline in place.

If verified data damage requires restoration, hold writes and Worker mirroring, record a new bookmark/export to preserve subsequent writes, and obtain separate restore approval. Verify the pre-change bookmark against the exact database UUID, then restore with:

```bash
npx --no-install wrangler d1 time-travel restore DB -c wrangler.toml --bookmark "$PRE_D1_BOOKMARK"
```

Time Travel overwrites the D1 database in place. Recheck counts, the ledger, and any writes since the bookmark. A D1 restore does not revert Supabase claims or mirrors. If mirroring ever went live, reconcile the two stores before reopening writes. [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
