# Human Chat release runbook

## Verification boundary

The Chromium fixture opens the customer UI at 390 × 844 and the consultant UI at 1280 × 900 in separate browser contexts. It bundles the app components, hooks, and Tailwind configuration. The fixture owns authentication, HTTP responses, storage bytes, and realtime events, and blocks external requests. Database tests use synthetic data and disposable PostgreSQL. They exercise the actual migrations, RPCs and row-level security, including concurrent paid-session starts, duplicate heartbeats, settlement repair and ledger preservation. They do not use managed Supabase Storage or its Realtime transport.

The two-account browser rehearsal can be rerun with `ZEAL_BROWSER_PLAYWRIGHT` pointing to an installed `playwright-core` package and `ZEAL_TEST_CHROME` pointing to a local Chromium or Chrome executable. Run `node apps/web/tests/human-chat.browser.mjs` from the repository root.

## Production read-only preflight

Confirm primary Supabase `zeal-dev` (`dvnjzwvclulwgmsdssty`) independently against the project connection details. Confirm the web session, server, Realtime, and Storage clients use that same project. A database name is insufficient to identify the project. Keep AI Worker/D1 and the legacy Chat Supabase outside the cutover.

Run these files individually with an approved read-only operator connection. Use the effective catalog and grants to determine each phase's state. Record aggregate results and catalog metadata through the approved operational channel.

| Order | SQL | Review |
| --- | --- | --- |
| 1 | [Release state](release-state.sql) | Phase RPCs and tables, Storage RLS and bucket state, enabled billing policy rows, unsettled sessions and visible scheduler state. |
| 2 | [Phase 2 diagnostics](../human-chat-phase2/diagnostics.sql) | UUID message key, timestamp types, unique participant pair, effective RLS and grants, known message triggers, valid indexes and `realtime.send`. Review unfamiliar trigger shapes and measure missing index builds on staging. |
| 3 | [Phase 3 preflight](../human-chat-phase3/preflight.sql) | Wallet versioning, unique wallet and consultant user keys, unique ledger reference, transaction types and legacy Human Chat sessions. The migration checks the effective key constraints. Review any legacy holds with finance before proceeding. |
| 4 | [Legacy public attachment inventory](legacy-attachment-inventory.sql) | Aggregate references for separate remediation. A matching public link is only an inventory candidate. |

Require zero enabled billing policy rows and zero unresolved managed paid sessions before reopening traffic. For Phase 4, require RLS on both Storage relations. An absent `human-chat-private` bucket is expected before installation. If that bucket exists, verify the complete Phase 4 installation, grants and policies before treating it as installed. Stop on partial phases, an unexpectedly public or conflicting bucket, unfamiliar triggers, or unverified project identity. Keep the existing schema until the discrepancy is reviewed.

## Managed Supabase staging gate

Use an approved separate Supabase project with the release web build, two synthetic participant accounts, and an unrelated account. These checks remain open until exercised on managed infrastructure.

- **Auth and PostgREST.** Sign in through both web interfaces. Verify each phase's RPCs resolve through the correct Data API with their intended session or server role. Check that the unrelated and signed-out accounts cannot retrieve history, send, mark read, upload, or open a copied attachment URL. Check that switching accounts clears the old transcript and draft.
- **Realtime.** Verify one canonical room message and one preview per participant inbox, private typing and Presence, outsider denial, and rejection of browser-originated message Broadcast. Disconnect and reconnect a participant, then compare recovered messages, read receipts, and unread counts after reload. Record the dashboard's `Allow public access` setting and verify private topics with the intended configuration. A project-wide setting change requires separate review because it can disconnect clients and affect other channels. [Supabase Realtime settings](https://supabase.com/docs/guides/realtime/settings)
- **Storage.** Exercise attachment-only sends, previews, downloads, invalid files, retries, and direct public and authenticated Storage URL denial with synthetic objects. Test authorization again after a participant loses access and after sign-out. Verify the attachment cleanup job with an expired, unbound fixture and confirm attached objects survive. [Supabase Storage access control](https://supabase.com/docs/guides/storage/security/access-control)
- **Paid disabled.** Confirm the policy remains absent or disabled, the positive-rate customer send fails closed, and a free Human Chat still sends. Keep the phase's paid lifecycle exercises in the disposable synthetic wallet fixture.

## Scheduler dependencies

- **Abandoned uploads.** `vercel.json` schedules `GET /api/cron/post-uploads` at 04:17 UTC daily. The handler requires the configured `CRON_SECRET` Bearer header and uses the primary Supabase server credentials with the Phase 4 claim RPC. The secret stays in server configuration. Confirm the job appears in Vercel and check its latest HTTP result and `chat.removed` / `chat.failed` counters. The job reclaims unbound uploads after their 24-hour expiry, with a retry lease for unsuccessful deletions. Vercel schedules on production deployments, so a regular Preview does not validate scheduling. Use an approved isolated scheduler-enabled staging project or invoke only the staging handler with its secret and synthetic objects to verify handler behavior. [Vercel Cron Jobs](https://vercel.com/docs/cron-jobs)
- **Paid expiry.** The Phase 3 [schedule script](../human-chat-phase3/schedule.sql) is for a future approved paid release. It requires `pg_cron`, schedules `zeal-human-chat-expiry` every minute, and calls `human_chat_paid_expire()`. Paid starts and metering require a successful sweep less than two minutes old. Leave the schedule script unapplied and paid policy disabled for this release. If a prior rollout left unsettled sessions, pause the release and preserve any existing expiry worker while finance reviews the [stop-and-drain procedure](../human-chat-phase3/rollback.sql).

## Coordinated cutover

1. Complete read-only preflight, record the current web deployment and catalog state, and complete the managed staging gate. Obtain approval for the production maintenance window. This workflow uses the existing production configuration and keeps paid chat disabled throughout.
2. Pause Human Chat traffic. Apply only the missing, fully reviewed migrations in this order: [Phase 2](../../migrations/20261215000100_human_chat_phase2.sql), [Phase 3](../../migrations/20261215000200_human_chat_settlement.sql), [Phase 4](../../migrations/20261215000300_human_chat_attachments.sql). Apply each file as its own transaction. Use effective schema evidence to skip complete phases. Historical replay and `supabase db push` are outside this procedure. Phase 2 changes direct-write permissions, and the release web code requires the Phase 4 RPCs, so keep traffic paused across the SQL and web cutover.
3. Wait for the PostgREST schema reload, then run [release state](release-state.sql) again and the Phase [2](../human-chat-phase2/verify.sql), [3](../human-chat-phase3/verify.sql), and [4](../human-chat-phase4/verify.sql) checks. Expect `paid_starts_enabled = false`, a private bucket, restrictive Storage policies on buckets and objects, participant-scoped read RPCs, and service-only send and cleanup RPCs. Confirm the data API resolves the RPCs as well as checking the catalog. [Supabase schema-cache documentation](https://supabase.com/kb/troubleshooting/refresh-postgrest-schema)
4. Release the exact reviewed web commit while Human Chat is paused. Force stale chat tabs to reload or show the maintenance screen until refreshed. Use designated approved accounts for smoke checks, confirm paid starts remain disabled, then reopen Human Chat. Check the next scheduled cleanup result. Git-triggered Vercel deployments are disabled for `feature/aditya/chat-functionality` so publishing the branch is independent of this release. [Vercel Git configuration](https://vercel.com/docs/project-configuration/git-configuration)

## Rollback rehearsal

Keep chat paused during application rollback. When rolling back only Phase 4, the Phase 3 messaging RPC remains callable. Preserve the Phase 4 private bucket, objects, metadata and RPCs. Phase 3 can show the attachment placeholder but cannot open Phase 4 attachments. Resume Phase 4 cleanup when the compatible web version returns. Preserve all billing journals and ledger records. Use the Phase 3 [stop-and-drain procedure](../human-chat-phase3/rollback.sql) if there are any active paid sessions; with paid chat disabled this should be a no-op.

The Phase 2 rollback script is for a Phase 2-only database. It now blocks execution when later billing or attachment objects exist, because dropping the shared Phase 2 functions would break them. If the earlier full application must be restored from a combined deployment, keep Human Chat paused until a compatibility or data-preserving recovery plan has been approved and rehearsed. Never use rollback to delete private objects or financial records.

## Legacy public attachment inventory and remediation

The old Human Chat composer uploaded to the generic public endpoint without a chat-specific folder. A generated `uploads/<uploader UUID>/<object UUID>.<extension>` key is evidence of upload shape. It is insufficient to establish ownership or exclusivity, because that endpoint also served other consumers and messages could contain pasted URLs.

1. Run the aggregate-only [inventory SQL](legacy-attachment-inventory.sql) with an approved read-only primary connection. It returns counts by verified host, path shape, sender match, storage metadata presence and message deletion status. For historical R2, set the exact approved public origin and path prefix in the transaction as documented in the SQL. This report scans known Markdown references and leaves raw links, keys and identities out of its output. It cannot enumerate unreferenced objects or links originating outside the recognized message format. Keep production counts pending until the operator runs it.
2. Use a restricted operator workspace to compare potential candidates against approved R2 and Supabase object metadata, upload provenance, conversation membership at upload time, and references in other chats and platform modules. Treat ownership conflicts, shared objects, unsupported formats and unknown origins as unresolved. Review deleted-message and retention policy before copying any bytes.
3. For verified unique objects, prototype an approved, idempotent private copy and message association in staging. Preserve message IDs and timestamps, validate content, and verify both participants can read the private copy while unrelated and signed-out users are denied. Keep the old reference hidden during validation. Do not fetch arbitrary message URLs or trust a filename or inferred uploader by itself.
4. Treat revocation of the original public object and CDN copies as a separate approved operation after ownership, dependency and retention sign-off. Phase 5 performs no copying, deletion, or public-object changes.
