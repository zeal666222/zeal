# Human Chat private attachments

The Phase 4 migration uses primary Supabase. It adds a private bucket, server-managed attachment metadata, participant-scoped reads, and a message transaction that delegates to the Phase 2 and Phase 3 send functions. It creates no billing policy or schedule. The existing post-upload cron also reclaims unbound chat uploads after 24 hours. A failed cleanup claim can be retried after its 15-minute lease.

## Isolated verification

1. Verify the effective Phase 2 membership and message functions, the Phase 3 customer send function, Storage RLS, and the absence of an existing `human-chat-private` bucket. The migration checks these prerequisites before creating objects.
2. Apply only the Phase 4 migration to a disposable environment with those prerequisites. Run `verify.sql` against that environment. Verify with two participant accounts and a third account that copied app URLs cannot be opened by the third account or after sign-out. Verify the Storage public and authenticated object endpoints also refuse direct reads, and exercise the existing cron with synthetic abandoned uploads.
3. Verify the full flow in a browser with the same conversation open on both sides. Send files with and without captions, retry a partial failure, download from both roles, and switch accounts with the old attachment URL open.

## Rollback

Revert the application to the Phase 3 checkpoint and keep the bucket private. Preserve the Phase 4 table, RPCs, and objects once any attachments exist so the new client can restore access later. The Phase 3 client displays the attachment-only marker and has no private file viewer. Its Cron handler does not reclaim chat drafts. After review, the Phase 4 cleanup worker can be reintroduced with the application, or an authorized operator can call the claim RPC and remove the returned objects through the Storage API before deleting their metadata. Never delete Storage objects by writing directly to Storage tables.

## Legacy attachments

Human Chat renders plain text and replaces historical Markdown links with a placeholder. The app no longer requests those URLs. Previously copied public URLs can remain usable at their original host. Inventory legacy keys and confirm ownership and references before moving or revoking any objects. The old public upload route did not persist a reliable per-message ownership record, so Phase 4 does not automatically claim or delete old objects that may be used by other modules.

Uploads accept static PNG, JPEG, WebP and UTF-8 TXT up to 4 MiB each, with up to five files per message. Images are decoded and re-encoded before storage. Text files download with an attachment disposition.
