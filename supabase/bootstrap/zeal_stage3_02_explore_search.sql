-- REVIEW ONLY. Manually verify zeal-dev (dvnjzwvclulwgmsdssty).
-- Do not proceed until the focused synthetic compatibility results are reviewed.
BEGIN;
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
      AND md5(p.prosrc) = '33808be2cb71012653daf280ec88f775'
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
CREATE TEMP TABLE explore_rpc_before ON COMMIT DROP AS
SELECT oid, proowner, proacl, prosecdef, provolatile, proconfig
FROM pg_proc WHERE oid = 'public.search_consultants(jsonb)'::regprocedure;

CREATE OR REPLACE FUNCTION public.search_consultants(p_filters jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $fn$
DECLARE
  v_category   text := NULLIF(p_filters->>'category', '');
  v_service    text := NULLIF(p_filters->>'service', '');
  v_online     boolean := COALESCE((p_filters->>'online')::boolean, false);
  v_q          text := NULLIF(TRIM(p_filters->>'q'), '');
  v_min_rating numeric := COALESCE((p_filters->>'minRating')::numeric, 0);
  v_max_rate   numeric := COALESCE((p_filters->>'maxRate')::numeric, 0);
  v_limit      int := LEAST(GREATEST(COALESCE((p_filters->>'limit')::int, 40), 1), 100);
  v_offset     int := GREATEST(COALESCE((p_filters->>'offset')::int, 0), 0);
  v_sort       text := COALESCE(p_filters->>'sort', 'relevance');
  v_result     jsonb;
BEGIN
  WITH filtered AS MATERIALIZED (
    SELECT c.id AS human_id, NULL::text AS ai_id, false AS "isAI", k.*
    FROM public."Consultant" c
    JOIN public."User" u ON u.id = c."userId"
    CROSS JOIN LATERAL (SELECT COALESCE(u.name, u.full_name, u.username) AS name,
      COALESCE(u.is_online, false) AS is_online, c."perMinuteRate"::numeric AS "perMinuteRate",
      c.rating::numeric AS rating, COALESCE(c."sparkScore", 0)::bigint AS "sparkScore") k
    WHERE c.status = 'VERIFIED' AND c."isActive" = true
      AND (NOT v_online OR k.is_online)
      AND (v_service IS NULL OR EXISTS (
        SELECT 1 FROM public."ConsultantService" cs
        JOIN public."Service" s ON s.id = cs.service_id
        WHERE cs.consultant_id = c.id AND s.slug = v_service
      ))
      AND (v_category IS NULL OR public.category_slug(c.category) = LOWER(v_category)
           OR UPPER(c.category) = UPPER(v_category))
      AND (v_min_rating <= 0 OR k.rating >= v_min_rating)
      AND (v_max_rate <= 0 OR k."perMinuteRate" <= v_max_rate)
      AND (v_q IS NULL
           OR k.name ILIKE '%' || v_q || '%'
           OR u.username ILIKE '%' || v_q || '%'
           OR COALESCE(c.bio, u.bio) ILIKE '%' || v_q || '%'
           OR c.category ILIKE '%' || v_q || '%'
           OR EXISTS (SELECT 1 FROM unnest(c.specialties) sp WHERE sp ILIKE '%' || v_q || '%'))
    UNION ALL
    SELECT NULL::uuid, a.id, true, k.*
    FROM public."AIConsultant" a
    CROSS JOIN LATERAL (SELECT a.name, true AS is_online,
      (CASE WHEN a."isPaid" THEN a."perMinuteRate" ELSE 0 END)::numeric AS "perMinuteRate",
      a.rating::numeric AS rating, COALESCE(a.sparks, 0)::bigint AS "sparkScore") k
    WHERE a."isActive" = true AND v_service IS NULL
      AND (v_category IS NULL OR public.category_slug(a.category) = LOWER(v_category)
           OR UPPER(a.category) = UPPER(v_category))
      AND (v_min_rating <= 0 OR k.rating >= v_min_rating)
      AND (v_max_rate <= 0 OR k."perMinuteRate" <= v_max_rate)
      AND (v_q IS NULL
           OR k.name ILIKE '%' || v_q || '%'
           OR a.username ILIKE '%' || v_q || '%'
           OR a.bio ILIKE '%' || v_q || '%'
           OR a.category ILIKE '%' || v_q || '%'
           OR EXISTS (SELECT 1 FROM unnest(a.specialties) sp WHERE sp ILIKE '%' || v_q || '%'))
  ),
  page AS MATERIALIZED (
    SELECT f.* FROM filtered f
    ORDER BY CASE WHEN v_sort IN ('price_asc','price-asc')  THEN f."perMinuteRate" END ASC NULLS LAST,
      CASE WHEN v_sort IN ('price_desc','price-desc') THEN f."perMinuteRate" END DESC NULLS LAST,
      CASE WHEN v_sort = 'rating' THEN f.rating END DESC NULLS LAST,
      f.is_online DESC,
      f."isAI" ASC,
      f."sparkScore" DESC NULLS LAST,
      f.rating DESC NULLS LAST,
      f.name ASC
    LIMIT v_limit OFFSET v_offset
  )
  SELECT jsonb_build_object(
    'consultants', COALESCE((
      SELECT jsonb_agg(to_jsonb(details) ORDER BY CASE WHEN v_sort IN ('price_asc','price-asc')  THEN f."perMinuteRate" END ASC NULLS LAST,
      CASE WHEN v_sort IN ('price_desc','price-desc') THEN f."perMinuteRate" END DESC NULLS LAST,
      CASE WHEN v_sort = 'rating' THEN f.rating END DESC NULLS LAST,
      f.is_online DESC,
      f."isAI" ASC,
      f."sparkScore" DESC NULLS LAST,
      f.rating DESC NULLS LAST,
      f.name ASC)
      FROM page f
      CROSS JOIN LATERAL (
    SELECT
      c.id::text                                        AS id,
      c."userId"::text                                  AS "userId",
      COALESCE(u.name, u.full_name, u.username)         AS name,
      u.username                                        AS username,
      COALESCE(u.avatar, u.avatar_url)                  AS avatar_url,
      COALESCE(u.is_online, false)                      AS is_online,
      NULL::timestamptz                                 AS "lastSeenAt",
      c.category                                        AS category,
      c."perMinuteRate"::numeric                        AS "perMinuteRate",
      c.rating::numeric                                 AS rating,
      COALESCE(c."sparkScore", 0)::bigint               AS "sparkScore",
      c."isVerified"                                    AS "isVerified",
      c."isActive"                                      AS "isActive",
      c.status                                          AS status,
      c.subdomain                                       AS subdomain,
      c."subdomainActive"                               AS "subdomainActive",
      c.specialties                                     AS specialties,
      c.languages                                       AS languages,
      COALESCE(c.bio, u.bio)                            AS bio,
      c."totalConsultations"                            AS "totalConsultations",
      COALESCE(
        ARRAY(SELECT s.slug FROM public."ConsultantService" cs
              JOIN public."Service" s ON s.id = cs.service_id
              WHERE cs.consultant_id = c.id),
        ARRAY[]::text[]
      )                                                 AS service_slugs,
      ARRAY[public.category_slug(c.category)]           AS category_ids,
      false                                             AS "isAI"
    FROM public."Consultant" c
    JOIN public."User" u ON u.id = c."userId"
    WHERE NOT f."isAI" AND c.id = f.human_id
        UNION ALL
    SELECT
      a.id                                              AS id,
      a.id                                              AS "userId",
      a.name                                            AS name,
      a.username                                        AS username,
      a.avatar                                          AS avatar_url,
      true                                              AS is_online,
      NULL::timestamptz                                 AS "lastSeenAt",
      a.category                                        AS category,
      (CASE WHEN a."isPaid" THEN a."perMinuteRate" ELSE 0 END)::numeric AS "perMinuteRate",
      a.rating::numeric                                 AS rating,
      COALESCE(a.sparks, 0)::bigint                     AS "sparkScore",
      true                                              AS "isVerified",
      a."isActive"                                      AS "isActive",
      'VERIFIED'::text                                  AS status,
      NULL::text                                        AS subdomain,
      false                                             AS "subdomainActive",
      a.specialties                                     AS specialties,
      a.languages                                       AS languages,
      a.bio                                             AS bio,
      a."totalConsultations"                            AS "totalConsultations",
      ARRAY[]::text[]                                   AS service_slugs,
      ARRAY[public.category_slug(a.category)]           AS category_ids,
      true                                              AS "isAI"
    FROM public."AIConsultant" a
    WHERE f."isAI" AND a.id = f.ai_id
        LIMIT 1
      ) AS details
    ), '[]'::jsonb),
    'total', (SELECT COUNT(*) FROM filtered),
    'limit', v_limit,
    'offset', v_offset,
    'source', 'union'
  ) INTO v_result;

  RETURN v_result;
END;
$fn$;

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
DO $acl$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_temp.explore_rpc_before b
    JOIN pg_proc p ON p.oid = b.oid
    WHERE p.oid = 'public.search_consultants(jsonb)'::regprocedure
      AND p.proowner = b.proowner AND p.proacl IS NOT DISTINCT FROM b.proacl
      AND p.prosecdef = b.prosecdef AND p.provolatile = b.provolatile
      AND p.proconfig IS NOT DISTINCT FROM b.proconfig
  ) THEN
    RAISE EXCEPTION 'Explore function identity or security metadata changed';
  END IF;
END;
$acl$;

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

COMMIT;
