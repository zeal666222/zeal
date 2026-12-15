# Human Chat Phase 2 database rollout

Use only a connection independently verified as primary Supabase `zeal-dev` (`dvnjzwvclulwgmsdssty`). A database name such as `postgres` is insufficient proof of project identity. The web session and server clients both read `NEXT_PUBLIC_SUPABASE_URL`. Worker-owned `ai-` chat rooms use the `zeal-chat-db` D1 binding. The Worker's separate Supabase profile mirror is outside this change. There are no steps for legacy Chat Supabase or D1.

## Preflight

1. Run [diagnostics.sql](diagnostics.sql) using a read-only operator connection. Save the catalog output through the approved operational channel. The script reads metadata, grants, policies, signatures, trigger definitions, and index validity. It does not read conversation or customer rows or emit function bodies.
2. Review the UUID message key, timestamp columns, `ConversationParticipant` pair uniqueness, effective RPC overloads, and current `Message` triggers. Verify the authenticated role has Realtime table privileges, `realtime.send(jsonb,text,text,boolean)` is installed, and publishers remain service-only. Check the dashboard setting that enforces private channels without changing it during preflight. Record any legacy public typing clients that must refresh at cutover.
3. Rehearse only the [Phase 2 migration](../../migrations/20261215000100_human_chat_phase2.sql) on a disposable clone or staging database. The migration contains executable schema checks and rejects unreviewed broadcaster shapes. Review unfamiliar triggers explicitly instead of relaxing preflight. Equivalent catalog indexes are reused. Missing indexes are built with regular write locks. Measure any builds in staging and reserve a maintenance window large enough for the measured build, app rollout and rollback. Existing `Message` and participant rows need no backfill.

## Approved cutover and verification

Pause Human Chat traffic and capture the old web deployment and catalog inventory. Apply only the Phase 2 file, run [verify.sql](verify.sql), and release the matching web version after PostgREST has refreshed its schema cache. Keep Human Chat paused between SQL and web rollout because older clients use direct writes that the database now blocks. Refresh open chat tabs. No automation in this change applies SQL or deploys the web app.

On staging, use designated customer and consultant accounts plus an unrelated account. Verify persisted send retry, equal-timestamp history across multiple pages, unread counts and exact seen receipts across tabs, and reconnect recovery over more than one history page. Check the Realtime logs for one canonical room event and one preview per inbox after a new message. Verify eligible participants can join and track only Presence on `chat-presence:<room UUID>`, and that a browser cannot send Broadcast events on that topic, the message topic, or inbox topics. A PostgreSQL RLS fixture checks these policy predicates. A staging browser smoke test still verifies the Supabase transport and dashboard configuration.

## Rollback

Pause Human Chat. Roll the web app back to the checkpoint version and apply [rollback.sql](rollback.sql) in the same maintenance window. Restore the original functions of the known broadcast triggers and rerun the diagnostic query before reopening traffic. Rollback leaves conversation data and read-marker columns in place. The Phase 1 UI only uses the timestamp portion of a read marker. Do not replay historical migrations, use `supabase db push`, or apply rollback to another project.
