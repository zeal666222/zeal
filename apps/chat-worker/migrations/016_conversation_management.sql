-- Forward-only D1 (SQLite) migration: Conversation management (Phase 2: Features 5–8).
-- Adds title, is_pinned, and is_archived columns with safe defaults.
ALTER TABLE conversation ADD COLUMN title TEXT NULL;
ALTER TABLE conversation ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE conversation ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_conversation_user_pin_arch
  ON conversation(user_id, is_archived, is_pinned DESC, last_message_at DESC);
