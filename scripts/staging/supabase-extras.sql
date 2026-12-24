-- Read-only: run against PRODUCTION with psql -XAt to PRINT the DDL that a schema-only dump of public and
-- zeal_training leaves out. Apply the printed file to the STAGING project afterwards; it is safe to apply twice.
-- Nothing here writes.
--   /usr/lib/postgresql/17/bin/psql "$PROD_DB_URL" -XAt -v ON_ERROR_STOP=1 -f scripts/staging/supabase-extras.sql > /tmp/zeal-extras.sql
-- Covers, as found in supabase/migrations:
--   * triggers on auth.users (on_auth_user_created, zz_seed_customer_registration_profile) that create app rows at sign-up;
--   * RLS policies on realtime.messages (32), storage.objects and storage.buckets;
--   * tables in the supabase_realtime publication;
--   * storage bucket definitions (configuration only, no objects).
BEGIN READ ONLY;

SELECT '-- triggers on auth.users';
SELECT format('DROP TRIGGER IF EXISTS %I ON auth.users;', t.tgname) || E'\n' || pg_get_triggerdef(t.oid) || ';'
FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'auth' AND c.relname = 'users' AND NOT t.tgisinternal
ORDER BY t.tgname;

SELECT '-- RLS policies on realtime and storage';
SELECT format('DROP POLICY IF EXISTS %I ON %I.%I;', policyname, schemaname, tablename) || E'\n' ||
  format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s%s%s;', policyname, schemaname, tablename, permissive, cmd,
    array_to_string(roles, ', '),
    CASE WHEN qual IS NOT NULL THEN ' USING (' || qual || ')' ELSE '' END,
    CASE WHEN with_check IS NOT NULL THEN ' WITH CHECK (' || with_check || ')' ELSE '' END)
FROM pg_policies
WHERE schemaname IN ('realtime', 'storage')
ORDER BY schemaname, tablename, policyname;

SELECT '-- supabase_realtime publication';
SELECT format('DO $x$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE %I.%I; EXCEPTION WHEN duplicate_object THEN NULL; END $x$;', schemaname, tablename)
FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
ORDER BY schemaname, tablename;

SELECT '-- storage buckets (configuration only)';
SELECT format('INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES (%L, %L, %L, %L, %L) ON CONFLICT (id) DO NOTHING;',
  id, name, public, file_size_limit, allowed_mime_types)
FROM storage.buckets ORDER BY id;

ROLLBACK;
