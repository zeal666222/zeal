-- Forward-only migration: Fix SA-09 duplicate escrow refund in public.release_session_escrow.
-- 1. Locks CallSession row first (consistent lock ordering with Wallet).
-- 2. Checks existing refund ledger row BEFORE updating Wallet balance.
-- 3. Hardens search_path and restricts EXECUTE strictly to service_role.
-- Does NOT modify historical financial records.

CREATE OR REPLACE FUNCTION public.release_session_escrow(
  p_session_id uuid,
  p_held_amount double precision,
  p_consumed double precision
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user uuid;
  v_wallet public."Wallet"%ROWTYPE;
  v_refund double precision;
  v_ref_id text;
  v_existing public."Transaction"%ROWTYPE;
BEGIN
  IF p_held_amount IS NULL OR p_held_amount < 0 OR p_consumed IS NULL OR p_consumed < 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_amount');
  END IF;

  -- Lock CallSession first to serialize concurrent endSession calls.
  SELECT "userId" INTO v_user
  FROM public."CallSession"
  WHERE id = p_session_id
  FOR UPDATE;

  IF v_user IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_session');
  END IF;

  -- Lock Wallet row before checking idempotency and updating balances.
  SELECT * INTO v_wallet
  FROM public."Wallet"
  WHERE "userId" = v_user
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_wallet');
  END IF;

  v_ref_id := 'session-refund:' || p_session_id::text;

  -- Idempotency guard BEFORE any Wallet mutation (prevents double credit).
  SELECT * INTO v_existing
  FROM public."Transaction"
  WHERE "referenceId" = v_ref_id
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'idempotent', true,
      'refunded', 0,
      'newBalance', v_wallet.balance
    );
  END IF;

  v_refund := GREATEST(0, p_held_amount - p_consumed);

  UPDATE public."Wallet"
  SET escrow = GREATEST(0, escrow - p_held_amount),
      balance = balance + v_refund,
      "updatedAt" = pg_catalog.now()
  WHERE id = v_wallet.id;

  IF v_refund > 0 THEN
    INSERT INTO public."Transaction" (
      id, "walletId", type, amount, balance, description, "referenceId"
    ) VALUES (
      pg_catalog.gen_random_uuid(),
      v_wallet.id,
      'REFUND',
      v_refund,
      v_wallet.balance + v_refund,
      'Session refund — unused escrow',
      v_ref_id
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'idempotent', false,
    'refunded', v_refund,
    'newBalance', v_wallet.balance + v_refund
  );
END;
$$;

REVOKE ALL ON FUNCTION public.release_session_escrow(uuid, double precision, double precision)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.release_session_escrow(uuid, double precision, double precision)
  TO service_role;
