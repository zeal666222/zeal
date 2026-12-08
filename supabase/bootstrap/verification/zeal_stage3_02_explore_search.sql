-- REVIEW ONLY. Manually verify zeal-dev (dvnjzwvclulwgmsdssty).
-- Do not proceed until the focused synthetic compatibility results are reviewed.
BEGIN READ ONLY;
SET LOCAL lock_timeout = '500ms';
SET LOCAL statement_timeout = '5s';
SET LOCAL idle_in_transaction_session_timeout = '15s';
DO $guard$
DECLARE
  target regprocedure := to_regprocedure('public.search_consultants(jsonb)');
BEGIN
  IF current_user <> 'postgres' OR target IS NULL OR NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
    WHERE p.oid = target AND p.proowner = 'postgres'::regrole
      AND p.prosecdef AND p.provolatile = 's' AND p.proconfig = ARRAY['search_path=pg_catalog']
      AND l.lanname = 'plpgsql' AND p.prorettype = 'jsonb'::regtype
      AND NOT p.proretset AND p.pronargs = 1
      AND p.proargnames = ARRAY['p_filters'] AND p.pronargdefaults = 1
      AND pg_get_expr(p.proargdefaults, 0) = (pg_catalog.quote_literal('{}') || '::jsonb')
      AND md5(p.prosrc) = '17d21e3e932098075990bb58c866c21a'
  ) THEN
    RAISE EXCEPTION 'Unexpected Explore function body, signature, owner or settings';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_proc p
    CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    WHERE p.oid = target AND a.grantee <> p.proowner
      AND (a.grantee NOT IN ('anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)
           OR a.is_grantable OR a.privilege_type <> 'EXECUTE')
  ) OR EXISTS (
    SELECT 1 FROM pg_roles r
    WHERE NOT r.rolsuper AND r.rolname <> 'postgres'
      AND has_function_privilege(r.oid, target, 'EXECUTE') IS DISTINCT FROM
            (r.rolname IN ('anon','authenticated','service_role'))
  ) THEN
    RAISE EXCEPTION 'Unexpected Explore EXECUTE permissions';
  END IF;
END;
$guard$;

DO $verify$
DECLARE
  result jsonb;
  allowed_keys text[] := ARRAY[
    'id','userId','name','username','avatar_url','is_online','lastSeenAt',
    'category','perMinuteRate','rating','sparkScore','isVerified','isActive',
    'status','subdomain','subdomainActive','specialties','languages','bio',
    'totalConsultations','service_slugs','category_ids','isAI'
  ];
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc AS p
    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS a
    WHERE p.oid = 'public.search_consultants(jsonb)'::regprocedure
      AND a.privilege_type = 'EXECUTE' AND a.grantee <> p.proowner
      AND (a.grantee NOT IN ('anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole)
           OR a.is_grantable)
  ) OR EXISTS (
    SELECT 1 FROM pg_roles AS r
    WHERE NOT r.rolsuper AND r.rolname <> current_user
      AND has_function_privilege(r.oid, 'public.search_consultants(jsonb)', 'EXECUTE')
          IS DISTINCT FROM (r.rolname IN ('anon', 'authenticated', 'service_role'))
  ) THEN
    RAISE EXCEPTION 'Unexpected direct or effective search RPC permissions';
  END IF;

  result := public.search_consultants('{"limit":0,"offset":-1}'::jsonb);
  IF result->>'source' IS DISTINCT FROM 'union'
     OR result->>'limit' IS DISTINCT FROM '1'
     OR result->>'offset' IS DISTINCT FROM '0'
     OR jsonb_typeof(result->'consultants') IS DISTINCT FROM 'array'
     OR jsonb_typeof(result->'total') IS DISTINCT FROM 'number'
     OR jsonb_array_length(result->'consultants') > 1
     OR (result->>'total')::bigint < jsonb_array_length(result->'consultants')
     OR EXISTS (
       SELECT 1
       FROM jsonb_array_elements(result->'consultants') AS row_data(value)
       CROSS JOIN LATERAL jsonb_object_keys(row_data.value) AS field(key)
       WHERE NOT (field.key = ANY(allowed_keys))
     )
     OR EXISTS (
       SELECT 1
       FROM jsonb_array_elements(result->'consultants') AS row_data(value)
       WHERE (row_data.value->'lastSeenAt') IS DISTINCT FROM 'null'::jsonb
     ) THEN
    RAISE EXCEPTION 'Unexpected search result contract, public projection or presence timestamp';
  END IF;
END;
$verify$;
SELECT p.oid::regprocedure AS signature, pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef AS security_definer, p.provolatile, p.proconfig, p.proacl,
       md5(p.prosrc) AS body_fingerprint
FROM pg_proc p WHERE p.oid = 'public.search_consultants(jsonb)'::regprocedure;

ROLLBACK;
