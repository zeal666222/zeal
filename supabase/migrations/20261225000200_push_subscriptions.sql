-- Forward-only migration: Push subscriptions for Web Push delivery.
-- Does NOT modify existing notification tables or execute against production.

CREATE TABLE IF NOT EXISTS public."PushSubscription" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" text NOT NULL,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  "expirationTime" timestamptz NULL,
  "userAgent" text NULL,
  "createdAt" timestamptz NOT NULL DEFAULT pg_catalog.now(),
  "updatedAt" timestamptz NOT NULL DEFAULT pg_catalog.now(),
  "lastDeliveredAt" timestamptz NULL,
  CONSTRAINT push_subscription_endpoint_unique UNIQUE (endpoint)
);

CREATE INDEX IF NOT EXISTS push_subscription_user_id_idx
  ON public."PushSubscription" ("userId");

ALTER TABLE public."PushSubscription" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own push subscriptions" ON public."PushSubscription";
CREATE POLICY "Users manage own push subscriptions"
  ON public."PushSubscription"
  FOR ALL
  TO authenticated
  USING ("userId" = auth.uid()::text)
  WITH CHECK ("userId" = auth.uid()::text);
