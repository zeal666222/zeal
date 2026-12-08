BEGIN;

CREATE TABLE IF NOT EXISTS public."JobQueue" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  "maxAttempts" integer NOT NULL DEFAULT 3,
  "scheduledAt" timestamptz NOT NULL DEFAULT now(),
  "completedAt" timestamptz,
  error text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public."JobQueue"
  ADD COLUMN IF NOT EXISTS priority integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "startedAt" timestamptz;
ALTER TABLE public."JobQueue" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."JobQueue" FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."JobQueue" TO service_role;
DROP POLICY IF EXISTS "service_role_full_access" ON public."JobQueue";
CREATE POLICY "service_role_full_access" ON public."JobQueue"
  FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_jobqueue_claim_v2
  ON public."JobQueue" (type, priority DESC, "scheduledAt", id)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.claim_queue_jobs(p_type text, p_batch_size integer)
RETURNS SETOF public."JobQueue" LANGUAGE sql SET search_path = pg_catalog AS $$
  WITH selected AS (
    SELECT id FROM public."JobQueue"
    WHERE type = p_type AND status = 'pending' AND "scheduledAt" <= now()
      AND attempts < "maxAttempts"
    ORDER BY priority DESC, "scheduledAt", id
    LIMIT greatest(0, least(coalesce(p_batch_size, 0), 100))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public."JobQueue" AS job SET status = 'processing', "startedAt" = now(), "updatedAt" = now()
  FROM selected WHERE job.id = selected.id
  RETURNING job.*;
$$;

CREATE OR REPLACE FUNCTION public.complete_queue_job(p_job_id uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  UPDATE public."JobQueue" SET status = 'completed', "completedAt" = now(), error = NULL, "updatedAt" = now()
  WHERE id = p_job_id AND status = 'processing';
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_queue_job(p_job_id uuid, p_error_msg text)
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  UPDATE public."JobQueue" SET
    attempts = attempts + 1,
    status = CASE WHEN attempts + 1 >= "maxAttempts" THEN 'failed' ELSE 'pending' END,
    error = left(p_error_msg, 1000),
    "scheduledAt" = now() + make_interval(secs => least(3600, 30 * power(2, least(attempts, 7)))),
    "updatedAt" = now()
  WHERE id = p_job_id AND status = 'processing';
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_queue_jobs(p_older_than_days integer)
RETURNS bigint LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  deleted bigint;
BEGIN
  IF p_older_than_days IS NULL OR p_older_than_days < 1 THEN
    RAISE EXCEPTION 'Queue retention must be at least one day';
  END IF;
  DELETE FROM public."JobQueue"
  WHERE status = 'completed' AND "completedAt" < now() - make_interval(days => p_older_than_days);
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN deleted;
END;
$$;

DO $migration$
DECLARE
  signature regprocedure;
BEGIN
  FOR signature IN
    SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname IN (
      'dequeue_jobs', 'complete_job', 'fail_job', 'cleanup_completed_jobs',
      'claim_queue_jobs', 'complete_queue_job', 'fail_queue_job', 'cleanup_queue_jobs'
    ) AND p.prokind = 'f'
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', signature);
  END LOOP;
END;
$migration$;

NOTIFY pgrst, 'reload schema';
COMMIT;
