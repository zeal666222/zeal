-- Review only. Separately approve before running in zeal-dev.
BEGIN;
DROP FUNCTION public.search_consultants(jsonb) RESTRICT;
COMMIT;
