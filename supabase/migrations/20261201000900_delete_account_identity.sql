BEGIN;

CREATE OR REPLACE FUNCTION public.delete_own_account(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  cleanup jsonb;
  wallet record;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'An account ID is required';
  END IF;

  -- Serialize requests against this identity until the deletion commits.
  PERFORM 1 FROM auth.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account identity is unavailable';
  END IF;

  SELECT balance, escrow, "pendingIn", "pendingOut", blocked INTO wallet
  FROM public."Wallet" WHERE "userId" = p_user_id FOR UPDATE;
  IF FOUND AND (
    wallet.balance <> 0 OR wallet.escrow <> 0 OR wallet."pendingIn" <> 0
    OR wallet."pendingOut" <> 0 OR wallet.blocked <> 0
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'wallet_unsettled');
  END IF;

  cleanup := public.delete_user_cascade(p_user_id);
  IF cleanup->'success' IS DISTINCT FROM 'true'::jsonb
     OR EXISTS (SELECT 1 FROM public."User" WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'Account data cleanup was incomplete';
  END IF;

  DELETE FROM auth.users WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account identity cleanup was incomplete';
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.delete_own_account(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_own_account(uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
