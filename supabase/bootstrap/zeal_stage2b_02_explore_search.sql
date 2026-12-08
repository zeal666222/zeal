-- REVIEW ONLY. Execute only after separate approval in verified zeal-dev.
-- Preserve the current search behavior and redact exact presence timestamps.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5s';

DO $preflight$
BEGIN
  IF current_user <> 'postgres' OR NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND rolbypassrls
  ) THEN
    RAISE EXCEPTION 'Expected the reviewed postgres execution role';
  END IF;

  IF to_regprocedure('public.search_consultants(jsonb)') IS NOT NULL THEN
    RAISE EXCEPTION 'Search RPC already exists';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_proc
    WHERE oid = to_regprocedure('public.category_slug(text)')
      AND pg_get_userbyid(proowner) = current_user
      AND prorettype = 'text'::regtype AND provolatile = 'i' AND NOT prosecdef
      AND proconfig @> ARRAY['search_path=pg_catalog']
  ) THEN
    RAISE EXCEPTION 'Installed mapping helper differs from the reviewed contract';
  END IF;

  IF public.category_slug('ASTROLOGER') IS DISTINCT FROM 'astrology'
     OR public.category_slug('REIKI') IS DISTINCT FROM 'energy-healing'
     OR public.category_slug('NEW_CATEGORY') IS DISTINCT FROM 'new-category' THEN
    RAISE EXCEPTION 'Installed category mapping differs from expected values';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class AS c
    WHERE c.oid IN ('public."Consultant"'::regclass, 'public."User"'::regclass,
                    'public."AIConsultant"'::regclass, 'public."ConsultantService"'::regclass,
                    'public."Service"'::regclass)
      AND (NOT c.relrowsecurity OR NOT has_table_privilege(current_user, c.oid, 'SELECT'))
  ) THEN
    RAISE EXCEPTION 'Unexpected table RLS or function-owner access';
  END IF;
END;
$preflight$;

CREATE FUNCTION public.search_consultants(p_filters jsonb DEFAULT '{}'::jsonb)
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
  WITH dir AS MATERIALIZED (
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
    WHERE c.status = 'VERIFIED' AND c."isActive" = true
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
    WHERE a."isActive" = true
  ),
  filtered AS MATERIALIZED (
    SELECT d.*
    FROM dir d
    WHERE (v_category IS NULL
           OR public.category_slug(d.category) = LOWER(v_category)
           OR UPPER(d.category) = UPPER(v_category)
           OR LOWER(v_category) = ANY(d.category_ids))
      AND (v_service IS NULL OR v_service = ANY(d.service_slugs))
      AND (NOT v_online OR d.is_online)
      AND (v_min_rating <= 0 OR d.rating >= v_min_rating)
      AND (v_max_rate <= 0 OR d."perMinuteRate" <= v_max_rate)
      AND (v_q IS NULL
           OR d.name ILIKE '%' || v_q || '%'
           OR d.username ILIKE '%' || v_q || '%'
           OR d.bio ILIKE '%' || v_q || '%'
           OR d.category ILIKE '%' || v_q || '%'
           OR EXISTS (SELECT 1 FROM unnest(d.specialties) sp WHERE sp ILIKE '%' || v_q || '%'))
  ),
  page AS (
    SELECT f.*
    FROM filtered f
    ORDER BY
      CASE WHEN v_sort IN ('price_asc','price-asc')  THEN f."perMinuteRate" END ASC NULLS LAST,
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
    'consultants', COALESCE((SELECT jsonb_agg(row_to_json(p)) FROM page p), '[]'::jsonb),
    'total', (SELECT COUNT(*) FROM filtered),
    'limit', v_limit,
    'offset', v_offset,
    'source', 'union'
  ) INTO v_result;

  RETURN v_result;
END;
$fn$;

REVOKE ALL ON FUNCTION public.search_consultants(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.search_consultants(jsonb)
  TO anon, authenticated, service_role;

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
