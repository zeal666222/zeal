-- Run in the target project's SQL editor with catalog access. Reads metadata only.
BEGIN READ ONLY;

SELECT c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS force_rls,
       pg_get_constraintdef(pk.oid) AS primary_key,
       format_type(id.atttypid, id.atttypmod) AS id_type
FROM pg_class c
JOIN pg_attribute id ON id.attrelid = c.oid AND id.attname = 'id'
LEFT JOIN pg_constraint pk ON pk.conrelid = c.oid AND pk.contype = 'p'
WHERE c.oid = 'public."User"'::regclass;

-- Effective privileges include column, table, inherited, and PUBLIC grants.
SELECT role_name, a.attname AS column_name,
       has_column_privilege(role_name::name, a.attrelid, a.attnum, 'SELECT') AS can_select,
       has_column_privilege(role_name::name, a.attrelid, a.attnum, 'UPDATE') AS can_update
FROM pg_attribute a
CROSS JOIN (VALUES ('anon'), ('authenticated'), ('service_role')) roles(role_name)
WHERE a.attrelid = 'public."User"'::regclass AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY role_name, a.attnum;

SELECT policyname, permissive, roles, cmd, qual AS using_expression, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'User'
ORDER BY policyname;

SELECT p.oid::regprocedure AS signature, p.prosecdef AS security_definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'update_profile';

ROLLBACK;
