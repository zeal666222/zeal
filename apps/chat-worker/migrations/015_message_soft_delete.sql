-- Forward-only D1 migration: Add soft-delete support for AI chat message Undo.
-- Preserves all existing message rows (deleted_at defaults to NULL).
ALTER TABLE message ADD COLUMN deleted_at TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_message_conv_deleted
  ON message(conversation_id, deleted_at, created_at DESC);
