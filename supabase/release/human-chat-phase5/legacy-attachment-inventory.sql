-- Optional approved legacy R2 public base (no trailing slash). Set within
-- this transaction with SET LOCAL zeal.legacy_chat_r2_base = 'https://host[/prefix]'.
-- Identify the endpoint from the historical environment separately.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '45s';

WITH settings AS (
  SELECT 'https://dvnjzwvclulwgmsdssty.supabase.co/storage/v1/object/public/' AS supabase_base,
         nullif(rtrim(current_setting('zeal.legacy_chat_r2_base', true), '/'), '') || '/' AS r2_base
), extracted AS MATERIALIZED (
  SELECT m.id, m."senderId", m."deletedAt" IS NOT NULL AS deleted, links.parts[1] AS url
  FROM public."Message" m JOIN public."Conversation" c ON c.id = m."conversationId"
  CROSS JOIN LATERAL regexp_matches(m.content, '!?\[[^\]\r\n]*\]\((https?://[^[:space:]()]+)\)', 'gi') links(parts)
  WHERE coalesce(c.metadata->>'aiConsultantId', '') = '' AND coalesce(c.metadata->>'type', '') <> 'ai'
), locations AS (
  SELECT e.*,
    CASE WHEN starts_with(e.url, s.supabase_base) THEN 'primary-supabase'
         WHEN starts_with(e.url, s.r2_base) THEN 'known-r2'
         ELSE 'unclassified' END AS host_class,
    CASE WHEN starts_with(e.url, s.supabase_base) THEN substr(e.url, length(s.supabase_base) + 1)
         WHEN starts_with(e.url, s.r2_base) THEN substr(e.url, length(s.r2_base) + 1)
         END AS object_path
  FROM extracted e CROSS JOIN settings s
), candidates AS (
  SELECT l.*, k.parts,
    CASE WHEN l.host_class = 'primary-supabase' THEN split_part(l.object_path, '/', 1) END AS bucket
  FROM locations l
  LEFT JOIN LATERAL regexp_match(
    CASE WHEN l.host_class = 'primary-supabase' THEN substr(l.object_path, strpos(l.object_path, '/') + 1)
         ELSE l.object_path END,
    '^(uploads)/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.[a-z0-9]{1,8}$', 'i'
  ) k(parts) ON true
), classified AS (
  SELECT c.*,
    CASE WHEN c.host_class = 'unclassified' THEN 'unverified-host'
         WHEN c.parts IS NULL THEN 'unverified-path'
         WHEN c.parts[2] IS DISTINCT FROM c."senderId"::text THEN 'sender-mismatch'
         WHEN c.host_class = 'known-r2' THEN 'requires-provider-inventory'
         WHEN o.name IS NULL THEN 'missing-storage-record'
         ELSE 'candidate-storage-record' END AS review_status
  FROM candidates c
  LEFT JOIN storage.objects o ON c.parts IS NOT NULL AND c.host_class = 'primary-supabase'
     AND o.bucket_id = c.bucket AND o.name = substr(c.object_path, length(c.bucket) + 2)
)
SELECT host_class, review_status, deleted, count(*) AS references,
  count(DISTINCT id) AS messages, count(DISTINCT url) AS distinct_urls
FROM classified GROUP BY host_class, review_status, deleted
ORDER BY host_class, review_status, deleted;

ROLLBACK;
