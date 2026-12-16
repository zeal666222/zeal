-- Review and dry-run proposal for the primary Supabase database.
-- Coordinate the matching web commit before allowing financial traffic.
BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '5s';

DO $preflight$
DECLARE
  expected record;
  rel regclass;
  col smallint;
  role_name text;
BEGIN
  FOR expected IN SELECT * FROM (VALUES
    ('Wallet','id','uuid'), ('Wallet','userId','uuid'), ('Wallet','version','integer'),
    ('Transaction','id','uuid'), ('Transaction','walletId','uuid'), ('Transaction','referenceId','text'),
    ('Booking','id','uuid'), ('Booking','userId','uuid'), ('Booking','consultantId','uuid'),
    ('Notification','actorId','text'), ('Booking','cancelledBy','uuid'),
    ('RazorpayPayment','userId','uuid'), ('RazorpayPayment','referenceId','text'),
    ('RazorpayPayment','orderId','text'), ('RazorpayPayment','paymentId','text'),
    ('RazorpayPayment','signature','text'),
    ('RazorpayWebhookEvent','id','text'), ('RazorpayWebhookEvent','event','text'),
    ('RazorpayWebhookEvent','payload','jsonb'), ('RazorpayWebhookEvent','processed','boolean')
  ) AS e(relation, field, typename) LOOP
    rel := to_regclass(format('public.%I', expected.relation));
    IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = rel AND attname = expected.field
        AND NOT attisdropped AND atttypid = expected.typename::regtype) THEN
      RAISE EXCEPTION 'Unexpected type for %.% (expected %)', expected.relation, expected.field, expected.typename;
    END IF;
  END LOOP;

  FOR expected IN SELECT * FROM (VALUES
    ('Wallet','userId'), ('Transaction','referenceId'), ('RazorpayPayment','orderId'),
    ('RazorpayPayment','paymentId'), ('RazorpayWebhookEvent','id')
  ) AS e(relation, field) LOOP
    rel := to_regclass(format('public.%I', expected.relation));
    SELECT attnum INTO col FROM pg_attribute WHERE attrelid = rel AND attname = expected.field;
    IF NOT EXISTS (SELECT 1 FROM pg_index WHERE indrelid = rel AND indisunique AND indisvalid
        AND indimmediate AND indpred IS NULL AND indnkeyatts = 1 AND indkey[0] = col) THEN
      RAISE EXCEPTION 'Missing immediate unique index for %.%', expected.relation, expected.field;
    END IF;
  END LOOP;

  IF to_regprocedure('public.reserve_wallet_checkout(uuid,text,uuid)') IS NULL
     OR to_regprocedure('public.store_wallet_checkout(uuid,text,uuid,text,integer)') IS NULL THEN
    RAISE EXCEPTION 'Existing wallet checkout RPCs are required and must be preserved';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_attribute
    WHERE attrelid = 'public."Booking"'::regclass AND attname = 'checkoutReservedAt'
      AND NOT attisdropped AND atttypid <> 'timestamptz'::regtype) THEN
    RAISE EXCEPTION 'Unexpected type for Booking.checkoutReservedAt';
  END IF;
  IF to_regclass('public."HumanChatBillingPolicy"') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public."HumanChatBillingPolicy" WHERE enabled) THEN
      RAISE EXCEPTION 'Disable paid Human Chat through the approved operational procedure before release';
    END IF;
  END IF;

  -- Legacy financial bypasses are outside this patch. Resolve each unexpected
  -- grant with its callers before approving this cutover.
  FOR expected IN
    SELECT p.oid, p.oid::regprocedure AS signature FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname IN (
      'credit_wallet_versioned','process_wallet_topup','recharge_wallet','ledger_credit','ledger_debit',
      'ledger_transfer','debit_wallet_versioned','process_wallet_deduction','process_wallet_deduction_safe',
      'release_session_escrow','process_per_minute_deduction','billing_settle_session',
      'cancel_booking','confirm_booking_payment','reserve_wallet_checkout','store_wallet_checkout'
    )
  LOOP
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
      IF has_function_privilege(role_name, expected.oid, 'EXECUTE') THEN
        RAISE EXCEPTION 'Unreviewed client grant on % for %', expected.signature, role_name;
      END IF;
    END LOOP;
  END LOOP;
END;
$preflight$;

ALTER TABLE public."Booking" ADD COLUMN IF NOT EXISTS "checkoutReservedAt" timestamptz;

-- Wallet and ledger reads retain their existing grants and policies.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public."Wallet", public."Transaction",
  public."RazorpayPayment" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public."RazorpayWebhookEvent" FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public."RazorpayWebhookEvent" TO service_role;

-- Internal ledger operation. The reference lock protects cross-wallet retries;
-- the unique index is still the final arbiter against other ledger writers.
CREATE FUNCTION public.finance_repair_wallet_entry(
  p_user uuid, p_amount double precision, p_description text, p_reference text, p_operation text
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  wallet public."Wallet"%ROWTYPE;
  entry public."Transaction"%ROWTYPE;
  entry_type text;
  balance_after numeric;
  escrow_after numeric;
BEGIN
  IF p_user IS NULL OR p_reference IS NULL OR btrim(p_reference) <> p_reference
     OR length(p_reference) NOT BETWEEN 1 AND 200 OR p_amount IS NULL
     OR NOT (p_amount > 0 AND p_amount < 'Infinity'::double precision) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_amount_or_reference', 'code', 'INVALID_INPUT');
  END IF;
  IF p_amount::numeric <> round(p_amount::numeric, 2) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_amount_precision', 'code', 'INVALID_INPUT');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."User" u JOIN auth.users a ON a.id = u.id WHERE u.id = p_user) THEN
    RETURN jsonb_build_object('success', false, 'error', 'wallet_owner_not_found', 'code', 'NOT_FOUND');
  END IF;
  entry_type := CASE WHEN p_operation = 'hold' THEN 'PAYMENT' ELSE 'TOPUP' END;
  PERFORM pg_advisory_xact_lock(hashtextextended('finance-reference:' || p_reference, 0));
  SELECT * INTO entry FROM public."Transaction" WHERE "referenceId" = p_reference;
  IF FOUND THEN
    IF entry.type::text IS DISTINCT FROM entry_type OR entry.amount::numeric IS DISTINCT FROM p_amount::numeric
       OR NOT EXISTS (SELECT 1 FROM public."Wallet" WHERE id = entry."walletId" AND "userId" = p_user) THEN
      RETURN jsonb_build_object('success', false, 'error', 'reference_conflict', 'code', 'REFERENCE_CONFLICT');
    END IF;
    RETURN jsonb_build_object('success', true, 'idempotent', true, 'balance', entry.balance, 'transactionId', entry.id);
  END IF;

  IF p_operation = 'credit' THEN
    INSERT INTO public."Wallet" (id, "userId", balance, escrow, "pendingIn", "pendingOut", blocked, version)
    VALUES (gen_random_uuid(), p_user, 0, 0, 0, 0, 0, 0)
    ON CONFLICT ("userId") DO NOTHING;
  END IF;
  SELECT * INTO wallet FROM public."Wallet" WHERE "userId" = p_user FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'wallet_not_found', 'code', 'NOT_FOUND');
  END IF;
  IF wallet.balance IS NULL OR wallet.escrow IS NULL OR wallet.version IS NULL
     OR NOT (wallet.balance >= 0 AND wallet.balance < 'Infinity'::double precision)
     OR NOT (wallet.escrow >= 0 AND wallet.escrow < 'Infinity'::double precision) THEN
    RAISE EXCEPTION 'Wallet requires reconciliation';
  END IF;
  balance_after := wallet.balance::numeric;
  escrow_after := wallet.escrow::numeric;
  IF p_operation = 'hold' THEN
    IF wallet.balance::numeric < p_amount::numeric THEN
      RETURN jsonb_build_object('success', false, 'error', 'insufficient_balance', 'code', 'INSUFFICIENT_FUNDS',
        'balance', wallet.balance);
    END IF;
    balance_after := balance_after - p_amount::numeric;
    escrow_after := escrow_after + p_amount::numeric;
  ELSE
    balance_after := balance_after + p_amount::numeric;
  END IF;

  UPDATE public."Wallet" SET balance = balance_after, escrow = escrow_after, version = wallet.version + 1,
    "updatedAt" = now() WHERE id = wallet.id;
  -- The ID is UUID and the reference is text in production.
  IF entry_type = 'PAYMENT' THEN
    INSERT INTO public."Transaction" (id, "walletId", type, amount, balance, description, "referenceId")
    VALUES (gen_random_uuid(), wallet.id, 'PAYMENT', p_amount, balance_after, coalesce(p_description, ''), p_reference)
    RETURNING * INTO entry;
  ELSE
    INSERT INTO public."Transaction" (id, "walletId", type, amount, balance, description, "referenceId")
    VALUES (gen_random_uuid(), wallet.id, 'TOPUP', p_amount, balance_after, coalesce(p_description, ''), p_reference)
    RETURNING * INTO entry;
  END IF;
  RETURN jsonb_build_object('success', true, 'idempotent', false, 'balance', balance_after,
    'escrow', escrow_after, 'transactionId', entry.id);
END;
$$;
REVOKE ALL ON FUNCTION public.finance_repair_wallet_entry(uuid,double precision,text,text,text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.credit_funds_safe(
  p_user_id text, p_amount double precision, p_description text, p_reference_id text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid;
BEGIN
  BEGIN
    actor := p_user_id::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_wallet_owner', 'code', 'INVALID_INPUT');
  END;
  -- Provider and earning references may only be minted by capture/booking.
  IF p_reference_id ~* '^(pay_|booking-earn:|(ai-)?session-start:)' THEN
    RETURN jsonb_build_object('success', false, 'error', 'reserved_reference', 'code', 'INVALID_INPUT');
  END IF;
  RETURN public.finance_repair_wallet_entry(actor, p_amount, p_description, p_reference_id, 'credit');
END;
$$;

CREATE FUNCTION public.hold_in_escrow_safe(
  p_user_id text, p_amount double precision, p_reference_id text, p_description text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor uuid;
BEGIN
  BEGIN
    actor := p_user_id::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_wallet_owner', 'code', 'INVALID_INPUT');
  END;
  -- Older shared web builds used this prefix for both Human and AI starts.
  -- Reject it at the database boundary during the coordinated cutover.
  IF p_reference_id ~* '^(ai-)?session-start:' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Legacy paid session escrow is unavailable.',
      'code', 'LEGACY_PAID_START_DISABLED');
  END IF;
  IF p_reference_id ~* '^(pay_|booking-earn:)' OR p_reference_id LIKE '%:rollback' THEN
    RETURN jsonb_build_object('success', false, 'error', 'reserved_reference', 'code', 'INVALID_INPUT');
  END IF;
  RETURN public.finance_repair_wallet_entry(actor, p_amount, p_description, p_reference_id, 'hold');
END;
$$;

-- The service caller supplies provider-verified facts. Lock the local order
-- so the browser verification route and signed webhooks share one operation.
CREATE FUNCTION public.apply_verified_wallet_capture(
  p_user_id uuid, p_order_id text, p_payment_id text, p_amount integer, p_signature text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  payment public."RazorpayPayment"%ROWTYPE;
  credit jsonb;
BEGIN
  IF p_user_id IS NULL OR p_amount IS NULL OR p_amount <= 0
     OR p_order_id IS NULL OR p_order_id !~ '^order_[A-Za-z0-9]{1,64}$'
     OR p_payment_id IS NULL OR p_payment_id !~ '^pay_[A-Za-z0-9]{1,64}$' THEN
    RETURN jsonb_build_object('error', 'order_mismatch');
  END IF;
  SELECT * INTO payment FROM public."RazorpayPayment" WHERE "orderId" = p_order_id FOR UPDATE;
  IF NOT FOUND OR payment."userId" IS DISTINCT FROM p_user_id
     OR payment.purpose IS DISTINCT FROM 'wallet_topup' OR payment.currency IS DISTINCT FROM 'INR'
     OR payment.amount IS DISTINCT FROM p_amount
     OR payment.status NOT IN ('created', 'authorized', 'failed', 'captured')
     OR (payment."paymentId" IS NOT NULL AND payment."paymentId" <> p_payment_id)
     OR (payment.status = 'captured' AND payment."paymentId" IS NULL) THEN
    RETURN jsonb_build_object('error', 'order_mismatch');
  END IF;
  -- Claim the provider payment before touching the wallet. The unique index
  -- rejects the same payment on another order, even under concurrent writes.
  UPDATE public."RazorpayPayment" SET "paymentId" = p_payment_id, status = 'captured',
    signature = coalesce(signature, p_signature), "updatedAt" = now()
  WHERE id = payment.id;
  credit := public.finance_repair_wallet_entry(p_user_id, (p_amount::numeric / 100)::double precision,
    'Razorpay wallet top-up', p_payment_id, 'credit');
  IF credit->>'success' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Wallet capture requires reconciliation';
  END IF;
  RETURN credit;
END;
$$;

CREATE FUNCTION public.guard_booking_lifecycle()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP <> 'UPDATE' THEN
      RAISE EXCEPTION 'Booking lifecycle requires a server decision' USING ERRCODE = '42501';
    END IF;
    IF ROW(NEW.id, NEW."userId", NEW."consultantId", NEW.status, NEW.amount, NEW."platformFee",
           NEW."consultantEarning", NEW."platformFeeRate", NEW."razorpayOrderId",
           NEW."razorpayPaymentId", NEW."paymentStatus", NEW."cancelledBy",
           NEW."scheduledAt", NEW."startTime", NEW."endTime", NEW."durationMinutes", NEW."serviceType", NEW."checkoutReservedAt", NEW."paymentId", NEW."cancellationReason")
       IS DISTINCT FROM
       ROW(OLD.id, OLD."userId", OLD."consultantId", OLD.status, OLD.amount, OLD."platformFee",
           OLD."consultantEarning", OLD."platformFeeRate", OLD."razorpayOrderId",
           OLD."razorpayPaymentId", OLD."paymentStatus", OLD."cancelledBy",
           OLD."scheduledAt", OLD."startTime", OLD."endTime", OLD."durationMinutes", OLD."serviceType", OLD."checkoutReservedAt", OLD."paymentId", OLD."cancellationReason") THEN
      RAISE EXCEPTION 'Booking lifecycle requires a server decision' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_booking_lifecycle BEFORE INSERT OR UPDATE OR DELETE ON public."Booking"
FOR EACH ROW EXECUTE FUNCTION public.guard_booking_lifecycle();

CREATE FUNCTION public.booking_decision(
  p_booking_id uuid, p_actor_id uuid, p_action text, p_payment_id text DEFAULT NULL,
  p_verified_order_id text DEFAULT NULL, p_verified_amount integer DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  booking public."Booking"%ROWTYPE;
  guide_user uuid;
  staff boolean;
  purchaser boolean;
  assigned boolean;
  fee numeric;
  earning numeric;
  credit jsonb;
  price_paise integer;
BEGIN
  SELECT * INTO booking FROM public."Booking" WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;

  SELECT "userId" INTO guide_user FROM public."Consultant" WHERE id = booking."consultantId";
  SELECT EXISTS (
    SELECT 1 FROM public."User" p JOIN auth.users a ON a.id = p.id
    WHERE p.id = p_actor_id AND upper(p.role::text) IN ('ADMIN', 'SUPER_ADMIN')
      AND a.raw_app_meta_data->>'role' = upper(p.role::text)
  ) INTO staff;
  purchaser := booking."userId" IS NOT DISTINCT FROM p_actor_id;
  assigned := guide_user IS NOT DISTINCT FROM p_actor_id;
  IF p_actor_id IS NULL OR NOT (staff OR purchaser OR assigned)
     OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_actor_id) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;

  IF p_action = 'CANCEL' THEN
    IF booking.status = 'CANCELLED' THEN
      RETURN jsonb_build_object('success', true, 'alreadyDecided', true, 'booking', to_jsonb(booking));
    END IF;
    -- No unattended wallet credit or provider refund for uncertain payment states.
    IF booking.status IS DISTINCT FROM 'PENDING'
       OR booking."razorpayOrderId" IS NOT NULL OR booking."razorpayPaymentId" IS NOT NULL
       OR booking."checkoutReservedAt" IS NOT NULL OR booking."paymentId" IS NOT NULL
       OR lower(coalesce(booking."paymentStatus", '')) NOT IN ('', 'pending', 'failed') THEN
      RETURN jsonb_build_object('error', 'cancellation_requires_review');
    END IF;
    UPDATE public."Booking" SET status = 'CANCELLED', "cancelledBy" = p_actor_id, "updatedAt" = now()
    WHERE id = p_booking_id RETURNING * INTO booking;
    IF assigned THEN
      INSERT INTO public."Notification" ("userId", type, message, "redirectUrl", "actorId")
      VALUES (booking."userId", 'booking', 'Your booking request was declined.', '/bookings', p_actor_id::text);
    END IF;
    RETURN jsonb_build_object('success', true, 'booking', to_jsonb(booking));
  END IF;

  IF p_action IS DISTINCT FROM 'CONFIRM' THEN RETURN jsonb_build_object('error', 'invalid_action'); END IF;
  IF booking.status IN ('CONFIRMED', 'IN_PROGRESS', 'COMPLETED') THEN
    IF p_payment_id IS NOT NULL AND (p_payment_id IS DISTINCT FROM booking."razorpayPaymentId"
       OR p_verified_order_id IS DISTINCT FROM booking."razorpayOrderId"
       OR p_verified_amount IS DISTINCT FROM round(booking.amount::numeric * 100)) THEN
      RETURN jsonb_build_object('error', 'payment_required');
    END IF;
    RETURN jsonb_build_object('success', true, 'alreadyDecided', true, 'booking', to_jsonb(booking));
  END IF;
  IF booking.status IS NULL OR booking.status NOT IN ('PENDING', 'PENDING_PAYMENT') THEN
    RETURN jsonb_build_object('error', 'invalid_transition');
  END IF;

  IF booking.amount IS NULL OR NOT (booking.amount BETWEEN 0 AND 10000000) THEN
    RETURN jsonb_build_object('error', 'invalid_amount');
  END IF;
  IF booking.amount = 0 AND p_payment_id IS NULL AND p_verified_order_id IS NULL AND p_verified_amount IS NULL
     AND booking."razorpayOrderId" IS NULL
     AND booking."razorpayPaymentId" IS NULL AND booking."paymentId" IS NULL
     AND booking."checkoutReservedAt" IS NULL AND booking.status = 'PENDING'
     AND lower(coalesce(booking."paymentStatus", '')) IN ('', 'pending', 'failed') THEN
    IF NOT (assigned OR staff) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
    fee := 0;
    earning := 0;
  ELSE
    IF NOT (purchaser OR staff) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
    IF p_payment_id IS NULL OR p_payment_id !~ '^pay_[A-Za-z0-9]{1,64}$'
       OR p_verified_order_id IS NULL OR p_verified_amount IS NULL OR p_verified_amount <= 0
       OR p_verified_order_id IS DISTINCT FROM booking."razorpayOrderId" OR booking.amount <= 0
       OR guide_user IS NULL THEN
      RETURN jsonb_build_object('error', 'payment_required');
    END IF;
    price_paise := round(booking.amount::numeric * 100)::integer;
    IF price_paise <> p_verified_amount OR booking.amount::numeric * 100 <> price_paise THEN
      RETURN jsonb_build_object('error', 'payment_required');
    END IF;

    PERFORM 1 FROM public."RazorpayPayment" r
    WHERE r."orderId" = p_verified_order_id AND r."userId" = booking."userId"
      AND r."referenceId" = booking.id::text AND r.purpose = 'booking_payment'
      AND r.amount = price_paise AND r.currency = 'INR' AND r.status IN ('created', 'authorized', 'failed', 'captured')
      AND (r."paymentId" IS NULL OR r."paymentId" = p_payment_id)
    FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('error', 'payment_required'); END IF;

    IF NOT (coalesce(booking."platformFeeRate", 0.10) BETWEEN 0 AND 1) THEN
      RETURN jsonb_build_object('error', 'invalid_amount');
    END IF;
    fee := round(booking.amount::numeric * coalesce(booking."platformFeeRate", 0.10), 2);
    earning := round(booking.amount::numeric - fee, 2);
    UPDATE public."RazorpayPayment" SET "paymentId" = p_payment_id, status = 'captured', "updatedAt" = now()
    WHERE "orderId" = p_verified_order_id;

    IF earning > 0 THEN
      credit := public.finance_repair_wallet_entry(
        guide_user, earning::double precision, 'Booking earning: ' || booking.id::text,
        'booking-earn:' || booking.id::text, 'credit'
      );
      IF credit->>'success' IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Booking credit failed';
      END IF;
    END IF;


  END IF;

  UPDATE public."Booking"
  SET status = 'CONFIRMED', "platformFee" = fee, "consultantEarning" = earning,
      "paymentStatus" = CASE WHEN p_payment_id IS NULL THEN "paymentStatus" ELSE 'captured' END,
      "razorpayPaymentId" = coalesce(p_payment_id, "razorpayPaymentId"), "updatedAt" = now()
  WHERE id = p_booking_id RETURNING * INTO booking;

  INSERT INTO public."Notification" ("userId", type, message, "redirectUrl", "actorId")
  VALUES (booking."userId", 'booking', 'Your booking is confirmed.', '/bookings', p_actor_id::text);

  RETURN jsonb_build_object('success', true, 'booking', to_jsonb(booking));
END;
$$;
CREATE FUNCTION public.reserve_booking_checkout(
  p_user_id uuid, p_consultant_id uuid, p_start timestamptz, p_duration integer,
  p_service text, p_amount integer, p_fee_rate numeric
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  booked public."Booking"%ROWTYPE;
  saved public."RazorpayPayment"%ROWTYPE;
  slot_end timestamptz;
BEGIN
  IF p_user_id IS NULL OR p_consultant_id IS NULL OR p_start IS NULL OR NOT isfinite(p_start) OR p_start <= now()
     OR p_duration IS NULL OR p_duration NOT BETWEEN 15 AND 240
     OR p_service IS NULL OR p_service NOT IN ('chat','audio','video','physical')
     OR p_amount IS NULL OR p_amount NOT BETWEEN 1 AND 1000000000
     OR p_fee_rate IS NULL OR p_fee_rate NOT BETWEEN 0 AND 1 THEN
    RETURN jsonb_build_object('error', 'invalid_slot');
  END IF;
  -- Lock across buyers and across overlapping intervals for this consultant.
  PERFORM pg_advisory_xact_lock(hashtextextended('booking-checkout:' || p_consultant_id::text, 0));
  IF NOT EXISTS (SELECT 1 FROM auth.users a JOIN public."User" u ON u.id = a.id WHERE a.id = p_user_id) THEN
    RETURN jsonb_build_object('error', 'invalid_slot');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."Consultant" c
    JOIN public."User" u ON u.id = c."userId" JOIN auth.users a ON a.id = u.id
    WHERE c.id = p_consultant_id AND c."userId" <> p_user_id AND u.role = 'CLIENT_ADMIN'
      AND c.status = 'VERIFIED' AND c."isActive" IS TRUE) THEN
    RETURN jsonb_build_object('error', 'consultant_unavailable');
  END IF;
  slot_end := p_start + make_interval(mins => p_duration);

  SELECT * INTO booked FROM public."Booking" b
  WHERE b."userId" = p_user_id AND b."consultantId" = p_consultant_id
    AND b."scheduledAt"::timestamptz = p_start AND b."durationMinutes" = p_duration
    AND b."serviceType" = p_service AND b.status = 'PENDING_PAYMENT'
  ORDER BY b."createdAt", b.id LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    SELECT * INTO saved FROM public."RazorpayPayment"
    WHERE "orderId" = booked."razorpayOrderId" AND "userId" = p_user_id
      AND "referenceId" = booked.id::text AND purpose = 'booking_payment'
      AND currency = 'INR' AND status IN ('created','authorized')
      AND "paymentId" IS NULL AND amount = round(booked.amount::numeric * 100);
    IF FOUND THEN
      RETURN jsonb_build_object('state', 'ready', 'bookingId', booked.id, 'orderId', saved."orderId",
        'amount', saved.amount, 'currency', saved.currency);
    END IF;
    RETURN jsonb_build_object('error', 'checkout_pending');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public."Booking" b
    WHERE b."consultantId" = p_consultant_id
      AND (b.status IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS')
        OR (b.status = 'PENDING_PAYMENT' AND (b."checkoutReservedAt" IS NOT NULL OR b."razorpayOrderId" IS NOT NULL)))
      AND coalesce(b."scheduledAt"::timestamptz, b."startTime"::timestamptz) < slot_end
      AND coalesce(b."scheduledAt"::timestamptz + make_interval(mins => b."durationMinutes"::integer),
        b."endTime"::timestamptz) > p_start
  ) THEN
    RETURN jsonb_build_object('error', 'slot_conflict');
  END IF;

  INSERT INTO public."Booking" ("userId", "consultantId", "scheduledAt", "durationMinutes", status,
    amount, "serviceType", "platformFeeRate", "checkoutReservedAt")
  VALUES (p_user_id, p_consultant_id, p_start, p_duration, 'PENDING_PAYMENT',
    p_amount::numeric / 100, p_service, p_fee_rate, now())
  RETURNING * INTO booked;
  RETURN jsonb_build_object('state', 'reserved', 'bookingId', booked.id, 'amount', p_amount);
END;
$$;

CREATE FUNCTION public.record_booking_checkout(
  p_booking_id uuid, p_user_id uuid, p_order_id text, p_amount integer, p_currency text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE booked public."Booking"%ROWTYPE;
BEGIN
  SELECT * INTO booked FROM public."Booking"
  WHERE id = p_booking_id AND "userId" = p_user_id FOR UPDATE;
  IF NOT FOUND OR booked.status IS DISTINCT FROM 'PENDING_PAYMENT' OR booked."checkoutReservedAt" IS NULL
     OR p_order_id IS NULL OR p_order_id !~ '^order_[A-Za-z0-9]{1,64}$' OR p_amount IS NULL OR p_amount <= 0
     OR p_amount IS DISTINCT FROM round(booked.amount::numeric * 100)
     OR p_currency IS DISTINCT FROM 'INR' THEN
    RETURN jsonb_build_object('error', 'order_mismatch');
  END IF;
  IF booked."razorpayOrderId" IS NOT NULL THEN
    IF booked."razorpayOrderId" = p_order_id AND EXISTS (
      SELECT 1 FROM public."RazorpayPayment" WHERE "orderId" = p_order_id AND "userId" = p_user_id
        AND "referenceId" = p_booking_id::text AND amount = p_amount AND currency = p_currency
        AND purpose = 'booking_payment'
    ) THEN
      RETURN jsonb_build_object('success', true, 'idempotent', true);
    END IF;
    RETURN jsonb_build_object('error', 'order_mismatch');
  END IF;
  INSERT INTO public."RazorpayPayment" ("orderId", "userId", "referenceId", amount, currency, purpose, status)
  VALUES (p_order_id, p_user_id, p_booking_id::text, p_amount, p_currency, 'booking_payment', 'created')
  ON CONFLICT ("orderId") DO NOTHING;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'order_mismatch'); END IF;
  UPDATE public."Booking" SET "razorpayOrderId" = p_order_id, "paymentStatus" = 'pending', "updatedAt" = now()
  WHERE id = p_booking_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE FUNCTION public.apply_razorpay_event(p_event_id text, p_event text, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  inbox public."RazorpayWebhookEvent"%ROWTYPE;
  payment_order public."RazorpayPayment"%ROWTYPE;
  entity jsonb;
  payment_id text;
  order_id text;
  amount_paise numeric;
  result jsonb;
  wallet_user uuid;
BEGIN
  SELECT * INTO inbox FROM public."RazorpayWebhookEvent" WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND OR inbox.event IS DISTINCT FROM p_event OR inbox.payload IS DISTINCT FROM p_payload THEN
    RETURN jsonb_build_object('error', 'event_mismatch');
  END IF;
  IF inbox.processed THEN RETURN jsonb_build_object('success', true, 'skipped', true); END IF;

  IF inbox.event IN ('payment.captured', 'order.paid') THEN
    entity := inbox.payload #> '{payment,entity}';
    payment_id := nullif(entity->>'id', '');
    order_id := nullif(entity->>'order_id', '');
    IF payment_id IS NULL OR payment_id !~ '^pay_[A-Za-z0-9]{1,64}$'
       OR order_id IS NULL OR order_id !~ '^order_[A-Za-z0-9]{1,64}$'
       OR entity->>'status' IS DISTINCT FROM 'captured' OR entity->>'currency' IS DISTINCT FROM 'INR'
       OR jsonb_typeof(entity->'amount') IS DISTINCT FROM 'number' THEN
      RETURN jsonb_build_object('error', 'capture_incomplete');
    END IF;
    amount_paise := (entity->>'amount')::numeric;

    SELECT * INTO payment_order FROM public."RazorpayPayment" WHERE "orderId" = order_id;
    IF NOT FOUND OR payment_order.amount IS DISTINCT FROM amount_paise
       OR payment_order.currency IS DISTINCT FROM 'INR' OR amount_paise <= 0 OR amount_paise <> trunc(amount_paise) THEN
      RETURN jsonb_build_object('error', 'order_mismatch');
    END IF;
    IF payment_order.purpose = 'booking_payment' THEN
      -- booking_decision takes the booking lock before the order lock.
      IF payment_order."referenceId" IS NULL OR payment_order."referenceId" !~
         '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN
        RETURN jsonb_build_object('error', 'order_mismatch');
      END IF;
      result := public.booking_decision(payment_order."referenceId"::uuid, payment_order."userId",
        'CONFIRM', payment_id, order_id, payment_order.amount);
      IF result->>'success' IS DISTINCT FROM 'true'
         OR result #>> '{booking,razorpayPaymentId}' IS DISTINCT FROM payment_id THEN
        RAISE EXCEPTION 'Booking capture could not be applied';
      END IF;
    ELSIF payment_order.purpose = 'wallet_topup' THEN
      result := public.apply_verified_wallet_capture(payment_order."userId", order_id, payment_id, payment_order.amount);
      IF result->>'success' IS DISTINCT FROM 'true' THEN
        RETURN result;
      END IF;
      wallet_user := payment_order."userId";
    ELSE
      RETURN jsonb_build_object('error', 'unsupported_capture');
    END IF;
  ELSIF inbox.event = 'payment.failed' THEN
    -- A failed payment attempt does not close or regress its order. A different
    -- attempt on the same order can still be captured.
    order_id := inbox.payload #>> '{payment,entity,order_id}';
    IF NOT EXISTS (SELECT 1 FROM public."RazorpayPayment" WHERE "orderId" = order_id) THEN
      RETURN jsonb_build_object('error', 'order_mismatch');
    END IF;
  ELSIF inbox.event = 'refund.processed' THEN
    entity := inbox.payload #> '{refund,entity}';
    payment_id := entity->>'payment_id';
    SELECT * INTO payment_order FROM public."RazorpayPayment" WHERE "paymentId" = payment_id FOR UPDATE;
    IF NOT FOUND OR jsonb_typeof(entity->'amount') IS DISTINCT FROM 'number'
       OR payment_order.status NOT IN ('captured', 'refunded') THEN
      RETURN jsonb_build_object('error', 'refund_requires_review');
    END IF;
    IF payment_order.amount IS DISTINCT FROM (entity->>'amount')::numeric THEN
      RETURN jsonb_build_object('error', 'refund_requires_review');
    END IF;
    -- This updates provider metadata only. No refund or ledger reversal is initiated.
    UPDATE public."RazorpayPayment" SET status = 'refunded', "updatedAt" = now() WHERE id = payment_order.id;
  END IF;

  UPDATE public."RazorpayWebhookEvent" SET processed = true, "processedAt" = now() WHERE id = inbox.id;
  RETURN jsonb_build_object('success', true, 'walletUserId', wallet_user);
END;
$$;

REVOKE ALL ON FUNCTION public.guard_booking_lifecycle(),
  public.credit_funds_safe(text,double precision,text,text),
  public.hold_in_escrow_safe(text,double precision,text,text),
  public.booking_decision(uuid,uuid,text,text,text,integer),
  public.reserve_booking_checkout(uuid,uuid,timestamptz,integer,text,integer,numeric),
  public.record_booking_checkout(uuid,uuid,text,integer,text),
  public.apply_razorpay_event(text,text,jsonb),
  public.apply_verified_wallet_capture(uuid,text,text,integer,text)
  FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.credit_funds_safe(text,double precision,text,text),
  public.hold_in_escrow_safe(text,double precision,text,text),
  public.booking_decision(uuid,uuid,text,text,text,integer),
  public.reserve_booking_checkout(uuid,uuid,timestamptz,integer,text,integer,numeric),
  public.record_booking_checkout(uuid,uuid,text,integer,text),
  public.apply_razorpay_event(text,text,jsonb),
  public.apply_verified_wallet_capture(uuid,text,text,integer,text)
  TO service_role;

DO $verify$
DECLARE
  signature text;
  role_name text;
  relation regclass;
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.credit_funds_safe(text,double precision,text,text)',
    'public.hold_in_escrow_safe(text,double precision,text,text)',
    'public.booking_decision(uuid,uuid,text,text,text,integer)',
    'public.reserve_booking_checkout(uuid,uuid,timestamptz,integer,text,integer,numeric)',
    'public.record_booking_checkout(uuid,uuid,text,integer,text)',
    'public.apply_razorpay_event(text,text,jsonb)',
    'public.apply_verified_wallet_capture(uuid,text,text,integer,text)'
  ] LOOP
    IF has_function_privilege('anon', signature, 'EXECUTE')
       OR has_function_privilege('authenticated', signature, 'EXECUTE')
       OR NOT has_function_privilege('service_role', signature, 'EXECUTE') THEN
      RAISE EXCEPTION 'Unexpected effective grants for %', signature;
    END IF;
  END LOOP;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF has_function_privilege(role_name, 'public.finance_repair_wallet_entry(uuid,double precision,text,text,text)', 'EXECUTE')
       OR has_function_privilege(role_name, 'public.guard_booking_lifecycle()', 'EXECUTE') THEN
      RAISE EXCEPTION 'Unexpected access to an internal financial function for %', role_name;
    END IF;
    FOREACH relation IN ARRAY ARRAY[
      'public."Wallet"'::regclass, 'public."Transaction"'::regclass,
      'public."RazorpayPayment"'::regclass, 'public."RazorpayWebhookEvent"'::regclass
    ] LOOP
      IF has_any_column_privilege(role_name, relation, 'INSERT')
         OR has_any_column_privilege(role_name, relation, 'UPDATE')
         OR has_table_privilege(role_name, relation, 'DELETE,TRUNCATE') THEN
        RAISE EXCEPTION 'Unexpected direct financial write grant on % for %', relation, role_name;
      END IF;
    END LOOP;
  END LOOP;
END;
$verify$;

-- Delivered only if a separately reviewed release changes the terminator.
NOTIFY pgrst, 'reload schema';
ROLLBACK;
