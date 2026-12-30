-- AUDIT-17 Phase 9 (P1): Optional support ticket reference for impersonation sessions.
-- Forward-only migration for Supabase PostgreSQL.

ALTER TABLE public."ImpersonationSession"
  ADD COLUMN IF NOT EXISTS ticket_ref TEXT NULL;
