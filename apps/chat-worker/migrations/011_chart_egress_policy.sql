-- Administrative preparation only. No grants or approved transports are seeded.
CREATE TABLE chart_egress_approval (
  policy_id TEXT PRIMARY KEY,
  model TEXT NOT NULL,
  transport TEXT NOT NULL CHECK (transport = 'cfBinding'),
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE TABLE chart_egress_consent (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  consultant_id TEXT NOT NULL CHECK (consultant_id = 'ai-astro-priya'),
  room_id TEXT NOT NULL,
  profile_revision INTEGER NOT NULL,
  division INTEGER NOT NULL CHECK (division IN (1, 9)),
  policy_id TEXT NOT NULL REFERENCES chart_egress_approval(policy_id),
  granted_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > granted_at),
  revoked_at INTEGER
);
CREATE INDEX chart_egress_scope ON chart_egress_consent(user_id, room_id, policy_id, profile_revision, division);
