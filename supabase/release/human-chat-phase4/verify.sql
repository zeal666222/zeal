BEGIN READ ONLY;

SELECT id, public, file_size_limit, allowed_mime_types
FROM storage.buckets WHERE id = 'human-chat-private';

SELECT schemaname, tablename, policyname, permissive, roles, cmd
FROM pg_policies WHERE schemaname = 'storage'
  AND policyname IN ('zeal_human_chat_storage_server_only', 'zeal_human_chat_bucket_server_only');

SELECT p.proname,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN (
  'human_chat_attachment_list', 'human_chat_attachment_access',
  'human_chat_send_with_attachments', 'human_chat_claim_orphan_uploads'
) ORDER BY p.proname;

SELECT relrowsecurity AS metadata_rls,
  has_table_privilege('anon', oid, 'SELECT') AS anon_read,
  has_table_privilege('authenticated', oid, 'SELECT') AS authenticated_read
FROM pg_class WHERE oid = 'public."HumanChatAttachment"'::regclass;

ROLLBACK;
