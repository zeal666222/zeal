-- Forward-only D1 (SQLite) migration: User-scoped Personal Instructions (Phase 4B).
-- Kept strictly separate from Saved Memories and consultant-specific conversation memory.
CREATE TABLE IF NOT EXISTS user_personal_instructions (
  user_id TEXT PRIMARY KEY,
  preferred_language TEXT NULL,
  response_style TEXT NULL,
  explanation_depth TEXT NULL,
  response_length TEXT NULL,
  experience_level TEXT NULL,
  custom_instructions TEXT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
