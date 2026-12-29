-- Forward-only migration: SA-08 / Phase 3I race condition fix.
-- Ensures public.process_per_minute_deduction locks CallSession (FOR UPDATE)
-- and rejects ENDED/cancelled sessions BEFORE any Wallet debit or credit.
-- Preserves existing idempotency key (permin:<sessionId>:<minuteKey>) and 20% fee.

CREATE OR REPLACE FUNCTION public.process_per_minute_deduction(
  p_user_id text,
  p_consultant_id text,
  p_amount double precision,
  p_session_id text,
  p_is_ai boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ref text;
  v_existing public."Transaction"%ROWTYPE;
  v_session_uuid uuid;
  v_session_status text;
  v_session_user uuid;
  v_uw public."Wallet"%ROWTYPE;
  v_cw public."Wallet"%ROWTYPE;
  v_consultant_uid uuid;
  v_fee double precision;
  v_earning double precision;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_amount', 'code', 'INVALID_AMOUNT');
  END IF;

  -- 1. Extract base session UUID from "<sessionId>:<minuteKey>" and lock CallSession first.
  BEGIN
    v_session_uuid := pg_catalog.split_part(p_session_id, ':', 1)::uuid;
  EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_session_id', 'code', 'INVALID_SESSION');
  END;

  SELECT status, "userId"
  INTO v_session_status, v_session_user
  FROM public."CallSession"
  WHERE id = v_session_uuid
  FOR UPDATE;

  IF NOT FOUND OR v_session_user <> p_user_id::uuid THEN
    RETURN jsonb_build_object('success', false, 'error', 'session_not_found', 'code', 'NOT_FOUND', 'terminate', true);
  END IF;

  IF v_session_status NOT IN ('INITIATED', 'CONNECTED') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session ended', 'code', 'SESSION_ENDED', 'terminate', true);
  END IF;

  -- 2. Idempotency check (after acquiring CallSession lock).
  v_ref := 'permin:' || p_session_id;
  SELECT * INTO v_existing
  FROM public."Transaction"
  WHERE "referenceId" = v_ref
  LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'idempotent', true, 'transactionId', v_existing.id);
  END IF;

  -- 3. Lock user Wallet row before balance check and debit.
  SELECT * INTO v_uw
  FROM public."Wallet"
  WHERE "userId" = p_user_id::uuid
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'user_wallet_not_found', 'code', 'NOT_FOUND');
  END IF;
  IF v_uw.balance < p_amount THEN
    RETURN jsonb_build_object(
      'success', false, 'error', 'Insufficient funds',
      'code', 'INSUFFICIENT_FUNDS', 'terminate', true, 'remaining', v_uw.balance
    );
  END IF;

  IF p_is_ai THEN
    SELECT id INTO v_consultant_uid
    FROM public."User"
    WHERE id = p_consultant_id::uuid AND role = 'AI'::public."AppRole";
  ELSE
    SELECT "userId" INTO v_consultant_uid
    FROM public."Consultant"
    WHERE id = p_consultant_id::uuid;
  END IF;

  v_fee := p_amount * 0.20;
  v_earning := p_amount - v_fee;

  UPDATE public."Wallet"
  SET balance = balance - p_amount, "updatedAt" = pg_catalog.now()
  WHERE id = v_uw.id;

  INSERT INTO public."Transaction" (id, "walletId", type, amount, balance, description, "referenceId")
  VALUES (pg_catalog.gen_random_uuid()::text, v_uw.id, 'PAYMENT', -p_amount, v_uw.balance - p_amount, 'Per-minute billing', v_ref);

  IF v_consultant_uid IS NOT NULL THEN
    SELECT * INTO v_cw
    FROM public."Wallet"
    WHERE "userId" = v_consultant_uid
    FOR UPDATE;
    IF FOUND THEN
      UPDATE public."Wallet"
      SET balance = balance + v_earning, "updatedAt" = pg_catalog.now()
      WHERE id = v_cw.id;

      INSERT INTO public."Transaction" (id, "walletId", type, amount, balance, description, "referenceId")
      VALUES (pg_catalog.gen_random_uuid()::text, v_cw.id, 'COMMISSION', v_earning, v_cw.balance + v_earning, 'Per-minute earning', v_ref || ':earn');
    END IF;
    IF NOT p_is_ai THEN
      UPDATE public."Consultant"
      SET earnings = earnings + v_earning, "updatedAt" = pg_catalog.now()
      WHERE id = p_consultant_id::uuid;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true, 'idempotent', false,
    'remaining', v_uw.balance - p_amount,
    'consultant_credited', v_consultant_uid IS NOT NULL,
    'earning', v_earning
  );
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM, 'code', SQLSTATE);
END;
$$;

REVOKE ALL ON FUNCTION public.process_per_minute_deduction(text, text, double precision, text, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.process_per_minute_deduction(text, text, double precision, text, boolean)
  TO service_role;
