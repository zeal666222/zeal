-- Phase 4D: Secure AI Chat File Attachments
-- Forward-only migration for Cloudflare D1 (SQLite).
-- Stores attachment metadata for AI conversations; binary bytes live in R2 (env.BUCKET).

CREATE TABLE IF NOT EXISTS ai_chat_attachment (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
  status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('pending', 'ready', 'deleting')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ai_chat_attachment_conv_user
  ON ai_chat_attachment (conversation_id, user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_chat_attachment_user
  ON ai_chat_attachment (user_id, created_at DESC);
