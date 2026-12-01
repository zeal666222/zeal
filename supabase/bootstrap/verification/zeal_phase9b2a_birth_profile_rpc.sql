-- REVIEW ONLY. One JSON catalog report for separately approved SQL Editor use.
-- Compare against the forward preflight. No profile or account rows are read.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL search_path = pg_catalog;

WITH target AS (
  SELECT to_regclass('public."BirthProfile"') AS profile,
         to_regclass('public."User"') AS app_user,
         to_regprocedure('auth.uid()') AS uid_helper,
         to_regprocedure('public.get_birth_profile(uuid)') AS getter,
         to_regprocedure('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text,text)') AS modern,
         to_regprocedure('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text)') AS legacy,
         to_regrole('authenticator') AS authenticator
), rpc AS (
  SELECT p.oid, n.nspname AS schema_name, p.oid::regprocedure::text AS signature,
         p.proname AS function_name, pg_get_userbyid(p.proowner) AS owner,
         p.prokind AS kind, l.lanname AS language, p.prosecdef AS security_definer,
         p.proretset AS returns_set, p.provolatile AS volatility,
         p.proconfig AS settings, p.proacl AS stored_acl,
         pg_get_function_arguments(p.oid) AS arguments_with_defaults,
         pg_get_expr(p.proargdefaults, 0) AS default_expressions,
         pg_get_function_result(p.oid) AS result_type,
         md5(p.prosrc) AS body_md5,
         CASE WHEN p.prokind <> 'a' THEN md5(pg_get_functiondef(p.oid)) END AS definition_md5,
         has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
         has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute,
         (SELECT coalesce(jsonb_agg(jsonb_build_object(
                    'grantee', CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,
                    'grantor', pg_get_userbyid(a.grantor), 'privilege', a.privilege_type, 'grantable', a.is_grantable
                  ) ORDER BY a.grantee, a.grantor), '[]'::jsonb)
          FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS a) AS acl_entries
  FROM pg_proc AS p
  JOIN pg_namespace AS n ON n.oid = p.pronamespace
  JOIN pg_language AS l ON l.oid = p.prolang
  WHERE p.proname IN ('get_birth_profile', 'upsert_birth_profile')
), profile_table AS (
  SELECT pg_get_userbyid(c.relowner) AS owner, c.relkind AS relation_kind,
         c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls, c.relacl AS stored_acl
  FROM pg_class AS c CROSS JOIN target AS t WHERE c.oid = t.profile
), inspected_columns AS (
  SELECT a.attrelid::regclass::text AS relation, a.attnum AS position, a.attname AS name,
         format_type(a.atttypid, a.atttypmod) AS type, a.attnotnull AS not_null,
         pg_get_expr(d.adbin, d.adrelid) AS default_expression,
         a.attidentity AS identity_kind, a.attgenerated AS generated_kind,
         (SELECT coalesce(jsonb_agg(jsonb_build_object(
                    'role', r.rolname,
                    'select', has_column_privilege(r.oid, a.attrelid, a.attnum, 'SELECT'),
                    'insert', has_column_privilege(r.oid, a.attrelid, a.attnum, 'INSERT'),
                    'update', has_column_privilege(r.oid, a.attrelid, a.attnum, 'UPDATE'),
                    'references', has_column_privilege(r.oid, a.attrelid, a.attnum, 'REFERENCES')
                  ) ORDER BY r.rolname), '[]'::jsonb)
          FROM pg_roles AS r
          WHERE a.attrelid = t.profile AND r.rolname IN ('anon', 'authenticated', 'service_role')) AS effective_acl
  FROM pg_attribute AS a CROSS JOIN target AS t
  LEFT JOIN pg_attrdef AS d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
  WHERE a.attrelid IN (t.profile, t.app_user) AND a.attnum > 0 AND NOT a.attisdropped
), indexes AS (
  SELECT i.indexrelid::regclass::text AS name, pg_get_indexdef(i.indexrelid) AS definition,
         i.indisunique AS is_unique, i.indimmediate AS is_immediate, i.indisvalid AS valid,
         i.indisready AS ready, i.indislive AS live,
         i.indisunique AND i.indisvalid AND i.indnkeyatts = 1 AND i.indexprs IS NULL
           AND i.indpred IS NULL AND i.indkey[0] = a.attnum AS matches_user_id
  FROM pg_index AS i CROSS JOIN target AS t
  LEFT JOIN pg_attribute AS a ON a.attrelid = i.indrelid AND a.attname = 'userId' AND NOT a.attisdropped
  WHERE i.indrelid = t.profile
), constraints AS (
  SELECT c.conrelid::regclass::text AS relation, c.conname AS name, c.contype AS kind,
         pg_get_constraintdef(c.oid) AS definition, c.convalidated AS validated,
         c.condeferrable AS deferrable,
         c.conrelid = t.profile AND c.contype = 'f' AND c.confrelid = t.app_user
           AND c.conkey = ARRAY[child.attnum] AND c.confkey = ARRAY[parent.attnum]
           AND parent.atttypid = 'uuid'::regtype AS matches_user_id_fk
  FROM pg_constraint AS c CROSS JOIN target AS t
  LEFT JOIN pg_attribute AS child ON child.attrelid = t.profile
    AND child.attname = 'userId' AND NOT child.attisdropped
  LEFT JOIN pg_attribute AS parent ON parent.attrelid = t.app_user
    AND parent.attname = 'id' AND NOT parent.attisdropped
  WHERE c.conrelid IN (t.profile, t.app_user)
), roles AS (
  SELECT r.rolname AS role_name, r.rolsuper AS superuser, r.rolbypassrls AS bypass_rls,
         r.rolinherit AS inherits, r.rolcanlogin AS can_login,
         pg_has_role(r.oid, 'service_role'::regrole, 'MEMBER') AS service_member,
         pg_has_role(r.oid, 'postgres'::regrole, 'MEMBER') AS postgres_member,
         pg_has_role(t.authenticator::oid, r.oid, 'MEMBER') AS authenticator_member_of_role,
         has_schema_privilege(r.oid, 'public', 'USAGE') AS public_schema_usage,
         has_any_column_privilege(r.oid, t.profile, 'SELECT, INSERT, UPDATE, REFERENCES')
           OR has_table_privilege(r.oid, t.profile, 'DELETE, TRUNCATE, TRIGGER') AS has_direct_access,
         jsonb_build_object(
           'select', has_table_privilege(r.oid, t.profile, 'SELECT'),
           'insert', has_table_privilege(r.oid, t.profile, 'INSERT'),
           'update', has_table_privilege(r.oid, t.profile, 'UPDATE'),
           'delete', has_table_privilege(r.oid, t.profile, 'DELETE'),
           'truncate', has_table_privilege(r.oid, t.profile, 'TRUNCATE'),
           'references', has_table_privilege(r.oid, t.profile, 'REFERENCES'),
           'trigger', has_table_privilege(r.oid, t.profile, 'TRIGGER')
         ) AS effective_table_acl
  FROM pg_roles AS r CROSS JOIN target AS t
  WHERE r.rolname IN ('anon', 'authenticated', 'service_role', 'postgres', 'authenticator')
), policies AS (
  SELECT policyname AS name, permissive, roles, cmd, qual, with_check
  FROM pg_policies WHERE schemaname = 'public' AND tablename = 'BirthProfile'
)
SELECT jsonb_build_object(
  'session', jsonb_build_object('current_user', current_user, 'role_setting', current_setting('role', true)),
  'inventory_classification', CASE
    WHEN NOT EXISTS (SELECT 1 FROM rpc WHERE schema_name = 'public') THEN 'fresh_candidate'
    WHEN t.getter IS NOT NULL AND t.modern IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM rpc WHERE schema_name = 'public'
        AND NOT (oid = ANY(array_remove(ARRAY[t.getter::oid, t.modern::oid, t.legacy::oid], NULL))))
      THEN 'existing_candidate'
    ELSE 'unexpected_or_partial'
  END,
  'legacy_writer_present', t.legacy IS NOT NULL,
  'modern_writer_present', t.modern IS NOT NULL,
  'auth_uid', (SELECT jsonb_build_object('owner', pg_get_userbyid(p.proowner),
                   'result_type', pg_get_function_result(p.oid), 'returns_set', p.proretset,
                   'security_definer', p.prosecdef, 'settings', p.proconfig)
               FROM pg_proc AS p WHERE p.oid = t.uid_helper),
  'profile_table', (SELECT to_jsonb(profile_table) FROM profile_table),
  'roles', (SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.role_name), '[]'::jsonb) FROM roles AS r),
  'named_rpc_inventory', (SELECT coalesce(jsonb_agg(to_jsonb(r) - 'oid' ORDER BY r.signature), '[]'::jsonb) FROM rpc AS r),
  'columns', (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.relation, c.position), '[]'::jsonb) FROM inspected_columns AS c),
  'indexes', (SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY i.name), '[]'::jsonb) FROM indexes AS i),
  'constraints', (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.relation, c.name), '[]'::jsonb) FROM constraints AS c),
  'policies', (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.name), '[]'::jsonb) FROM policies AS p),
  'historical_full_access_policy_present', EXISTS (
    SELECT 1 FROM policies WHERE name = 'service_role_full_access_birth_profile'),
  'user_id_index_check', EXISTS (SELECT 1 FROM indexes WHERE matches_user_id AND is_immediate AND ready AND live)
    AND NOT EXISTS (SELECT 1 FROM indexes WHERE matches_user_id AND NOT (is_immediate AND ready AND live)),
  'validated_user_id_fk', EXISTS (SELECT 1 FROM constraints WHERE matches_user_id_fk AND validated),
  'timezone_text_nullable', EXISTS (
    SELECT 1 FROM inspected_columns AS c WHERE c.relation = t.profile::text
      AND c.name = 'timezone' AND c.type = 'text' AND NOT c.not_null),
  'client_table_bounds', (SELECT count(*) = 2 AND bool_and(
      NOT superuser AND NOT bypass_rls AND NOT service_member AND NOT postgres_member AND NOT has_direct_access)
    FROM roles WHERE role_name IN ('anon', 'authenticated')),
  'installer_default_function_acls', (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'schema', CASE WHEN d.defaclnamespace = 0 THEN 'global' ELSE 'public' END,
      'acl', d.defaclacl::text) ORDER BY d.defaclnamespace), '[]'::jsonb)
    FROM pg_default_acl AS d
    WHERE d.defaclrole = 'postgres'::regrole AND d.defaclobjtype = 'f'
      AND d.defaclnamespace IN (0, 'public'::regnamespace)
  )
) AS catalog_report
FROM target AS t;

ROLLBACK;
