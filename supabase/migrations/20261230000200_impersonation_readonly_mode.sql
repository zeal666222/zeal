-- AUDIT-17 Phase 9 (P0): Server-enforced read-only impersonation mode.
-- Forward-only migration for Supabase PostgreSQL.
-- Default is 'readonly' (safest); 'full' must be explicitly requested.

ALTER TABLE public."ImpersonationSession"
  ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'readonly'
    CHECK (mode IN ('readonly', 'full'));
