-- REVIEW ONLY. Read-only pre-install rollback generator. Export rollback_sql
-- before installation. Review the preflight catalog against the forward draft.
-- Fresh rollback removes only the installed RPCs using RESTRICT. Existing
-- rollback may restore vulnerable definitions and broad EXECUTE grants.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL search_path = pg_catalog;

DO $preflight$
DECLARE
  v_get oid := to_regprocedure('public.get_birth_profile(uuid)');
  v_modern oid := to_regprocedure('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text,text)');
  v_legacy oid := to_regprocedure('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text)');
BEGIN
  IF current_user <> 'postgres'
     OR (v_get IS NULL) <> (v_modern IS NULL)
     OR (v_get IS NULL AND v_legacy IS NOT NULL)
     OR EXISTS (
    SELECT 1 FROM pg_proc AS p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('get_birth_profile', 'upsert_birth_profile')
      AND (NOT (p.oid = ANY(array_remove(ARRAY[v_get, v_modern, v_legacy], NULL)))
           OR p.proowner <> 'postgres'::regrole
           OR NOT p.prosecdef OR p.prorettype <> 'jsonb'::regtype)
  ) THEN
    RAISE EXCEPTION 'Unexpected birth-profile rollback baseline';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_proc AS p
    CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS a
    WHERE p.oid IN (v_get, v_modern, v_legacy)
      AND (a.grantor <> p.proowner
           OR (a.grantee <> p.proowner AND a.is_grantable)
           OR a.grantee NOT IN (0, p.proowner, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole))
  ) THEN
    RAISE EXCEPTION 'Unhandled birth-profile grants; review separately';
  END IF;
END;
$preflight$;

-- These fingerprints are md5(prosrc) for the exact dollar-quoted forward
-- bodies. They guard against rolling back over a later body revision.
WITH targets(signature, forward_body_md5, ord) AS (
  VALUES
    ('public.get_birth_profile(uuid)', '1a7ff7eb854bf4d9903862839681d467', 1),
    ('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text,text)', '44c9472f031d19a9f247e9a75d7d64d3', 2),
    ('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text)', '5684048e16c8ef83a5a046116ed62e69', 3)
), baseline AS (
  SELECT t.*, p.oid, p.proowner,
         CASE WHEN p.oid IS NOT NULL THEN coalesce(p.proacl, acldefault('f', p.proowner)) END AS acl,
         CASE WHEN p.oid IS NOT NULL THEN pg_get_functiondef(p.oid) END AS definition
  FROM targets AS t
  LEFT JOIN pg_proc AS p ON p.oid = to_regprocedure(t.signature)
  WHERE t.ord < 3 OR p.oid IS NOT NULL
), restore AS (
  SELECT b.*,
         CASE WHEN b.oid IS NULL THEN
           format('DROP FUNCTION %s RESTRICT;', b.signature)
         ELSE
           rtrim(b.definition) || E';\n' ||
           format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role;', b.signature) ||
           coalesce(E'\n' || (
             SELECT string_agg(format('GRANT EXECUTE ON FUNCTION %s TO %s;', b.signature,
                                      CASE WHEN a.grantee = 0 THEN 'PUBLIC'
                                           ELSE quote_ident(pg_get_userbyid(a.grantee)) END),
                               E'\n' ORDER BY a.grantee)
             FROM aclexplode(b.acl) AS a
             WHERE a.grantee <> b.proowner AND a.privilege_type = 'EXECUTE'
           ), '')
         END AS ddl
  FROM baseline AS b
)
SELECT CASE WHEN count(oid) = 0
         THEN E'-- FRESH INSTALL ROLLBACK. Restores RPC absence and removes API availability.\n'
         ELSE E'-- UNSAFE LEGACY ROLLBACK. Restrict API access before restoring old bodies.\n'
       END ||
       E'BEGIN;\nSET LOCAL lock_timeout = ''2s'';\nSET LOCAL statement_timeout = ''5s'';\nSET LOCAL search_path = pg_catalog;\n' ||
       format($guard$
DO $restore_guard$
BEGIN
  IF current_user <> 'postgres' OR (
    SELECT count(*) FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace
      AND proname IN ('get_birth_profile', 'upsert_birth_profile')
  ) <> %s OR EXISTS (
    SELECT 1
    FROM unnest(%L::text[], %L::text[]) WITH ORDINALITY AS expected(signature, body_md5, ord)
    LEFT JOIN pg_proc AS p ON p.oid = to_regprocedure(expected.signature)
    WHERE p.oid IS NULL OR p.proowner <> 'postgres'::regrole OR NOT p.prosecdef
       OR p.prokind <> 'f' OR p.prorettype <> 'jsonb'::regtype OR p.proretset
       OR p.prolang <> (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
       OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']
       OR p.provolatile <> 'v' OR p.proparallel <> 'u' OR p.proisstrict OR p.proleakproof
       OR p.procost <> 100 OR p.prorows <> 0 OR p.prosupport <> 0
       OR p.proargmodes IS NOT NULL OR p.provariadic <> 0
       OR p.proargnames IS DISTINCT FROM CASE expected.ord
          WHEN 1 THEN ARRAY['p_user_id']
          WHEN 2 THEN ARRAY[
            'p_user_id', 'p_full_name', 'p_date_of_birth', 'p_time_of_birth', 'p_place_of_birth',
            'p_latitude', 'p_longitude', 'p_timezone', 'p_gender', 'p_primary_concern']
          ELSE ARRAY[
            'p_user_id', 'p_full_name', 'p_date_of_birth', 'p_time_of_birth', 'p_place_of_birth',
            'p_latitude', 'p_longitude', 'p_gender', 'p_primary_concern']
          END
       OR p.pronargdefaults <> p.pronargs - 1
       OR (expected.ord > 1 AND pg_get_expr(p.proargdefaults, 0)
            IS DISTINCT FROM concat(
              quote_literal(''), '::text, NULL::date, NULL::time without time zone, ',
              quote_literal(''), '::text, NULL::double precision, NULL::double precision, ',
              CASE WHEN expected.ord = 2 THEN 'NULL::text, ' ELSE '' END,
              'NULL::text, ', quote_literal(''), '::text'
            ))
       OR md5(p.prosrc) IS DISTINCT FROM expected.body_md5
       OR has_function_privilege('anon', p.oid, 'EXECUTE')
       OR NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
       OR has_function_privilege('service_role', p.oid, 'EXECUTE') IS DISTINCT FROM (expected.ord = 1)
       OR EXISTS (
         SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS a
         WHERE a.grantor <> p.proowner
            OR (a.grantee <> p.proowner AND a.is_grantable)
            OR (a.grantee NOT IN (p.proowner, 'authenticated'::regrole)
                AND NOT (expected.ord = 1 AND a.grantee = 'service_role'::regrole))
       )
       OR (%L::boolean AND EXISTS (
         SELECT 1 FROM pg_depend AS d
         WHERE (d.refclassid = 'pg_proc'::regclass AND d.refobjid = p.oid)
            OR (d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype IN ('e', 'x', 'i'))
       ))
  ) THEN
    RAISE EXCEPTION 'Installed birth-profile RPC definitions, grants, ownership or dependencies changed';
  END IF;
END;
$restore_guard$;
$guard$, count(*), array_agg(signature ORDER BY ord), array_agg(forward_body_md5 ORDER BY ord),
         count(oid) = 0) ||
       string_agg(ddl, E'\n\n' ORDER BY ord DESC) ||
       E'\nNOTIFY pgrst, ''reload schema'';\nCOMMIT;\n' AS rollback_sql
FROM restore;

ROLLBACK;
