-- Forward-only D1 (SQLite) migration: Conversation Summaries (Phase 4C).
-- Scoped strictly to (conversation_id, user_id), separate from Saved Memories and Personal Instructions.
CREATE TABLE IF NOT EXISTS conversation_summary (
  conversation_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  message_count INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_conversation_summary_user
  ON conversation_summary(user_id, updated_at DESC);
