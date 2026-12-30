-- AUDIT-17A: Persistent server-side impersonation sessions.
-- Forward-only migration for Supabase PostgreSQL.
-- Not applied remotely — apply manually during deployment.

CREATE TABLE IF NOT EXISTS public."ImpersonationSession" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL,
  target_id TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('user', 'consultant', 'ai')),
  reason TEXT NOT NULL DEFAULT 'Administrative support',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'stopped', 'expired', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ NULL,
  termination_reason TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_impersonation_session_admin_active
  ON public."ImpersonationSession" (admin_id, status, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_impersonation_session_target
  ON public."ImpersonationSession" (target_id, created_at DESC);

ALTER TABLE public."ImpersonationSession" ENABLE ROW LEVEL SECURITY;

-- Deny all direct client access; only service_role (server-side API routes) reads/writes.
DROP POLICY IF EXISTS impersonation_session_deny_all ON public."ImpersonationSession";
CREATE POLICY impersonation_session_deny_all
  ON public."ImpersonationSession"
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);
