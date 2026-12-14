-- Run before the new Worker receives traffic.
SELECT version, count(*) AS revisions FROM consultant_graph_revision GROUP BY version ORDER BY version;
SELECT version, count(*) AS active FROM consultant_graph_active GROUP BY version ORDER BY version;

SELECT count(*) AS active_consultants_without_v3
FROM ai_consultant c LEFT JOIN consultant_graph_active a ON a.consultant_id = c.id AND a.version = 'graph-v3'
WHERE c.is_active = 1 AND a.consultant_id IS NULL;

SELECT count(*) AS v3_without_active_consultant
FROM consultant_graph_active a LEFT JOIN ai_consultant c ON c.id = a.consultant_id AND c.is_active = 1
WHERE a.version = 'graph-v3' AND c.id IS NULL;

SELECT count(*) AS profiles,
       count(CASE WHEN mirror_reconciled = 0 AND revision = 0 AND mirrored_revision = -1
                   AND mirror_retry_at = 0 AND consultant_consent IS NULL THEN 1 END) AS quarantined_legacy_profiles,
       count(CASE WHEN mirror_reconciled = 1 AND mirrored_revision < revision THEN 1 END) AS mirror_candidates
FROM seeker_profile;

SELECT sql AS mirror_index FROM sqlite_schema WHERE name = 'seeker_profile_mirror_pending';
SELECT count(*) AS existing_turns FROM ai_chat_turn;
SELECT (SELECT count(*) FROM chart_egress_approval) AS chart_egress_approvals,
       (SELECT count(*) FROM chart_egress_consent) AS chart_egress_receipts;
PRAGMA foreign_key_check;
