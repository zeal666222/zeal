-- REVIEW ONLY. Manually confirm the selected Supabase project is zeal-dev
-- (dvnjzwvclulwgmsdssty). A database name or postgres role cannot prove this.
BEGIN;
SET LOCAL lock_timeout = '500ms';
SET LOCAL statement_timeout = '10s';
SET LOCAL idle_in_transaction_session_timeout = '15s';

LOCK TABLE public."Message" IN SHARE ROW EXCLUSIVE MODE;

DO $guard$
BEGIN
  IF current_user <> 'postgres' OR NOT EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_class idx ON idx.oid = i.indexrelid
    JOIN pg_am am ON am.oid = idx.relam
    WHERE i.indexrelid = to_regclass('public.zeal_message_room_created_id_idx')
      AND i.indrelid = 'public."Message"'::regclass
      AND am.amname = 'btree' AND i.indnkeyatts = 3 AND i.indnatts = 3
      AND NOT i.indisunique AND i.indpred IS NULL AND i.indexprs IS NULL
      AND i.indkey[0] = (SELECT attnum FROM pg_attribute WHERE attrelid = i.indrelid AND attname = 'conversationId' AND NOT attisdropped)
      AND i.indkey[1] = (SELECT attnum FROM pg_attribute WHERE attrelid = i.indrelid AND attname = 'createdAt' AND NOT attisdropped)
      AND i.indkey[2] = (SELECT attnum FROM pg_attribute WHERE attrelid = i.indrelid AND attname = 'id' AND NOT attisdropped)
      AND i.indoption[0] = 0 AND i.indoption[1] = 3 AND i.indoption[2] = 3
  ) THEN
    RAISE EXCEPTION 'Expected the exact reviewed Message index under the postgres role';
  END IF;
END;
$guard$;

-- Default RESTRICT protects dependencies. No other indexes are removed.
DROP INDEX public.zeal_message_room_created_id_idx RESTRICT;
COMMIT;
