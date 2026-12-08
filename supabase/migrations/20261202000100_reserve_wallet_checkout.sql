BEGIN;

CREATE TABLE IF NOT EXISTS public.wallet_checkout_reservation (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  request_key text NOT NULL,
  lease_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, request_key)
);

ALTER TABLE public.wallet_checkout_reservation ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wallet_checkout_reservation FROM PUBLIC, anon, authenticated;
GRANT DELETE, SELECT ON public.wallet_checkout_reservation TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_wallet_checkout(p_user_id uuid, p_key text, p_lease uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO public.wallet_checkout_reservation AS reservation
    (user_id, request_key, lease_id, expires_at)
  VALUES (p_user_id, p_key, p_lease, now() + interval '2 minutes')
  ON CONFLICT (user_id, request_key) DO UPDATE
    SET lease_id = EXCLUDED.lease_id, expires_at = EXCLUDED.expires_at
    WHERE reservation.expires_at <= now();
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.store_wallet_checkout(
  p_user_id uuid, p_key text, p_lease uuid, p_order_id text, p_amount integer
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM 1 FROM public.wallet_checkout_reservation
    WHERE user_id = p_user_id AND request_key = p_key AND lease_id = p_lease
    FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  INSERT INTO public."RazorpayPayment" ("orderId", "userId", amount, currency, purpose, status, metadata)
  VALUES (p_order_id, p_user_id, p_amount, 'INR', 'wallet_topup', 'created',
    jsonb_build_object('idempotencyKey', p_key));
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_wallet_checkout(uuid, text, uuid),
  public.store_wallet_checkout(uuid, text, uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_wallet_checkout(uuid, text, uuid),
  public.store_wallet_checkout(uuid, text, uuid, text, integer) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
