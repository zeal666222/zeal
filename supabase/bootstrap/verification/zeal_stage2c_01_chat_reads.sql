-- REVIEW ONLY. Run after separately approved installation. No fixture writes.
SELECT p.oid::regprocedure AS function_name, pg_get_userbyid(p.proowner) AS owner,
       p.provolatile, p.prosecdef, p.proconfig, p.proacl,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute
FROM pg_proc AS p
WHERE p.oid IN (
  'public.user_is_in_conversation(uuid)'::regprocedure,
  'public.chat_read_inbox(uuid)'::regprocedure,
  'public.chat_read_history(uuid,timestamptz,integer)'::regprocedure
);

SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity, a.attname, r.role_name,
       has_column_privilege(r.role_name, c.oid, a.attnum, 'SELECT') AS can_select,
       has_column_privilege(r.role_name, c.oid, a.attnum, 'INSERT, UPDATE, REFERENCES')
         OR has_table_privilege(r.role_name, c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
         AS has_write_or_ddl_privilege
FROM pg_class AS c
JOIN pg_attribute AS a ON a.attrelid = c.oid
CROSS JOIN (VALUES ('anon'::name), ('authenticated'::name)) AS r(role_name)
WHERE c.oid IN ('public."Conversation"'::regclass,
                'public."ConversationParticipant"'::regclass,
                'public."Message"'::regclass)
  AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY c.relname, r.role_name, a.attnum;

SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE (schemaname = 'public' AND tablename IN ('Conversation', 'ConversationParticipant', 'Message'))
   OR (schemaname = 'realtime' AND tablename = 'messages');

SELECT pubname, schemaname, tablename FROM pg_publication_tables
WHERE schemaname = 'public' AND tablename IN ('Conversation', 'ConversationParticipant', 'Message');

BEGIN READ ONLY;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '', true),
       set_config('request.jwt.claims', '{}', true);
SELECT auth.uid() IS NULL AS missing_identity,
       NOT public.user_is_in_conversation('00000000-0000-0000-0000-000000000000') AS membership_denied,
       NOT EXISTS (SELECT 1 FROM public.chat_read_inbox()) AS inbox_empty,
       public.chat_read_history('00000000-0000-0000-0000-000000000000') =
         '{"isParticipant":false,"messages":[]}'::jsonb AS history_denied,
       NOT EXISTS (SELECT "conversationId", "userId", "lastReadAt" FROM public."ConversationParticipant")
         AS receipts_empty;
ROLLBACK;
