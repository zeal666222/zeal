BEGIN;

-- Preserve ancillary profile-facing updates such as schedule and rating
-- while restricting participant, lifecycle and payment fields to server flows.
CREATE OR REPLACE FUNCTION public.guard_booking_lifecycle()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP <> 'UPDATE' THEN
      RAISE EXCEPTION 'Booking lifecycle requires a server decision' USING ERRCODE = '42501';
    END IF;
    IF ROW(NEW.id, NEW."userId", NEW."consultantId", NEW.status, NEW.amount, NEW."platformFee",
           NEW."consultantEarning", NEW."platformFeeRate", NEW."razorpayOrderId",
           NEW."razorpayPaymentId", NEW."paymentStatus", NEW."cancelledBy")
       IS DISTINCT FROM
       ROW(OLD.id, OLD."userId", OLD."consultantId", OLD.status, OLD.amount, OLD."platformFee",
           OLD."consultantEarning", OLD."platformFeeRate", OLD."razorpayOrderId",
           OLD."razorpayPaymentId", OLD."paymentStatus", OLD."cancelledBy") THEN
      RAISE EXCEPTION 'Booking lifecycle requires a server decision' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_booking_lifecycle ON public."Booking";
CREATE TRIGGER guard_booking_lifecycle BEFORE INSERT OR UPDATE OR DELETE ON public."Booking"
FOR EACH ROW EXECUTE FUNCTION public.guard_booking_lifecycle();

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public."RazorpayPayment" FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.booking_decision(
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
  IF p_actor_id IS NULL OR NOT (staff OR purchaser OR assigned) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;

  IF p_action = 'CANCEL' THEN
    IF booking.status = 'CANCELLED' THEN
      RETURN jsonb_build_object('success', true, 'alreadyDecided', true, 'booking', to_jsonb(booking));
    END IF;
    -- No unattended wallet credit or provider refund for uncertain payment states.
    IF booking.status IS DISTINCT FROM 'PENDING'
       OR booking."razorpayOrderId" IS NOT NULL OR booking."razorpayPaymentId" IS NOT NULL
       OR lower(coalesce(booking."paymentStatus", '')) NOT IN ('', 'pending', 'failed') THEN
      RETURN jsonb_build_object('error', 'cancellation_requires_review');
    END IF;
    UPDATE public."Booking" SET status = 'CANCELLED', "cancelledBy" = p_actor_id, "updatedAt" = now()
    WHERE id = p_booking_id RETURNING * INTO booking;
    IF assigned THEN
      INSERT INTO public."Notification" ("userId", type, message, "redirectUrl", "actorId")
      VALUES (booking."userId", 'booking', 'Your booking request was declined.', '/bookings', p_actor_id);
    END IF;
    RETURN jsonb_build_object('success', true, 'booking', to_jsonb(booking));
  END IF;

  IF p_action IS DISTINCT FROM 'CONFIRM' THEN RETURN jsonb_build_object('error', 'invalid_action'); END IF;
  IF booking.status IN ('CONFIRMED', 'IN_PROGRESS', 'COMPLETED') THEN
    RETURN jsonb_build_object('success', true, 'alreadyDecided', true, 'booking', to_jsonb(booking));
  END IF;
  IF booking.status NOT IN ('PENDING', 'PENDING_PAYMENT') THEN
    RETURN jsonb_build_object('error', 'invalid_transition');
  END IF;

  IF booking.amount IS NULL OR NOT (booking.amount BETWEEN 0 AND 10000000) THEN
    RETURN jsonb_build_object('error', 'invalid_amount');
  END IF;
  IF booking.amount = 0 AND booking."razorpayOrderId" IS NULL AND booking.status = 'PENDING' THEN
    IF NOT (assigned OR staff) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
    fee := 0;
    earning := 0;
  ELSE
    IF p_payment_id IS NULL OR p_verified_order_id IS NULL OR p_verified_amount IS NULL
       OR p_verified_order_id IS DISTINCT FROM booking."razorpayOrderId" OR booking.amount <= 0
       OR guide_user IS NULL THEN
      RETURN jsonb_build_object('error', 'payment_required');
    END IF;
    price_paise := round(booking.amount::numeric * 100)::integer;
    IF price_paise <> p_verified_amount THEN RETURN jsonb_build_object('error', 'payment_required'); END IF;

    PERFORM 1 FROM public."RazorpayPayment" r
    WHERE r."orderId" = p_verified_order_id AND r."userId" = booking."userId"
      AND r."referenceId"::text = booking.id::text AND r.purpose = 'booking_payment'
      AND r.amount = price_paise AND r.currency = 'INR' AND r.status IN ('created', 'captured')
      AND (r."paymentId" IS NULL OR r."paymentId" = p_payment_id)
    FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('error', 'payment_required'); END IF;

    IF NOT (coalesce(booking."platformFeeRate", 0.10) BETWEEN 0 AND 1) THEN
      RETURN jsonb_build_object('error', 'invalid_amount');
    END IF;
    fee := round(booking.amount::numeric * coalesce(booking."platformFeeRate", 0.10), 2);
    earning := round(booking.amount::numeric - fee, 2);
    IF earning > 0 THEN
      credit := public.credit_funds_safe(
        guide_user::text, earning::double precision, 'Booking earning: ' || booking.id::text,
        'booking-earn:' || booking.id::text
      );
      IF credit->>'success' IS DISTINCT FROM 'true' THEN
        RAISE EXCEPTION 'Booking credit failed';
      END IF;
    END IF;

    UPDATE public."RazorpayPayment" SET "paymentId" = p_payment_id, status = 'captured', "updatedAt" = now()
    WHERE "orderId" = p_verified_order_id;
  END IF;

  UPDATE public."Booking"
  SET status = 'CONFIRMED', "platformFee" = fee, "consultantEarning" = earning,
      "paymentStatus" = CASE WHEN p_payment_id IS NULL THEN "paymentStatus" ELSE 'captured' END,
      "razorpayPaymentId" = coalesce(p_payment_id, "razorpayPaymentId"), "updatedAt" = now()
  WHERE id = p_booking_id RETURNING * INTO booking;

  INSERT INTO public."Notification" ("userId", type, message, "redirectUrl", "actorId")
  VALUES (booking."userId", 'booking', 'Your booking is confirmed.', '/bookings', p_actor_id);

  RETURN jsonb_build_object('success', true, 'booking', to_jsonb(booking));
END;
$$;
REVOKE ALL ON FUNCTION public.booking_decision(uuid, uuid, text, text, text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.booking_decision(uuid, uuid, text, text, text, integer) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
