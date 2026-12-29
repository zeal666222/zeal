-- Forward-only D1 (SQLite) migration: User-scoped Saved Memories (Phase 4A).
-- Kept strictly separate from consultant-specific conversation memory.
CREATE TABLE IF NOT EXISTS user_saved_memory (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_user_saved_memory_user
  ON user_saved_memory(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_memory_settings (
  user_id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
