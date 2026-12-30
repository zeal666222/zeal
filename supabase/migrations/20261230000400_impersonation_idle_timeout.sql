-- AUDIT-17 Phase 9 (P1): Automatic idle timeout tracking for impersonation sessions.
-- Forward-only migration for Supabase PostgreSQL.

ALTER TABLE public."ImpersonationSession"
  ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now();
