-- Forward-only migration: SA-08 transaction-scoped session heartbeat lock.
-- Replaces cross-HTTP session-level pg_try_advisory_lock/pg_advisory_unlock
-- (which cannot guarantee connection affinity through PostgREST) with a single
-- atomic row-level FOR UPDATE lock on CallSession inside one transaction.

CREATE OR REPLACE FUNCTION public.claim_session_heartbeat_slot(
  p_session_id uuid,
  p_user_id uuid,
  p_now timestamptz DEFAULT pg_catalog.now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_session public."CallSession"%ROWTYPE;
BEGIN
  -- Serialize concurrent heartbeats for the same session using a row-level lock
  -- acquired and released within this single transaction.
  SELECT * INTO v_session
  FROM public."CallSession"
  WHERE id = p_session_id
    AND "userId" = p_user_id
  FOR UPDATE NOWAIT;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('acquired', false, 'error', 'session_not_found');
  END IF;

  IF v_session.status = 'ENDED' THEN
    RETURN jsonb_build_object('acquired', false, 'ended', true, 'error', 'session_ended');
  END IF;

  UPDATE public."CallSession"
  SET "lastHeartbeatAt" = p_now
  WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'acquired', true,
    'sessionId', v_session.id,
    'status', v_session.status,
    'durationSeconds', v_session."durationSeconds",
    'lockedRate', v_session."lockedRate",
    'isAI', v_session."isAI"
  );
EXCEPTION
  WHEN lock_not_available THEN
    RETURN jsonb_build_object('acquired', false, 'contended', true);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_session_heartbeat_slot(uuid, uuid, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_session_heartbeat_slot(uuid, uuid, timestamptz)
  TO service_role;
