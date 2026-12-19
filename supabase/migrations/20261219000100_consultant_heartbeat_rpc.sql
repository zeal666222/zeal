-- Combines the verified/active consultant check and User.lastSeenAt heartbeat update
-- into a single round-trip. Restricted strictly to service_role.
CREATE OR REPLACE FUNCTION public.consultant_heartbeat(
  p_user_id uuid,
  p_at timestamptz DEFAULT now()
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_consultant_id uuid;
  v_updated_id uuid;
BEGIN
  SELECT id INTO v_consultant_id
  FROM public."Consultant"
  WHERE "userId" = p_user_id
    AND status = 'VERIFIED'
    AND "isActive" = true
  LIMIT 1;

  IF v_consultant_id IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'is_online', false);
  END IF;

  UPDATE public."User"
  SET "lastSeenAt" = p_at
  WHERE id = p_user_id
    AND is_online = true
  RETURNING id INTO v_updated_id;

  RETURN jsonb_build_object('ok', true, 'at', p_at, 'is_online', v_updated_id IS NOT NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.consultant_heartbeat(uuid, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.consultant_heartbeat(uuid, timestamptz)
  TO service_role;
