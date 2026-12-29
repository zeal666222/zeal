-- Phase 4E (Option A): Async/External Document Extraction & Vision Status
-- Forward-only migration for Cloudflare D1 (SQLite).
-- Extends `ai_chat_attachment` with processing lifecycle columns.

ALTER TABLE ai_chat_attachment
  ADD COLUMN extraction_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (extraction_status IN ('pending', 'processing', 'ready', 'failed', 'unsupported'));

ALTER TABLE ai_chat_attachment
  ADD COLUMN extracted_text TEXT NULL;

ALTER TABLE ai_chat_attachment
  ADD COLUMN extraction_error TEXT NULL;

ALTER TABLE ai_chat_attachment
  ADD COLUMN extracted_at TEXT NULL;
