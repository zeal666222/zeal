BEGIN READ ONLY;

-- Verify columns and effective row policies without selecting account data.
SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('Consultant', 'Service', 'ConsultantService', 'ConsultantPage', 'PricingChangeRequest')
ORDER BY table_name, ordinal_position;

SELECT tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('User', 'Consultant', 'Service', 'ConsultantService', 'Booking',
    'Wallet', 'Transaction', 'PricingChangeRequest', 'ConsultantPage', 'ConversationParticipant')
ORDER BY tablename, policyname;

SELECT c.relname AS relation, c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls,
  has_table_privilege('authenticated', c.oid, 'SELECT') AS authenticated_select,
  has_table_privilege('authenticated', c.oid, 'UPDATE') AS authenticated_update
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('Consultant', 'Service', 'ConsultantService', 'Booking', 'Wallet',
    'Transaction', 'PricingChangeRequest', 'ConsultantPage', 'ConversationParticipant', 'mv_consultant_directory')
ORDER BY c.relname;

WITH expected(name) AS (VALUES
  ('verify_consultant'), ('search_consultants'), ('refresh_consultant_directory'),
  ('get_or_create_conversation'), ('open_human_conversation'), ('chat_read_inbox'),
  ('human_chat_room_access'), ('human_chat_inbox_summary'), ('human_chat_history'),
  ('human_chat_mark_read'), ('human_chat_send_with_attachments'),
  ('booking_decision'), ('reserve_booking_checkout'), ('request_pricing_change'),
  ('request_withdrawal'), ('update_consultant_bank'), ('upsert_consultant_page')
)
SELECT expected.name, p.oid::regprocedure AS signature, pg_get_function_arguments(p.oid) AS arguments,
  p.prosecdef AS security_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute
FROM expected
LEFT JOIN (pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace AND n.nspname = 'public')
  ON p.proname = expected.name
ORDER BY expected.name, signature;

SELECT c.relname AS relation, t.tgname AS trigger, t.tgenabled, t.tgfoid::regprocedure AS handler
FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND NOT t.tgisinternal
  AND c.relname IN ('User', 'Consultant', 'ConsultantService', 'Booking', 'Message', 'ConversationParticipant')
ORDER BY c.relname, t.tgname;

SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('Consultant', 'ConsultantService', 'Service', 'Booking', 'ConversationParticipant', 'Message')
ORDER BY tablename, indexname;

SELECT count(DISTINCT slug) FILTER (
  WHERE coalesce((to_jsonb(s)->>'is_active')::boolean, (to_jsonb(s)->>'isActive')::boolean, false)
) AS active_service_slugs
FROM public."Service" s;

SELECT count(*) AS service_links, count(DISTINCT consultant_id) AS tagged_consultants
FROM public."ConsultantService";

SELECT count(*) AS approved_active,
  count(*) FILTER (WHERE c."isVerified") AS verified_flag,
  count(*) FILTER (WHERE a.id IS NULL) AS missing_auth,
  count(*) FILTER (WHERE u.role = 'CLIENT_ADMIN' AND a.id IS NOT NULL) AS studio_eligible,
  count(*) FILTER (WHERE u.is_online AND u."lastSeenAt" >= now() - interval '120 seconds') AS online_fresh
FROM public."Consultant" c
JOIN public."User" u ON u.id = c."userId"
LEFT JOIN auth.users a ON a.id = u.id
WHERE c.status = 'VERIFIED' AND c."isActive";

ROLLBACK;
