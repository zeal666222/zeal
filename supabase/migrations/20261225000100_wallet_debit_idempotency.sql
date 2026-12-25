-- Forward-only migration: Atomic idempotency + parameter-mismatch detection
-- and fixed search_path hardening for public.process_wallet_deduction_safe.
-- Does NOT modify historical financial records.

-- 1. Fail safely if duplicate non-null referenceIds already exist.
DO $$
DECLARE
  v_dup_count bigint;
BEGIN
  SELECT COUNT(*) INTO v_dup_count
  FROM (
    SELECT "referenceId"
    FROM public."Transaction"
    WHERE "referenceId" IS NOT NULL
    GROUP BY "referenceId"
    HAVING COUNT(*) > 1
  ) d;

  IF v_dup_count > 0 THEN
    RAISE EXCEPTION 'Cannot enforce unique referenceId: % duplicate non-null referenceId group(s) found in public."Transaction". Resolve manually before re-running.', v_dup_count;
  END IF;
END;
$$;

-- 2. Database-level uniqueness guarantee for non-null referenceIds.
CREATE UNIQUE INDEX IF NOT EXISTS transaction_reference_id_unique
  ON public."Transaction" ("referenceId")
  WHERE "referenceId" IS NOT NULL;

-- 3. Replace RPC with explicit replay, conflict detection, and fixed search_path.
CREATE OR REPLACE FUNCTION public.process_wallet_deduction_safe(
  p_user_id text,
  p_amount double precision,
  p_description text,
  p_reference_id text DEFAULT NULL,
  p_transaction_type text DEFAULT 'PAYMENT'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_wallet public."Wallet"%ROWTYPE;
  v_existing public."Transaction"%ROWTYPE;
  v_new_balance double precision;
  v_txn_id text;
  v_constraint text;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Amount must be positive', 'code', 'INVALID_AMOUNT');
  END IF;

  IF p_reference_id IS NULL OR pg_catalog.btrim(p_reference_id) = '' OR pg_catalog.char_length(p_reference_id) > 120 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Reference ID must be non-empty and at most 120 characters', 'code', 'INVALID_REFERENCE_ID');
  END IF;

  -- Row-level lock serializes concurrent debits for the same wallet.
  SELECT * INTO v_wallet
  FROM public."Wallet"
  WHERE "userId" = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found', 'code', 'NOT_FOUND');
  END IF;

  -- Idempotency check after acquiring the wallet lock.
  IF p_reference_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public."Transaction"
    WHERE "referenceId" = p_reference_id
    LIMIT 1;

    IF FOUND THEN
      IF v_existing."walletId" = v_wallet.id
         AND v_existing.amount = p_amount
         AND v_existing.type = p_transaction_type THEN
        RETURN jsonb_build_object(
          'success', true,
          'idempotent', true,
          'balance', v_wallet.balance,
          'transactionBalance', v_existing.balance,
          'transactionId', v_existing.id
        );
      END IF;

      RETURN jsonb_build_object(
        'success', false,
        'error', 'Reference ID already used with different parameters',
        'code', 'REFERENCE_CONFLICT'
      );
    END IF;
  END IF;

  IF v_wallet.balance < p_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient balance',
      'code', 'INSUFFICIENT_FUNDS',
      'currentBalance', v_wallet.balance
    );
  END IF;

  v_new_balance := v_wallet.balance - p_amount;
  v_txn_id := pg_catalog.gen_random_uuid()::text;

  BEGIN
    UPDATE public."Wallet"
    SET balance = v_new_balance, "updatedAt" = pg_catalog.now()
    WHERE id = v_wallet.id;

    INSERT INTO public."Transaction" (
      id, "walletId", type, amount, balance, description, "referenceId", "createdAt"
    ) VALUES (
      v_txn_id, v_wallet.id, p_transaction_type, p_amount, v_new_balance, p_description, p_reference_id, pg_catalog.now()
    );
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    IF v_constraint IS DISTINCT FROM 'transaction_reference_id_unique' THEN
      RAISE;
    END IF;

    -- Sub-block rolls back the UPDATE automatically; classify the winning row cleanly.
    SELECT * INTO v_existing
    FROM public."Transaction"
    WHERE "referenceId" = p_reference_id
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'Concurrent reference conflict; retry shortly',
        'code', 'REFERENCE_RETRY'
      );
    END IF;

    IF v_existing."walletId" = v_wallet.id
       AND v_existing.amount = p_amount
       AND v_existing.type = p_transaction_type THEN
      RETURN jsonb_build_object(
        'success', true,
        'idempotent', true,
        'balance', v_wallet.balance,
        'transactionBalance', v_existing.balance,
        'transactionId', v_existing.id
      );
    END IF;

    RETURN jsonb_build_object(
      'success', false,
      'error', 'Reference ID already used with different parameters',
      'code', 'REFERENCE_CONFLICT'
    );
  END;

  RETURN jsonb_build_object('success', true, 'idempotent', false, 'balance', v_new_balance, 'transactionId', v_txn_id);

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('success', false, 'error', SQLERRM, 'code', SQLSTATE);
END;
$$;

REVOKE ALL ON FUNCTION public.process_wallet_deduction_safe(text, double precision, text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.process_wallet_deduction_safe(text, double precision, text, text, text)
  TO service_role;
