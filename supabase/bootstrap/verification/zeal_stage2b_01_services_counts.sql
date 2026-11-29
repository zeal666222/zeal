BEGIN READ ONLY;
SET LOCAL ROLE anon;
SELECT * FROM public.category_counts() ORDER BY "categoryId";
ROLLBACK;

BEGIN READ ONLY;
SET LOCAL ROLE authenticated;
SELECT * FROM public.category_counts() ORDER BY "categoryId";
ROLLBACK;

SELECT p.oid::regprocedure AS signature,
       pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef AS security_definer,
       p.proconfig AS settings,
       p.proacl AS acl
FROM pg_proc AS p
WHERE p.oid IN ('public.category_slug(text)'::regprocedure,
                'public.category_counts()'::regprocedure);
