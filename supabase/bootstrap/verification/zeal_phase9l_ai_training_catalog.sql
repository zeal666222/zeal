-- Metadata-only verification after separately approved installation.
BEGIN READ ONLY;
SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity, pg_get_userbyid(c.relowner) AS owner,
       r.rolname,
       has_schema_privilege(r.oid, n.oid, 'USAGE') AS schema_usage,
       has_table_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS direct_access,
       has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES') AS column_access
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
CROSS JOIN pg_catalog.pg_roles r
WHERE n.nspname='zeal_training' AND c.relkind='r' AND r.rolname IN ('anon','authenticated','service_role')
ORDER BY c.relname,r.rolname;
SELECT p.oid::regprocedure AS signature,p.prosecdef,p.proconfig,pg_get_userbyid(p.proowner) AS owner,r.rolname,
       has_function_privilege(r.oid,p.oid,'EXECUTE') AS executable
FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
CROSS JOIN pg_catalog.pg_roles r
WHERE ((n.nspname='public' AND p.proname IN ('ai_training_apply','ai_training_snapshot')) OR n.nspname='zeal_training')
  AND r.rolname IN ('anon','authenticated','service_role')
ORDER BY 1,r.rolname;
SELECT polname, polcmd, polpermissive, polroles
FROM pg_catalog.pg_policy
WHERE polrelid IN (SELECT oid FROM pg_catalog.pg_class WHERE relnamespace='zeal_training'::regnamespace);
SELECT count(*) AS d1_seeds, count(*) FILTER (WHERE local_release_allowed) AS locally_eligible
FROM zeal_training.consultant;
ROLLBACK;
