-- 20270102000100_sync_user_sparks_to_consultant.sql
-- Priority 1: Establish User.sparks as the single source of truth for
-- Consultant.sparkScore so social triggers, RPCs, directories, and admin
-- dashboards always show the same value.

CREATE OR REPLACE FUNCTION public.sync_user_sparks_to_consultant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public."Consultant"
     SET "sparkScore" = COALESCE(NEW.sparks, 0)
   WHERE "userId" = NEW.id
     AND "sparkScore" IS DISTINCT FROM COALESCE(NEW.sparks, 0);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_user_sparks_to_consultant ON public."User";

CREATE TRIGGER trg_sync_user_sparks_to_consultant
  AFTER UPDATE OF sparks ON public."User"
  FOR EACH ROW
  WHEN (OLD.sparks IS DISTINCT FROM NEW.sparks)
  EXECUTE FUNCTION public.sync_user_sparks_to_consultant();

-- One-time idempotent backfill to align any existing drift.
UPDATE public."Consultant" AS c
   SET "sparkScore" = COALESCE(u.sparks, 0)
  FROM public."User" AS u
 WHERE c."userId" = u.id
   AND c."sparkScore" IS DISTINCT FROM COALESCE(u.sparks, 0);
