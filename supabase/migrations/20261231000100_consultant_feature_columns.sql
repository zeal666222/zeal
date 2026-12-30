-- Forward-only, idempotent migration for consultant dashboard features:
-- 1. Consultant timezone configuration
-- 2. Consultant replies to customer reviews
-- 3. Profile-view analytics events

ALTER TABLE public."Consultant"
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata';

ALTER TABLE public."Booking"
  ADD COLUMN IF NOT EXISTS "reviewReply" TEXT NULL,
  ADD COLUMN IF NOT EXISTS "reviewRepliedAt" TIMESTAMPTZ NULL;

CREATE TABLE IF NOT EXISTS public."ProfileViewEvent" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "consultantId" UUID NOT NULL,
  "viewerId" UUID NULL,
  "viewedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profile_view_consultant_time
  ON public."ProfileViewEvent" ("consultantId", "viewedAt" DESC);

ALTER TABLE public."ProfileViewEvent" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profile_view_deny_anon ON public."ProfileViewEvent";
CREATE POLICY profile_view_deny_anon
  ON public."ProfileViewEvent"
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

GRANT ALL ON TABLE public."ProfileViewEvent" TO service_role;
