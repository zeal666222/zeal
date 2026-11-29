BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5s';

DO $preflight$
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Expected the reviewed postgres execution role';
  END IF;

  IF to_regprocedure('public.category_slug(text)') IS NOT NULL
     OR to_regprocedure('public.category_counts()') IS NOT NULL THEN
    RAISE EXCEPTION 'A target signature already exists';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND rolbypassrls
  ) OR EXISTS (
    SELECT 1
    FROM pg_class AS c
    JOIN pg_roles AS r ON r.oid = c.relowner
    WHERE c.oid IN ('public."Consultant"'::regclass,
                    'public."User"'::regclass,
                    'public."AIConsultant"'::regclass)
      AND (r.rolname <> current_user OR NOT c.relrowsecurity
           OR NOT has_table_privilege(current_user, c.oid, 'SELECT'))
  ) THEN
    RAISE EXCEPTION 'Reviewed ownership, SELECT access or RLS settings changed';
  END IF;
END;
$preflight$;

CREATE FUNCTION public.category_slug(p_category text)
RETURNS text
LANGUAGE sql IMMUTABLE SECURITY INVOKER
SET search_path = pg_catalog
AS $slug$
  SELECT CASE UPPER(COALESCE(p_category, ''))
    WHEN 'ASTROLOGER'      THEN 'astrology'
    WHEN 'TAROT'           THEN 'tarot'
    WHEN 'NUMEROLOGIST'    THEN 'numerology'
    WHEN 'PALMIST'         THEN 'palmistry'
    WHEN 'SPIRITUAL_GUIDE' THEN 'spiritual-coaching'
    WHEN 'HEALER'          THEN 'energy-healing'
    WHEN 'REIKI'           THEN 'energy-healing'
    WHEN 'PSYCHOLOGIST'    THEN 'therapy'
    WHEN 'LIFE_COACH'      THEN 'life-coaching'
    WHEN 'YOGA_INSTRUCTOR' THEN 'yoga'
    WHEN 'VASTU'           THEN 'feng-shui'
    WHEN 'MASSAGE'         THEN 'massage'
    WHEN 'PSYCHIC'         THEN 'psychic'
    WHEN 'CLAIRVOYANT'     THEN 'clairvoyance'
    ELSE LOWER(REPLACE(COALESCE(p_category, ''), '_', '-'))
  END;
$slug$;

CREATE FUNCTION public.category_counts()
RETURNS TABLE("categoryId" text, count bigint, "onlineCount" bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $counts$
  SELECT slug, COUNT(*), COUNT(*) FILTER (WHERE is_online)
  FROM (
    SELECT public.category_slug(c.category) AS slug,
           COALESCE(u.is_online, false) AS is_online
    FROM public."Consultant" AS c
    JOIN public."User" AS u ON u.id = c."userId"
    WHERE c.status = 'VERIFIED' AND c."isActive" = true
    UNION ALL
    SELECT public.category_slug(a.category), true
    FROM public."AIConsultant" AS a
    WHERE a."isActive" = true
  ) AS directory
  GROUP BY slug;
$counts$;

REVOKE ALL ON FUNCTION public.category_slug(text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.category_counts()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.category_counts() TO anon, authenticated;

DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc AS p
    CROSS JOIN LATERAL aclexplode(
      COALESCE(p.proacl, acldefault('f', p.proowner))
    ) AS a
    WHERE p.oid IN ('public.category_slug(text)'::regprocedure,
                    'public.category_counts()'::regprocedure)
      AND a.privilege_type = 'EXECUTE'
      AND a.grantee <> p.proowner
      AND NOT (
        p.oid = 'public.category_counts()'::regprocedure
        AND a.grantee IN ('anon'::regrole, 'authenticated'::regrole)
        AND NOT a.is_grantable
      )
  ) THEN
    RAISE EXCEPTION 'Unexpected function ACL, including possible default grants';
  END IF;

  IF NOT has_function_privilege('anon', 'public.category_counts()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.category_counts()', 'EXECUTE')
     OR EXISTS (
       SELECT 1
       FROM pg_roles AS r
       WHERE NOT r.rolsuper AND r.rolname <> current_user
         AND (
           has_function_privilege(r.oid, 'public.category_slug(text)', 'EXECUTE')
           OR (
             r.rolname NOT IN ('anon', 'authenticated')
             AND has_function_privilege(r.oid, 'public.category_counts()', 'EXECUTE')
           )
         )
     ) THEN
    RAISE EXCEPTION 'Unexpected effective function privileges';
  END IF;

  IF public.category_slug('ASTROLOGER') IS DISTINCT FROM 'astrology'
     OR public.category_slug('REIKI') IS DISTINCT FROM 'energy-healing'
     OR public.category_slug('NEW_CATEGORY') IS DISTINCT FROM 'new-category'
     OR EXISTS (
       SELECT 1 FROM public.category_counts()
       WHERE count < 0 OR "onlineCount" < 0 OR "onlineCount" > count
     ) THEN
    RAISE EXCEPTION 'Category mapping or count smoke check failed';
  END IF;
END;
$verify$;

COMMIT;
