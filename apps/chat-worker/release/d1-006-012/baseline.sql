-- Insert-only ledger reconciliation. A zero-row result is a stop condition.
WITH expected_columns(table_name, column_name, column_type, required, primary_key) AS (
  VALUES
    ('conversation', 'user_id', 'TEXT', 0, 0),
    ('conversation', 'ai_consultant_id', 'TEXT', 0, 0),
    ('ai_consultant', 'gender', 'TEXT', 0, 0),
    ('ai_consultant', 'religion', 'TEXT', 1, 0),
    ('ai_consultant', 'lineage', 'TEXT', 1, 0),
    ('ai_consultant', 'native_language', 'TEXT', 1, 0),
    ('seeker_profile', 'user_id', 'TEXT', 0, 1),
    ('seeker_profile', 'name', 'TEXT', 0, 0),
    ('seeker_profile', 'dob', 'TEXT', 0, 0),
    ('seeker_profile', 'tob', 'TEXT', 0, 0),
    ('seeker_profile', 'pob', 'TEXT', 0, 0),
    ('seeker_profile', 'latitude', 'REAL', 0, 0),
    ('seeker_profile', 'longitude', 'REAL', 0, 0),
    ('seeker_profile', 'gender', 'TEXT', 0, 0),
    ('seeker_profile', 'concern', 'TEXT', 0, 0),
    ('seeker_profile', 'chart_summary', 'TEXT', 0, 0),
    ('seeker_profile', 'chart_key', 'TEXT', 0, 0),
    ('seeker_profile', 'created_at', 'TEXT', 0, 0),
    ('seeker_profile', 'updated_at', 'TEXT', 0, 0),
    ('seeker_profile', 'timezone', 'TEXT', 0, 0)
),
ownership_index AS (
  SELECT lower(replace(replace(replace(replace(replace(replace(replace(
    sql, ' ', ''), char(9), ''), char(10), ''), char(13), ''), '"', ''), '(', ''), ')', '')) AS ddl
  FROM sqlite_schema WHERE type = 'index' AND name = 'conv_ai_unique' AND tbl_name = 'conversation'
),
eligible AS MATERIALIZED (
  SELECT 1
  WHERE (SELECT count(*) FROM d1_migrations) = 1
    AND EXISTS (SELECT 1 FROM d1_migrations WHERE name = '001_schema.sql')
    AND NOT EXISTS (
      SELECT 1 FROM expected_columns e
      WHERE NOT EXISTS (
        SELECT 1 FROM pragma_table_info(e.table_name) p
        WHERE p.name = e.column_name AND upper(p.type) = e.column_type
          AND p."notnull" = e.required AND p.pk = e.primary_key
          AND (e.required = 0 OR p.dflt_value = quote(''))
          AND (e.column_name NOT IN ('created_at', 'updated_at')
            OR replace(lower(p.dflt_value), ' ', '') = 'datetime(''now'')')
      )
    )
    AND EXISTS (
      SELECT 1 FROM pragma_index_list('conversation')
      WHERE name = 'conv_ai_unique' AND "unique" = 1 AND partial = 1
    )
    AND (SELECT ddl FROM ownership_index) IN (
      'createuniqueindexconv_ai_uniqueonconversationuser_id,ai_consultant_idwhereai_consultant_idisnotnull',
      'createuniqueindexifnotexistsconv_ai_uniqueonconversationuser_id,ai_consultant_idwhereai_consultant_idisnotnull'
    )
    AND EXISTS (
      SELECT 1 FROM pragma_index_list('conversation')
      WHERE name = 'conv_ai_user' AND "unique" = 0 AND partial = 0
    )
    AND (SELECT count(*) FROM pragma_index_info('conv_ai_user')) = 1
    AND EXISTS (SELECT 1 FROM pragma_index_info('conv_ai_user') WHERE name = 'user_id' AND seqno = 0)
    AND NOT EXISTS (
      SELECT 1 FROM sqlite_schema WHERE name IN (
        'ai_chat_turn', 'idx_ai_chat_turn_conversation', 'seeker_profile_mirror_pending',
        'consultant_graph_revision', 'consultant_graph_active', 'consultant_graph_node',
        'consultant_graph_edge', 'chart_egress_approval', 'chart_egress_consent', 'chart_egress_scope'
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM pragma_table_info('seeker_profile')
      WHERE name IN ('revision', 'mirrored_revision', 'mirror_retry_at', 'consultant_consent', 'mirror_reconciled')
    )
),
historical(name) AS (
  VALUES ('002_ai_conversations.sql'), ('003_consultant_identity.sql'),
         ('004_seeker_timezone.sql'), ('005_consultant_gender.sql')
)
INSERT INTO d1_migrations (name)
SELECT historical.name FROM historical CROSS JOIN eligible ORDER BY historical.name
RETURNING name;
