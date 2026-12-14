-- Existing rows need a verified Supabase baseline before either mirror path can send them.
ALTER TABLE seeker_profile ADD COLUMN mirror_reconciled INTEGER NOT NULL DEFAULT 0 CHECK (mirror_reconciled IN (0, 1));
DROP INDEX seeker_profile_mirror_pending;
CREATE INDEX seeker_profile_mirror_pending ON seeker_profile(mirror_retry_at, user_id)
  WHERE mirror_reconciled = 1 AND mirrored_revision < revision;
