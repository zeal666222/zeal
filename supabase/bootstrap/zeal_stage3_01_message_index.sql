-- REVIEW ONLY. Manually confirm the selected Supabase project is zeal-dev
-- (dvnjzwvclulwgmsdssty). A database name or postgres role cannot prove this.
BEGIN;
SET LOCAL lock_timeout = '500ms';
SET LOCAL statement_timeout = '10s';
SET LOCAL idle_in_transaction_session_timeout = '15s';
SET LOCAL maintenance_work_mem = '16MB';

-- A normal build blocks writes. Take the build lock before inspecting the
-- catalog so a competing index build cannot race this preflight.
LOCK TABLE public."Message" IN SHARE ROW EXCLUSIVE MODE;

DO $preflight$
DECLARE
  rel constant regclass := 'public."Message"'::regclass;
  room_att smallint;
BEGIN
  IF current_user <> 'postgres' OR NOT EXISTS (
    SELECT 1 FROM pg_class
    WHERE oid = rel AND relkind = 'r' AND relpersistence = 'p'
      AND relowner = 'postgres'::regrole AND relrowsecurity AND NOT relforcerowsecurity
  ) THEN
    RAISE EXCEPTION 'Unexpected execution role, relation, ownership or RLS flags';
  END IF;

  IF pg_table_size(rel) > 16 * 1024 * 1024 THEN
    RAISE EXCEPTION 'Message exceeds the 16 MiB development-only build ceiling';
  END IF;

  IF 4 <> (
    SELECT count(*) FROM pg_attribute
    WHERE attrelid = rel AND attnum > 0 AND NOT attisdropped
      AND ((attname IN ('conversationId', 'id') AND atttypid = 'uuid'::regtype)
        OR (attname IN ('createdAt', 'deletedAt') AND atttypid = 'timestamptz'::regtype))
  ) THEN
    RAISE EXCEPTION 'Unexpected Message key types';
  END IF;

  SELECT attnum INTO room_att FROM pg_attribute
  WHERE attrelid = rel AND attname = 'conversationId' AND NOT attisdropped;
  IF to_regclass('public.zeal_message_room_created_id_idx') IS NOT NULL OR EXISTS (
    SELECT 1 FROM pg_index i
    WHERE i.indrelid = rel AND NOT i.indisprimary
      AND (room_att = ANY(i.indkey::smallint[]) OR i.indexprs IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Potential duplicate or overlapping Message index. Review the catalog before proceeding';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid
    WHERE i.indrelid = rel AND i.indisprimary AND i.indisvalid AND i.indisready
      AND i.indnkeyatts = 1 AND i.indkey[0] = a.attnum AND a.attname = 'id'
  ) THEN
    RAISE EXCEPTION 'Expected valid Message primary key';
  END IF;
END;
$preflight$;

CREATE INDEX zeal_message_room_created_id_idx
  ON public."Message" USING btree ("conversationId", "createdAt" DESC, id DESC);

DO $verify$
BEGIN
  IF NOT EXISTS (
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
      AND i.indisvalid AND i.indisready AND i.indislive
  ) THEN
    RAISE EXCEPTION 'New index does not match the reviewed definition';
  END IF;
END;
$verify$;

COMMIT;
