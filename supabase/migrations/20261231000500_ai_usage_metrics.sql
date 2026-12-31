-- Persistent AI usage & latency telemetry for /admin/operations.
-- Written server-side by chat-worker / API routes using service_role.

CREATE TABLE IF NOT EXISTS public."AIUsageMetric" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL DEFAULT 'groq',
  "consultantId" text,
  model text,
  "ttftMs" integer NOT NULL DEFAULT 0,
  "totalMs" integer NOT NULL DEFAULT 0,
  "tpotMs" integer NOT NULL DEFAULT 0,
  "cacheHit" boolean NOT NULL DEFAULT false,
  "isError" boolean NOT NULL DEFAULT false,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_usage_metric_created_at_idx
  ON public."AIUsageMetric" ("createdAt" DESC);

CREATE INDEX IF NOT EXISTS ai_usage_metric_provider_created_at_idx
  ON public."AIUsageMetric" (provider, "createdAt" DESC);

ALTER TABLE public."AIUsageMetric" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."AIUsageMetric" FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public."AIUsageMetric" TO service_role;
