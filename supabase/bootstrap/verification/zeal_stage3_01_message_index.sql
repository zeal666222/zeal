-- REVIEW ONLY. Manually confirm the selected Supabase project is zeal-dev
-- (dvnjzwvclulwgmsdssty). A database name or postgres role cannot prove this.
BEGIN READ ONLY;
SET LOCAL lock_timeout = '500ms';
SET LOCAL statement_timeout = '10s';
SET LOCAL idle_in_transaction_session_timeout = '15s';

SELECT i.indexrelid::regclass AS index_name,
       i.indisvalid, i.indisready, i.indislive,
       pg_get_indexdef(i.indexrelid) AS definition,
       pg_relation_size(i.indexrelid) AS index_bytes,
       tbl.relrowsecurity AS rls_enabled,
       tbl.relforcerowsecurity AS rls_forced
FROM pg_index i
    JOIN pg_class idx ON idx.oid = i.indexrelid
    JOIN pg_am am ON am.oid = idx.relam
JOIN pg_class tbl ON tbl.oid = i.indrelid
WHERE i.indexrelid = to_regclass('public.zeal_message_room_created_id_idx')
      AND i.indrelid = 'public."Message"'::regclass
      AND am.amname = 'btree' AND i.indnkeyatts = 3 AND i.indnatts = 3
      AND NOT i.indisunique AND i.indpred IS NULL AND i.indexprs IS NULL
      AND i.indkey[0] = (SELECT attnum FROM pg_attribute WHERE attrelid = i.indrelid AND attname = 'conversationId' AND NOT attisdropped)
      AND i.indkey[1] = (SELECT attnum FROM pg_attribute WHERE attrelid = i.indrelid AND attname = 'createdAt' AND NOT attisdropped)
      AND i.indkey[2] = (SELECT attnum FROM pg_attribute WHERE attrelid = i.indrelid AND attname = 'id' AND NOT attisdropped)
      AND i.indoption[0] = 0 AND i.indoption[1] = 3 AND i.indoption[2] = 3;

-- Expect one valid, ready, live row, with RLS enabled and unforced.
-- Use the history and preview statements in chat-explain.sql for optional
-- planner-only checks. The sparse development table may prefer a seq scan.
ROLLBACK;
