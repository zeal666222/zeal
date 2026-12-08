-- REVIEW ONLY. Requires a separately approved disposable fixture and SQL session.
-- Run with stop-on-error. All writes and temporary DDL roll back.
--
-- Run separately after each fixture's approved installation:
-- fresh: start with a compatible table and no public birth-profile RPCs.
-- existing_modern: start with the compatible getter and modern writer.
-- existing_with_legacy: also install the reviewed nine-argument definition.
-- Capture rollback text before install independently in each fixture. Inspect
-- the selected pre-state and do not replay full historical migrations.
-- Run the catalog report after install and repeat the forward migration. Check
-- stable OIDs, definition fingerprints, ACLs and table metadata on the repeat.
-- Run this suite after each installation. Rehearse the captured rollback on
-- the disposable fixture separately: verify RPC absence for fresh, or compare
-- definitions, owners, settings and effective ACLs with the captured pre-state
-- for existing modes. Reinstall protection before exposing any fixture API.
-- Also verify partial/unknown inventories and changed/dependent rollback
-- targets are rejected atomically on separate disposable fixture runs.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5s';
SET LOCAL search_path = pg_catalog;

-- Select the expected fixture before running. The two nonlegacy modes share
-- the post-install inventory. Their capture and rollback checks distinguish them.
SET LOCAL zeal.birth_profile_test_mode = 'fresh';

DO $fixture_guard$
DECLARE
  v_mode text := current_setting('zeal.birth_profile_test_mode');
  v_app_user oid := 'public."User"'::regclass;
  v_get oid := to_regprocedure('public.get_birth_profile(uuid)');
  v_modern oid := to_regprocedure('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text,text)');
  v_legacy oid := to_regprocedure('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text)');
BEGIN
  IF current_user <> 'postgres' OR v_mode NOT IN ('fresh', 'existing_modern', 'existing_with_legacy')
     OR v_get IS NULL OR v_modern IS NULL
     OR (v_legacy IS NOT NULL) IS DISTINCT FROM (v_mode = 'existing_with_legacy')
     OR EXISTS (
       SELECT 1 FROM pg_proc AS p
       WHERE p.pronamespace = 'public'::regnamespace
         AND p.proname IN ('get_birth_profile', 'upsert_birth_profile')
         AND (NOT (p.oid = ANY(array_remove(ARRAY[v_get, v_modern, v_legacy], NULL)))
              OR p.proowner <> 'postgres'::regrole OR NOT p.prosecdef
              OR p.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']
              OR has_function_privilege('anon', p.oid, 'EXECUTE')
              OR NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
              OR has_function_privilege('service_role', p.oid, 'EXECUTE') IS DISTINCT FROM (p.oid = v_get)
              OR EXISTS (
                SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS a
                WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
              ))
     )
  THEN
    RAISE EXCEPTION 'Unexpected fixture inventory, owner, execution settings or grants';
  END IF;

  -- Tracked stage-1 User requires explicit id and email. Extra NOT NULL
  -- fields have defaults, and there is no outgoing User FK in that baseline.
  -- If the approved fixture differs, use separately prepared synthetic users.
  IF EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = v_app_user AND attnum > 0 AND NOT attisdropped
      AND attnotnull AND NOT atthasdef AND attidentity = '' AND attgenerated = ''
      AND attname NOT IN ('id', 'email')
  ) OR EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid = v_app_user AND contype = 'f'
  ) THEN
    RAISE EXCEPTION 'Synthetic User inserts need review against this fixture schema';
  END IF;
END;
$fixture_guard$;

INSERT INTO public."User" (id, email) VALUES
  ('9b2a0000-0000-4000-8000-000000000001', 'birth-own-9b2a@example.test'),
  ('9b2a0000-0000-4000-8000-000000000002', 'birth-other-9b2a@example.test'),
  ('9b2a0000-0000-4000-8000-000000000003', 'birth-missing-9b2a@example.test');

INSERT INTO public."BirthProfile" ("userId", "fullName", "timezone") VALUES
  ('9b2a0000-0000-4000-8000-000000000001', 'Synthetic Own', 'UTC'),
  ('9b2a0000-0000-4000-8000-000000000002', 'Synthetic Other', 'UTC');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '', true),
       set_config('request.jwt.claims', '{"sub":"9b2a0000-0000-4000-8000-000000000001","role":"authenticated"}', true);

DO $owner$
DECLARE
  v_own constant uuid := '9b2a0000-0000-4000-8000-000000000001';
  v_other constant uuid := '9b2a0000-0000-4000-8000-000000000002';
  v_absent constant uuid := '9b2a0000-0000-4000-8000-000000000003';
  v_result jsonb;
  v_sql text;
BEGIN
  IF auth.uid() IS DISTINCT FROM v_own THEN
    RAISE EXCEPTION 'Synthetic auth fixture did not establish identity';
  END IF;

  v_result := public.get_birth_profile(v_own);
  IF (v_result -> 'success') IS DISTINCT FROM 'true'::jsonb
     OR (v_result #>> '{profile,userId}') IS DISTINCT FROM v_own::text
     OR (v_result #>> '{profile,timezone}') IS DISTINCT FROM 'UTC'
     OR NOT coalesce((v_result -> 'profile') ?& ARRAY[
       'id', 'userId', 'fullName', 'dateOfBirth', 'timeOfBirth', 'placeOfBirth',
       'latitude', 'longitude', 'timezone', 'gender', 'primaryConcern', 'createdAt', 'updatedAt'
     ], false) THEN
    RAISE EXCEPTION 'Own profile shape or timezone mismatch';
  END IF;

  v_result := public.upsert_birth_profile(
    p_user_id => v_own, p_full_name => 'Synthetic Updated',
    p_date_of_birth => date '2000-01-01', p_time_of_birth => time '09:15',
    p_place_of_birth => 'Synthetic City', p_latitude => 10.0, p_longitude => 20.0,
    p_timezone => 'Asia/Kolkata', p_gender => NULL, p_primary_concern => 'Synthetic Concern'
  );
  IF (v_result -> 'success') IS DISTINCT FROM 'true'::jsonb
     OR (v_result #>> '{profile,fullName}') IS DISTINCT FROM 'Synthetic Updated'
     OR (v_result #>> '{profile,timezone}') IS DISTINCT FROM 'Asia/Kolkata' THEN
    RAISE EXCEPTION 'Timezone-aware update or returned profile mismatch';
  END IF;

  v_result := public.upsert_birth_profile(
    p_user_id => v_own, p_full_name => 'Synthetic Null Timezone', p_timezone => NULL
  );
  IF (v_result #>> '{profile,fullName}') IS DISTINCT FROM 'Synthetic Null Timezone'
     OR (v_result #>> '{profile,timezone}') IS DISTINCT FROM 'Asia/Kolkata'
     OR (public.get_birth_profile(v_own) #>> '{profile,timezone}') IS DISTINCT FROM 'Asia/Kolkata' THEN
    RAISE EXCEPTION 'Explicit null timezone did not preserve the existing value';
  END IF;

  IF public.upsert_birth_profile(p_user_id => NULL, p_timezone => NULL)
     IS DISTINCT FROM '{"success": false, "error": "User ID required"}'::jsonb THEN
    RAISE EXCEPTION 'Missing write target response changed';
  END IF;

  FOREACH v_sql IN ARRAY ARRAY[
    format('SELECT public.get_birth_profile(%L::uuid)', v_other),
    format('SELECT public.get_birth_profile(%L::uuid)', v_absent),
    'SELECT public.get_birth_profile(NULL::uuid)',
    format('SELECT public.upsert_birth_profile(p_user_id => %L::uuid, p_full_name => ''Rejected'', p_timezone => NULL)', v_other),
    format('SELECT public.upsert_birth_profile(p_user_id => %L::uuid, p_full_name => ''Rejected'', p_timezone => NULL)', v_absent)
  ] LOOP
    BEGIN
      EXECUTE v_sql;
      RAISE EXCEPTION 'Unauthorized RPC unexpectedly succeeded';
    EXCEPTION WHEN insufficient_privilege THEN
      IF SQLERRM <> 'Birth profile access denied' THEN RAISE; END IF;
    END;
  END LOOP;

  BEGIN
    PERFORM 1 FROM public."BirthProfile" WHERE "userId" = v_own;
    RAISE EXCEPTION 'Authenticated direct table access unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$owner$;

-- Changing only the claims role does not enable the privileged branch.
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
DO $missing_identity$
BEGIN
  IF auth.uid() IS NOT NULL THEN RAISE EXCEPTION 'Identity was not cleared'; END IF;
  BEGIN
    PERFORM public.get_birth_profile('9b2a0000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'Missing identity unexpectedly authorized';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'Birth profile access denied' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.upsert_birth_profile(p_user_id => '9b2a0000-0000-4000-8000-000000000001', p_timezone => NULL);
    RAISE EXCEPTION 'Missing identity unexpectedly authorized to write';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'Birth profile access denied' THEN RAISE; END IF;
  END;
END;
$missing_identity$;

SELECT set_config('request.jwt.claims', '{"sub":"not-a-uuid","role":"authenticated"}', true);
DO $invalid_identity$
BEGIN
  BEGIN
    PERFORM public.get_birth_profile('9b2a0000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'Malformed identity unexpectedly authorized';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'Birth profile access denied' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.upsert_birth_profile(p_user_id => '9b2a0000-0000-4000-8000-000000000001', p_timezone => NULL);
    RAISE EXCEPTION 'Malformed identity unexpectedly authorized to write';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM <> 'Birth profile access denied' THEN RAISE; END IF;
  END;
END;
$invalid_identity$;

SELECT set_config('request.jwt.claims', '{"sub":"9b2a0000-0000-4000-8000-000000000003","role":"authenticated"}', true);
DO $missing_profile$
DECLARE
  v_absent constant uuid := '9b2a0000-0000-4000-8000-000000000003';
BEGIN
  IF public.get_birth_profile(v_absent) IS DISTINCT FROM
     '{"success": false, "error": "Profile not found"}'::jsonb THEN
    RAISE EXCEPTION 'Authorized missing profile shape changed';
  END IF;
  IF (public.upsert_birth_profile(p_user_id => v_absent, p_full_name => 'Synthetic Created',
       p_timezone => NULL) #>> '{profile,userId}') IS DISTINCT FROM v_absent::text THEN
    RAISE EXCEPTION 'Initial profile creation failed';
  END IF;
  IF (public.get_birth_profile(v_absent) #> '{profile,timezone}') IS DISTINCT FROM 'null'::jsonb THEN
    RAISE EXCEPTION 'Initial null timezone mismatch';
  END IF;
END;
$missing_profile$;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{}', true);
DO $anon$
BEGIN
  BEGIN
    PERFORM public.get_birth_profile('9b2a0000-0000-4000-8000-000000000001');
    RAISE EXCEPTION 'Anonymous get RPC unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.upsert_birth_profile(p_user_id => '9b2a0000-0000-4000-8000-000000000001', p_timezone => NULL);
    RAISE EXCEPTION 'Anonymous write RPC unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$anon$;

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
DO $internal$
DECLARE
  v_other constant uuid := '9b2a0000-0000-4000-8000-000000000002';
BEGIN
  IF (public.get_birth_profile(v_other) #>> '{profile,fullName}') IS DISTINCT FROM 'Synthetic Other' THEN
    RAISE EXCEPTION 'Internal read failed or denied write changed the other profile';
  END IF;
  BEGIN
    PERFORM public.upsert_birth_profile(p_user_id => v_other, p_timezone => NULL);
    RAISE EXCEPTION 'Service-role write RPC unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$internal$;

RESET ROLE;

-- Isolate the optional legacy overload. The modern overload's defaults can
-- make calls without p_timezone ambiguous. This rename is local to this
-- rollback-only transaction and is not part of installation.
DO $isolate_legacy$
BEGIN
  IF to_regprocedure('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text)') IS NOT NULL THEN
    ALTER FUNCTION public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text,text)
      RENAME TO upsert_birth_profile_9b2a_test_modern;
  END IF;
END;
$isolate_legacy$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"9b2a0000-0000-4000-8000-000000000001","role":"authenticated"}', true);
DO $legacy$
DECLARE
  v_own constant uuid := '9b2a0000-0000-4000-8000-000000000001';
  v_other constant uuid := '9b2a0000-0000-4000-8000-000000000002';
  v_result jsonb;
BEGIN
  IF to_regprocedure('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text)') IS NOT NULL THEN
    v_result := public.upsert_birth_profile(p_user_id => v_own, p_full_name => 'Synthetic Legacy');
    IF (v_result #>> '{profile,fullName}') IS DISTINCT FROM 'Synthetic Legacy'
       OR (v_result #>> '{profile,dateOfBirth}') IS DISTINCT FROM '2000-01-01'
       OR (public.get_birth_profile(v_own) #>> '{profile,timezone}') IS DISTINCT FROM 'Asia/Kolkata' THEN
      RAISE EXCEPTION 'Legacy write did not preserve existing birth date and timezone';
    END IF;
    BEGIN
      PERFORM public.upsert_birth_profile(p_user_id => v_other, p_full_name => 'Rejected');
      RAISE EXCEPTION 'Legacy cross-account write unexpectedly succeeded';
    EXCEPTION WHEN insufficient_privilege THEN
      IF SQLERRM <> 'Birth profile access denied' THEN RAISE; END IF;
    END;
  END IF;
END;
$legacy$;
RESET ROLE;
ROLLBACK;
