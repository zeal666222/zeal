BEGIN TRANSACTION READ ONLY;

SELECT
  count(*) FILTER (WHERE p."cheerCount" IS DISTINCT FROM coalesce(c.total, 0)) AS posts_with_cheer_drift,
  count(*) FILTER (WHERE p."commentCount" IS DISTINCT FROM coalesce(m.total, 0)) AS posts_with_comment_drift
FROM public."Post" p
LEFT JOIN (SELECT "postId", count(*) AS total FROM public."Cheer" GROUP BY "postId") c ON c."postId" = p.id
LEFT JOIN (SELECT "postId", count(*) AS total FROM public."Comment" GROUP BY "postId") m ON m."postId" = p.id;

SELECT count(*) AS duplicate_cheer_groups
FROM (SELECT 1 FROM public."Cheer" GROUP BY "postId", "userId" HAVING count(*) > 1) duplicates;

SELECT
  (SELECT count(*) FROM public."Cheer" c LEFT JOIN public."Post" p ON p.id = c."postId" WHERE p.id IS NULL) AS orphan_cheers,
  (SELECT count(*) FROM public."Comment" c LEFT JOIN public."Post" p ON p.id = c."postId" WHERE p.id IS NULL) AS orphan_comments,
  (SELECT count(*) FROM public."Comment" c LEFT JOIN public."Comment" parent ON parent.id = c."parentId"
    WHERE c."parentId" IS NOT NULL AND (parent.id IS NULL OR parent."postId" <> c."postId")) AS invalid_comment_parents;

SELECT c.relname, con.conname, pg_get_constraintdef(con.oid) AS definition
FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid
WHERE c.relnamespace = 'public'::regnamespace AND c.relname IN ('Post', 'Cheer', 'Comment', 'ContentReport')
ORDER BY c.relname, con.conname;

SELECT tablename, indexname, indexdef FROM pg_indexes
WHERE schemaname = 'public' AND tablename IN ('Post', 'Cheer', 'Comment', 'ContentReport');

SELECT event_object_table, trigger_name, event_manipulation, action_statement
FROM information_schema.triggers WHERE event_object_schema = 'public'
  AND event_object_table IN ('Post', 'Cheer', 'Comment', 'ContentReport');

SELECT tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies WHERE schemaname IN ('public', 'realtime')
  AND tablename IN ('Post', 'Cheer', 'Comment', 'ContentReport', 'messages');

SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants WHERE table_schema = 'public'
  AND table_name IN ('Post', 'Cheer', 'Comment', 'ContentReport', 'pending_post_reports')
  AND grantee IN ('anon', 'authenticated', 'service_role');

SELECT c.relname, c.relrowsecurity
FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace
  AND c.relname IN ('Post', 'Cheer', 'Comment', 'ContentReport');

SELECT table_name, column_name, data_type, column_default, is_nullable
FROM information_schema.columns WHERE table_schema = 'public'
  AND table_name IN ('Post', 'Cheer', 'Comment', 'ContentReport', 'Notification')
ORDER BY table_name, ordinal_position;

SELECT pubname, schemaname, tablename FROM pg_publication_tables
WHERE schemaname IN ('public', 'realtime')
  AND tablename IN ('Post', 'Cheer', 'Comment', 'ContentReport', 'messages');

WITH expected(signature) AS (VALUES
  ('public.safe_broadcast(text,text,text,text,jsonb,jsonb)'),
  ('public.publish_server_event(text,text,jsonb)'),
  ('public.set_post_cheer(uuid,boolean)'),
  ('public.toggle_cheer(uuid)'),
  ('public.toggle_cheer(uuid,uuid)'),
  ('public.create_post_comment(uuid,text,uuid,uuid)'),
  ('public.record_post_report(uuid,uuid,text,text)'),
  ('public.moderate_reported_posts(uuid[],uuid,text)')
)
SELECT signature, proc.oid IS NOT NULL AS installed, proc.prosecdef AS security_definer,
  has_function_privilege('anon', proc.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', proc.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('service_role', proc.oid, 'EXECUTE') AS service_execute
FROM expected LEFT JOIN pg_proc proc ON proc.oid = to_regprocedure(signature);

COMMIT;
