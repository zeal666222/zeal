-- Metadata only. Run on the verified primary zeal-dev connection.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '15s';

SELECT current_database() AS database_name, current_user AS catalog_reader,
  current_setting('server_version') AS postgres_version, current_setting('transaction_read_only') AS read_only;

SELECT c.oid::regclass AS relation, c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls,
  a.attname AS column_name, format_type(a.atttypid, a.atttypmod) AS column_type, a.attnotnull AS not_null,
  has_column_privilege('authenticated', c.oid, a.attnum, 'SELECT') AS browser_select,
  has_column_privilege('authenticated', c.oid, a.attnum, 'INSERT') AS browser_insert,
  has_column_privilege('authenticated', c.oid, a.attnum, 'UPDATE') AS browser_update,
  has_column_privilege('service_role', c.oid, a.attnum, 'INSERT') AS service_insert
FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
WHERE c.oid = ANY(ARRAY[to_regclass('public."Message"'), to_regclass('public."Conversation"'),
  to_regclass('public."ConversationParticipant"'), to_regclass('realtime.messages')])
  AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY c.oid::regclass::text, a.attnum;

SELECT conrelid::regclass AS relation, conname, pg_get_constraintdef(oid) AS definition, convalidated
FROM pg_constraint WHERE conrelid IN (to_regclass('public."Message"'), to_regclass('public."ConversationParticipant"'))
ORDER BY 1, 2;

SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check FROM pg_policies
WHERE (schemaname = 'public' AND tablename IN ('Message', 'Conversation', 'ConversationParticipant'))
   OR (schemaname = 'realtime' AND tablename = 'messages') ORDER BY 1, 2, 3;

SELECT n.nspname AS schema_name, p.oid::regprocedure AS signature, pg_get_function_result(p.oid) AS returns,
  pg_get_userbyid(p.proowner) AS owner, p.prosecdef AS security_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS browser_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute,
  md5(p.prosrc) AS body_fingerprint
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND (p.proname LIKE 'human_chat_%' OR p.proname IN (
  'get_or_create_conversation','open_human_conversation','user_is_in_conversation','chat_read_history','chat_read_inbox',
  'auto_start_chat_billing','safe_broadcast','publish_server_event','may_read_server_topic')))
  OR (n.nspname = 'realtime' AND p.proname IN ('send','broadcast_changes','topic'))
ORDER BY n.nspname, p.proname, p.oid;

SELECT t.tgrelid::regclass AS relation, t.tgenabled, pg_get_triggerdef(t.oid) AS definition,
  t.tgfoid::regprocedure AS trigger_function, md5(p.prosrc) AS body_fingerprint,
  p.prosrc ~* 'broadcast|realtime[.]send' AS references_realtime
FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid
WHERE NOT t.tgisinternal AND t.tgrelid IN (to_regclass('public."Message"'), to_regclass('public."Conversation"'),
  to_regclass('public."ConversationParticipant"'), to_regclass('realtime.messages')) ORDER BY 1, t.tgname;

SELECT indrelid::regclass AS relation, indexrelid::regclass AS index, indisvalid, indisready, pg_get_indexdef(indexrelid)
FROM pg_index WHERE indrelid IN (to_regclass('public."Message"'), to_regclass('public."ConversationParticipant"')) ORDER BY 1, 2;

ROLLBACK;
