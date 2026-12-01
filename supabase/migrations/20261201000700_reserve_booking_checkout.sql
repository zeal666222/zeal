BEGIN;

-- A marker is committed before calling the provider. An uncertain provider
-- attempt is left for reconciliation and is never retried blindly.
ALTER TABLE public."Booking" ADD COLUMN IF NOT EXISTS "checkoutReservedAt" timestamptz;

CREATE OR REPLACE FUNCTION public.guard_checkout_reservation()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND NEW."checkoutReservedAt" IS DISTINCT FROM OLD."checkoutReservedAt" THEN
    RAISE EXCEPTION 'Checkout reservation is managed by the server' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_checkout_reservation ON public."Booking";
CREATE TRIGGER guard_checkout_reservation BEFORE UPDATE OF "checkoutReservedAt" ON public."Booking"
FOR EACH ROW EXECUTE FUNCTION public.guard_checkout_reservation();

CREATE OR REPLACE FUNCTION public.reserve_booking_checkout(
  p_user_id uuid, p_consultant_id uuid, p_start timestamptz, p_duration integer,
  p_service text, p_amount integer, p_fee_rate numeric
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  booked public."Booking"%ROWTYPE;
  saved public."RazorpayPayment"%ROWTYPE;
  slot_end timestamptz;
BEGIN
  IF p_user_id IS NULL OR p_consultant_id IS NULL OR p_start IS NULL OR p_start <= now()
     OR p_duration IS NULL OR p_duration NOT BETWEEN 15 AND 240
     OR p_service IS NULL OR p_service NOT IN ('chat','audio','video','physical')
     OR p_amount IS NULL OR p_amount NOT BETWEEN 1 AND 1000000000
     OR p_fee_rate IS NULL OR p_fee_rate NOT BETWEEN 0 AND 1 THEN
    RETURN jsonb_build_object('error', 'invalid_slot');
  END IF;
  -- Lock across buyers and across overlapping intervals for this consultant.
  PERFORM pg_advisory_xact_lock(hashtextextended('booking-checkout:' || p_consultant_id::text, 0));
  slot_end := p_start + make_interval(mins => p_duration);

  SELECT * INTO booked FROM public."Booking" b
  WHERE b."userId" = p_user_id AND b."consultantId" = p_consultant_id
    AND b."scheduledAt"::timestamptz = p_start AND b."durationMinutes" = p_duration
    AND b."serviceType" = p_service AND b.status = 'PENDING_PAYMENT'
  ORDER BY b."createdAt", b.id LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    SELECT * INTO saved FROM public."RazorpayPayment"
    WHERE "orderId" = booked."razorpayOrderId" AND "userId" = p_user_id
      AND "referenceId"::text = booked.id::text AND purpose = 'booking_payment'
      AND currency = 'INR' AND status IN ('created','authorized')
      AND "paymentId" IS NULL AND amount = round(booked.amount::numeric * 100);
    IF FOUND THEN
      RETURN jsonb_build_object('state', 'ready', 'bookingId', booked.id, 'orderId', saved."orderId",
        'amount', saved.amount, 'currency', saved.currency);
    END IF;
    RETURN jsonb_build_object('error', 'checkout_pending');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public."Consultant" WHERE id = p_consultant_id
    AND status = 'VERIFIED' AND "isActive" IS TRUE) THEN
    RETURN jsonb_build_object('error', 'consultant_unavailable');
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

CREATE OR REPLACE FUNCTION public.record_booking_checkout(
  p_booking_id uuid, p_user_id uuid, p_order_id text, p_amount integer, p_currency text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE booked public."Booking"%ROWTYPE;
BEGIN
  SELECT * INTO booked FROM public."Booking"
  WHERE id = p_booking_id AND "userId" = p_user_id FOR UPDATE;
  IF NOT FOUND OR booked.status IS DISTINCT FROM 'PENDING_PAYMENT' OR booked."checkoutReservedAt" IS NULL
     OR booked."razorpayOrderId" IS NOT NULL OR nullif(btrim(p_order_id), '') IS NULL
     OR p_amount IS DISTINCT FROM round(booked.amount::numeric * 100)
     OR p_currency IS DISTINCT FROM 'INR' THEN
    RETURN jsonb_build_object('error', 'order_mismatch');
  END IF;
  INSERT INTO public."RazorpayPayment" ("orderId", "userId", "referenceId", amount, currency, purpose, status)
  VALUES (p_order_id, p_user_id, p_booking_id::text, p_amount, p_currency, 'booking_payment', 'created');
  UPDATE public."Booking" SET "razorpayOrderId" = p_order_id, "paymentStatus" = 'pending', "updatedAt" = now()
  WHERE id = p_booking_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_booking_checkout(uuid, uuid, timestamptz, integer, text, integer, numeric),
  public.record_booking_checkout(uuid, uuid, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_booking_checkout(uuid, uuid, timestamptz, integer, text, integer, numeric),
  public.record_booking_checkout(uuid, uuid, text, integer, text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
