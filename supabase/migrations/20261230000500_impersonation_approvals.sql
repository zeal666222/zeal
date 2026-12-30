-- AUDIT-17 Phase 9 (P2): Dual-control 2-admin impersonation approval workflow.
-- Forward-only migration for Supabase PostgreSQL.

CREATE TABLE IF NOT EXISTS public."ImpersonationApproval" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL,
  approver_id UUID NULL,
  target_id TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('user', 'consultant', 'ai')),
  reason TEXT NOT NULL,
  ticket_ref TEXT NULL,
  mode TEXT NOT NULL DEFAULT 'readonly' CHECK (mode IN ('readonly', 'full')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at TIMESTAMPTZ NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  CONSTRAINT chk_impersonation_no_self_approval CHECK (approver_id IS NULL OR approver_id <> requester_id)
);

CREATE INDEX IF NOT EXISTS idx_impersonation_approval_status
  ON public."ImpersonationApproval" (status, created_at DESC);

ALTER TABLE public."ImpersonationApproval" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS impersonation_approval_deny_all ON public."ImpersonationApproval";
CREATE POLICY impersonation_approval_deny_all
  ON public."ImpersonationApproval"
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);
