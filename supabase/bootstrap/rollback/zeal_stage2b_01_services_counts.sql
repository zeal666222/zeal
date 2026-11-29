BEGIN;
DROP FUNCTION public.category_counts() RESTRICT;
DROP FUNCTION public.category_slug(text) RESTRICT;
COMMIT;
