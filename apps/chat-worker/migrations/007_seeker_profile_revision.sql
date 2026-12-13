ALTER TABLE seeker_profile ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE seeker_profile ADD COLUMN mirrored_revision INTEGER NOT NULL DEFAULT -1;
ALTER TABLE seeker_profile ADD COLUMN mirror_retry_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE seeker_profile ADD COLUMN consultant_consent INTEGER DEFAULT NULL CHECK (consultant_consent IN (0, 1));
CREATE INDEX seeker_profile_mirror_pending ON seeker_profile(mirror_retry_at, user_id) WHERE mirrored_revision < revision;
