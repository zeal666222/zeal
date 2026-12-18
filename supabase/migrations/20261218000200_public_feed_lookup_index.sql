-- Match the feed predicate, including legacy null moderation flags, and its
-- deterministic order when several posts share the same timestamp.
CREATE INDEX IF NOT EXISTS post_public_feed_order_idx
ON public."Post" ("createdAt" DESC, id DESC)
WHERE ("isFlagged" IS NULL OR "isFlagged" = false)
  AND "isArchived" = false
  AND "deletedAt" IS NULL;
