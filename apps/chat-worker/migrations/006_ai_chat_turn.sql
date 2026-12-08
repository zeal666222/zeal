CREATE TABLE IF NOT EXISTS ai_chat_turn (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
  opener INTEGER NOT NULL,
  lease_token TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  completion TEXT
);

CREATE INDEX IF NOT EXISTS idx_ai_chat_turn_conversation ON ai_chat_turn(conversation_id);
