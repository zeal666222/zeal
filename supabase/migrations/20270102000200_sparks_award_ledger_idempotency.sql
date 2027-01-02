-- 20270102000200_sparks_award_ledger_idempotency.sql
-- Priority 2: Idempotent Spark award ledger to prevent duplicate awards for
-- the same event and validate recipient identity before updating User.sparks
-- (which automatically syncs Consultant.sparkScore via trg_sync_user_sparks_to_consultant).

CREATE TABLE IF NOT EXISTS public."SparkAwardEvent" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('CHEER', 'COMMENT_POST', 'COMMENT_AUTHOR', 'FOLLOW', 'PROFILE_VIEW', 'QUEST', 'SESSION')),
  source_id text NOT NULL,
  recipient_user_id uuid NOT NULL REFERENCES public."User"(id) ON DELETE CASCADE,
  amount integer NOT NULL CHECK (amount > 0 AND amount <= 10000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT spark_award_event_unique UNIQUE (source_type, source_id, recipient_user_id)
);

CREATE INDEX IF NOT EXISTS idx_spark_award_event_recipient
  ON public."SparkAwardEvent" (recipient_user_id, created_at DESC);

ALTER TABLE public."SparkAwardEvent" ENABLE ROW LEVEL SECURITY;

-- Service role only; no direct client writes.
REVOKE ALL ON TABLE public."SparkAwardEvent" FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public."SparkAwardEvent" TO service_role;

CREATE OR REPLACE FUNCTION public.award_sparks_idempotent(
  p_source_type text,
  p_source_id text,
  p_recipient_user_id uuid,
  p_amount integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_inserted integer := 0;
BEGIN
  IF p_recipient_user_id IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_source_id IS NULL OR length(trim(p_source_id)) = 0 THEN
    RETURN false;
  END IF;

  INSERT INTO public."SparkAwardEvent" (source_type, source_id, recipient_user_id, amount)
  VALUES (p_source_type, p_source_id, p_recipient_user_id, p_amount)
  ON CONFLICT (source_type, source_id, recipient_user_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN
    RETURN false; -- duplicate event ignored
  END IF;

  UPDATE public."User"
     SET sparks = COALESCE(sparks, 0) + p_amount
   WHERE id = p_recipient_user_id;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.award_sparks_idempotent(text, text, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.award_sparks_idempotent(text, text, uuid, integer) TO service_role;
