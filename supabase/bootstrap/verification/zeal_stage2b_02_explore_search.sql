-- Review only. After separately approved installation. Empty dev fixtures are valid.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL ROLE anon;
WITH response AS (
  SELECT public.search_consultants('{"limit":24,"sort":"relevance"}'::jsonb) AS body
)
SELECT body,
       NOT EXISTS (
         SELECT 1
         FROM jsonb_array_elements(body->'consultants') AS row_data(value)
         WHERE (row_data.value->'lastSeenAt') IS DISTINCT FROM 'null'::jsonb
       ) AS all_last_seen_values_are_json_null
FROM response;
ROLLBACK;

BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL ROLE authenticated;
WITH response AS (
  SELECT public.search_consultants('{"q":"fixture","online":true,"limit":1}'::jsonb) AS body
)
SELECT body,
       NOT EXISTS (
         SELECT 1
         FROM jsonb_array_elements(body->'consultants') AS row_data(value)
         WHERE (row_data.value->'lastSeenAt') IS DISTINCT FROM 'null'::jsonb
       ) AS all_last_seen_values_are_json_null
FROM response;
ROLLBACK;

BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL ROLE service_role;
WITH response AS (
  SELECT public.search_consultants('{"limit":100,"offset":24,"sort":"price-asc"}'::jsonb) AS body
)
SELECT body,
       NOT EXISTS (
         SELECT 1
         FROM jsonb_array_elements(body->'consultants') AS row_data(value)
         WHERE (row_data.value->'lastSeenAt') IS DISTINCT FROM 'null'::jsonb
       ) AS all_last_seen_values_are_json_null
FROM response;
ROLLBACK;

-- Compare with first-prerequisite.sql results for unchanged Services definitions and ACLs.
-- Verify populated filter/sort/offset parity and allowed keys in a future approved fixture.
-- Repeat with a populated human result to exercise timestamp redaction.
