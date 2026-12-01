BEGIN;

-- The inbox includes provider payloads and service-owned processing state.
REVOKE ALL ON TABLE public."RazorpayWebhookEvent" FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public."RazorpayWebhookEvent" TO service_role;

CREATE OR REPLACE FUNCTION public.apply_razorpay_event(p_event_id text, p_event text, p_payload jsonb)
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
    IF payment_id IS NULL OR order_id IS NULL
       OR entity->>'status' IS DISTINCT FROM 'captured' OR entity->>'currency' IS DISTINCT FROM 'INR'
       OR jsonb_typeof(entity->'amount') IS DISTINCT FROM 'number' THEN
      RETURN jsonb_build_object('error', 'capture_incomplete');
    END IF;
    amount_paise := (entity->>'amount')::numeric;

    SELECT * INTO payment_order FROM public."RazorpayPayment" WHERE "orderId" = order_id;
    IF NOT FOUND OR payment_order.amount IS DISTINCT FROM amount_paise
       OR payment_order.currency IS DISTINCT FROM 'INR' OR amount_paise <= 0 THEN
      RETURN jsonb_build_object('error', 'order_mismatch');
    END IF;
    IF payment_order.purpose = 'booking_payment' THEN
      -- booking_decision takes the booking lock before the order lock.
      IF payment_order."referenceId" IS NULL THEN RETURN jsonb_build_object('error', 'order_mismatch'); END IF;
      result := public.booking_decision(payment_order."referenceId"::uuid, payment_order."userId",
        'CONFIRM', payment_id, order_id, payment_order.amount);
      IF result->>'success' IS DISTINCT FROM 'true'
         OR result #>> '{booking,razorpayPaymentId}' IS DISTINCT FROM payment_id THEN
        RAISE EXCEPTION 'Booking capture could not be applied';
      END IF;
    ELSIF payment_order.purpose = 'wallet_topup' THEN
      SELECT * INTO payment_order FROM public."RazorpayPayment" WHERE "orderId" = order_id FOR UPDATE;
      IF NOT FOUND OR payment_order.amount IS DISTINCT FROM amount_paise
         OR payment_order.currency IS DISTINCT FROM 'INR' OR payment_order.purpose IS DISTINCT FROM 'wallet_topup'
         OR payment_order.status NOT IN ('created', 'authorized', 'failed', 'captured')
         OR (payment_order."paymentId" IS NOT NULL AND payment_order."paymentId" <> payment_id) THEN
        RETURN jsonb_build_object('error', 'order_mismatch');
      END IF;

      result := public.credit_funds_safe(payment_order."userId"::text, (amount_paise / 100)::double precision,
        'Razorpay wallet top-up', payment_id);
      IF result->>'success' IS DISTINCT FROM 'true' OR NOT EXISTS (
        SELECT 1 FROM public."Transaction" t JOIN public."Wallet" w ON w.id = t."walletId"
        WHERE t."referenceId" = payment_id AND w."userId" = payment_order."userId"
          AND round(t.amount::numeric * 100) = amount_paise
      ) THEN
        RAISE EXCEPTION 'Wallet capture could not be applied';
      END IF;
      UPDATE public."RazorpayPayment" SET "paymentId" = payment_id, status = 'captured', "updatedAt" = now()
      WHERE id = payment_order.id;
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
REVOKE ALL ON FUNCTION public.apply_razorpay_event(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_razorpay_event(text, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
