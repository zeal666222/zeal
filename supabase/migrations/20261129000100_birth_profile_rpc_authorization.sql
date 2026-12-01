-- REVIEW ONLY. Phase 9B.2B.2 revision. No database access or execution.
-- Apply only after separate approval and review of the pre-install catalog and
-- rollback snapshot. Supports a compatible table with no RPCs, or the known
-- getter and modern writer with an optional compatible legacy writer.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5s';
SET LOCAL search_path = pg_catalog;

DO $preflight$
DECLARE
  v_get oid := to_regprocedure('public.get_birth_profile(uuid)');
  v_write oid := to_regprocedure('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text,text)');
  v_legacy oid := to_regprocedure('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text)');
  v_table oid := to_regclass('public."BirthProfile"');
  v_user_table oid := to_regclass('public."User"');
  v_uid_function oid := to_regprocedure('auth.uid()');
  v_user_id smallint;
  v_parent_id smallint;
  v_conflict_indexes integer;
  v_immediate_indexes integer;
BEGIN
  IF current_user <> 'postgres' OR v_table IS NULL OR v_user_table IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = v_uid_function
                      AND prokind = 'f' AND prorettype = 'uuid'::regtype
                      AND NOT proretset)
     OR NOT EXISTS (SELECT 1 FROM pg_class
                    WHERE oid = v_table AND relowner = 'postgres'::regrole
                      AND relkind = 'r' AND relrowsecurity AND NOT relforcerowsecurity)
     OR (SELECT count(*) FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role')) <> 3
  THEN
    RAISE EXCEPTION 'Unexpected birth-profile baseline or migration role';
  END IF;

  -- The writer omits id and supplies all other known fields explicitly.
  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('id', 'uuid'::regtype, true), ('userId', 'uuid'::regtype, true),
      ('fullName', 'text'::regtype, true), ('dateOfBirth', 'date'::regtype, false),
      ('timeOfBirth', 'time'::regtype, false), ('placeOfBirth', 'text'::regtype, true),
      ('latitude', 'double precision'::regtype, false), ('longitude', 'double precision'::regtype, false),
      ('timezone', 'text'::regtype, false), ('gender', 'text'::regtype, false),
      ('primaryConcern', 'text'::regtype, true), ('createdAt', 'timestamptz'::regtype, true),
      ('updatedAt', 'timestamptz'::regtype, true)
    ) AS expected(name, data_type, required)
    LEFT JOIN pg_attribute AS a ON a.attrelid = v_table AND a.attnum > 0
      AND NOT a.attisdropped AND a.attname = expected.name
    LEFT JOIN pg_attrdef AS d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE a.attnum IS NULL OR a.atttypid <> expected.data_type
       OR a.atttypmod <> -1 OR a.attnotnull <> expected.required
       OR a.attgenerated <> '' OR a.attidentity <> ''
       OR (expected.name = 'id' AND (
            d.oid IS NULL OR pg_get_expr(d.adbin, d.adrelid)
              NOT IN ('gen_random_uuid()', 'extensions.gen_random_uuid()')
       ))
  ) OR EXISTS (
    SELECT 1 FROM pg_attribute AS a
    WHERE a.attrelid = v_table AND a.attnum > 0 AND NOT a.attisdropped
      AND a.attnotnull AND NOT a.atthasdef AND a.attidentity = '' AND a.attgenerated = ''
      AND a.attname NOT IN ('id', 'userId', 'fullName', 'placeOfBirth', 'primaryConcern', 'createdAt', 'updatedAt')
  ) THEN
    RAISE EXCEPTION 'BirthProfile columns differ from the supported contract';
  END IF;

  SELECT attnum INTO v_user_id FROM pg_attribute
    WHERE attrelid = v_table AND attname = 'userId' AND NOT attisdropped;
  SELECT attnum INTO v_parent_id FROM pg_attribute
    WHERE attrelid = v_user_table AND attname = 'id' AND atttypid = 'uuid'::regtype
      AND NOT attisdropped;

  SELECT count(*), count(*) FILTER (WHERE i.indimmediate AND i.indisready AND i.indislive)
    INTO v_conflict_indexes, v_immediate_indexes
    FROM pg_index AS i
    WHERE i.indrelid = v_table AND i.indisunique AND i.indisvalid
      AND i.indnkeyatts = 1 AND i.indkey[0] = v_user_id
      AND i.indpred IS NULL AND i.indexprs IS NULL;
  IF v_immediate_indexes = 0 OR v_conflict_indexes <> v_immediate_indexes THEN
    RAISE EXCEPTION 'BirthProfile needs a usable immediate unique userId index for upsert';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint AS c
    WHERE c.conrelid = v_table AND c.contype = 'f' AND c.convalidated
      AND c.conkey = ARRAY[v_user_id] AND c.confrelid = v_user_table
      AND c.confkey = ARRAY[v_parent_id]
  ) THEN
    RAISE EXCEPTION 'BirthProfile needs a validated userId foreign key to public.User(id)';
  END IF;

  IF (v_get IS NULL) <> (v_write IS NULL) OR (v_get IS NULL AND v_legacy IS NOT NULL)
     OR EXISTS (
       SELECT 1 FROM pg_proc AS p
       WHERE p.pronamespace = 'public'::regnamespace
         AND p.proname IN ('get_birth_profile', 'upsert_birth_profile')
         AND (NOT (p.oid = ANY(array_remove(ARRAY[v_get, v_write, v_legacy], NULL)))
              OR p.proowner <> 'postgres'::regrole OR p.prorettype <> 'jsonb'::regtype
              OR p.prokind <> 'f' OR p.proretset OR NOT p.prosecdef
              OR p.prolang <> (SELECT oid FROM pg_language WHERE lanname = 'plpgsql')
              OR p.proargmodes IS NOT NULL OR p.provariadic <> 0
              OR p.proargnames IS DISTINCT FROM CASE
                WHEN p.oid = v_get THEN ARRAY['p_user_id']
                WHEN p.oid = v_write THEN ARRAY[
                  'p_user_id', 'p_full_name', 'p_date_of_birth', 'p_time_of_birth', 'p_place_of_birth',
                  'p_latitude', 'p_longitude', 'p_timezone', 'p_gender', 'p_primary_concern']
                ELSE ARRAY[
                  'p_user_id', 'p_full_name', 'p_date_of_birth', 'p_time_of_birth', 'p_place_of_birth',
                  'p_latitude', 'p_longitude', 'p_gender', 'p_primary_concern']
              END
              OR p.pronargdefaults <> p.pronargs - 1
              OR (p.oid <> v_get AND pg_get_expr(p.proargdefaults, 0)
                   IS DISTINCT FROM concat(
                     quote_literal(''), '::text, NULL::date, NULL::time without time zone, ',
                     quote_literal(''), '::text, NULL::double precision, NULL::double precision, ',
                     CASE WHEN p.oid = v_write THEN 'NULL::text, ' ELSE '' END,
                     'NULL::text, ', quote_literal(''), '::text'
                   )))
     )
  THEN
    RAISE EXCEPTION 'Unexpected or partial birth-profile RPC inventory or RPC contract';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_roles AS r
    WHERE r.rolname IN ('anon', 'authenticated')
      AND (r.rolsuper OR r.rolbypassrls
           OR pg_has_role(r.oid, 'service_role'::regrole, 'MEMBER')
           OR pg_has_role(r.oid, 'postgres'::regrole, 'MEMBER')
           OR has_any_column_privilege(r.oid, v_table, 'SELECT, INSERT, UPDATE, REFERENCES')
           OR has_table_privilege(r.oid, v_table, 'DELETE, TRUNCATE, TRIGGER'))
  ) THEN
    RAISE EXCEPTION 'Unexpected direct table privileges or client role membership';
  END IF;

  PERFORM set_config('zeal.birth_profile_install_mode', CASE
    WHEN v_get IS NULL THEN 'fresh'
    WHEN v_legacy IS NULL THEN 'existing_modern'
    ELSE 'existing_with_legacy'
  END, true);
  RAISE NOTICE 'Birth profile RPC installation mode: %',
    current_setting('zeal.birth_profile_install_mode');
END;
$preflight$;

-- Fresh mode uses CREATE so a concurrent installation cannot be silently replaced.
DO $required$
DECLARE
  v_create text := CASE WHEN current_setting('zeal.birth_profile_install_mode') = 'fresh'
    THEN 'CREATE ' ELSE 'CREATE OR REPLACE ' END;
BEGIN
  EXECUTE v_create || $ddl$
FUNCTION public.get_birth_profile(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_profile RECORD;
  v_uid uuid;
  v_role text := current_setting('role', true);
BEGIN
  -- PostgREST sets the selected database role. SECURITY DEFINER changes
  -- current_user to the owner, so check the role setting instead of it or
  -- a role string supplied in JWT claims.
  IF v_role = 'service_role' THEN
    IF p_user_id IS NULL THEN
      RAISE EXCEPTION 'Birth profile access denied' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF v_role IS DISTINCT FROM 'authenticated' THEN
      RAISE EXCEPTION 'Birth profile access denied' USING ERRCODE = '42501';
    END IF;
    BEGIN
      v_uid := auth.uid();
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Birth profile access denied' USING ERRCODE = '42501';
    END;
    IF v_uid IS NULL THEN
      RAISE EXCEPTION 'Birth profile access denied' USING ERRCODE = '42501';
    END IF;
    IF v_uid IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'Birth profile access denied' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT "id", "userId", "fullName", "dateOfBirth", "timeOfBirth",
         "placeOfBirth", "latitude", "longitude", "timezone", "gender",
         "primaryConcern", "createdAt", "updatedAt"
  INTO v_profile
  FROM "public"."BirthProfile"
  WHERE "userId" = p_user_id;

  IF v_profile IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Profile not found');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'userId', v_profile."userId",
      'fullName', v_profile."fullName",
      'dateOfBirth', v_profile."dateOfBirth",
      'timeOfBirth', v_profile."timeOfBirth",
      'placeOfBirth', v_profile."placeOfBirth",
      'latitude', v_profile."latitude",
      'longitude', v_profile."longitude",
      'timezone', v_profile."timezone",
      'gender', v_profile."gender",
      'primaryConcern', v_profile."primaryConcern",
      'createdAt', v_profile."createdAt",
      'updatedAt', v_profile."updatedAt"
    )
  );
END;
$function$;
$ddl$;

  EXECUTE v_create || $ddl$
FUNCTION public.upsert_birth_profile(
  p_user_id       UUID,
  p_full_name     TEXT DEFAULT '',
  p_date_of_birth DATE DEFAULT NULL,
  p_time_of_birth TIME DEFAULT NULL,
  p_place_of_birth TEXT DEFAULT '',
  p_latitude      DOUBLE PRECISION DEFAULT NULL,
  p_longitude     DOUBLE PRECISION DEFAULT NULL,
  p_timezone      TEXT DEFAULT NULL,
  p_gender        TEXT DEFAULT NULL,
  p_primary_concern TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_profile RECORD;
  v_uid uuid;
  v_role text := current_setting('role', true);
BEGIN
  IF v_role IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION 'Birth profile access denied' USING ERRCODE = '42501';
  END IF;
  BEGIN
    v_uid := auth.uid();
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'Birth profile access denied' USING ERRCODE = '42501';
  END;
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Birth profile access denied' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User ID required');
  END IF;
  IF v_uid IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Birth profile access denied' USING ERRCODE = '42501';
  END IF;

  INSERT INTO "public"."BirthProfile" (
    "userId", "fullName", "dateOfBirth", "timeOfBirth",
    "placeOfBirth", "latitude", "longitude", "timezone", "gender",
    "primaryConcern", "createdAt", "updatedAt"
  ) VALUES (
    p_user_id, p_full_name, p_date_of_birth, p_time_of_birth,
    p_place_of_birth, p_latitude, p_longitude, p_timezone, p_gender,
    p_primary_concern, now(), now()
  )
  ON CONFLICT ("userId") DO UPDATE SET
    "fullName"       = COALESCE(NULLIF(p_full_name, ''), "public"."BirthProfile"."fullName"),
    "dateOfBirth"    = COALESCE(p_date_of_birth, "public"."BirthProfile"."dateOfBirth"),
    "timeOfBirth"    = COALESCE(p_time_of_birth, "public"."BirthProfile"."timeOfBirth"),
    "placeOfBirth"   = COALESCE(NULLIF(p_place_of_birth, ''), "public"."BirthProfile"."placeOfBirth"),
    "latitude"       = COALESCE(p_latitude, "public"."BirthProfile"."latitude"),
    "longitude"      = COALESCE(p_longitude, "public"."BirthProfile"."longitude"),
    "timezone"       = COALESCE(p_timezone, "public"."BirthProfile"."timezone"),
    "gender"         = COALESCE(p_gender, "public"."BirthProfile"."gender"),
    "primaryConcern" = COALESCE(NULLIF(p_primary_concern, ''), "public"."BirthProfile"."primaryConcern"),
    "updatedAt"      = now();

  SELECT "id", "userId", "fullName", "dateOfBirth", "timeOfBirth",
         "placeOfBirth", "latitude", "longitude", "timezone", "gender",
         "primaryConcern", "createdAt", "updatedAt"
  INTO v_profile
  FROM "public"."BirthProfile"
  WHERE "userId" = p_user_id;

  RETURN jsonb_build_object(
    'success', true,
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'userId', v_profile."userId",
      'fullName', v_profile."fullName",
      'dateOfBirth', v_profile."dateOfBirth",
      'timeOfBirth', v_profile."timeOfBirth",
      'placeOfBirth', v_profile."placeOfBirth",
      'latitude', v_profile."latitude",
      'longitude', v_profile."longitude",
      'timezone', v_profile."timezone",
      'gender', v_profile."gender",
      'primaryConcern', v_profile."primaryConcern",
      'createdAt', v_profile."createdAt",
      'updatedAt', v_profile."updatedAt"
    )
  );
END;
$function$;
$ddl$;
END;
$required$;

-- Preserve the legacy signature only if already installed.
DO $legacy$
BEGIN
  IF current_setting('zeal.birth_profile_install_mode') = 'existing_with_legacy' THEN
    EXECUTE $ddl$
CREATE OR REPLACE FUNCTION public.upsert_birth_profile(
  p_user_id       UUID,
  p_full_name     TEXT DEFAULT '',
  p_date_of_birth DATE DEFAULT NULL,
  p_time_of_birth TIME DEFAULT NULL,
  p_place_of_birth TEXT DEFAULT '',
  p_latitude      DOUBLE PRECISION DEFAULT NULL,
  p_longitude     DOUBLE PRECISION DEFAULT NULL,
  p_gender        TEXT DEFAULT NULL,
  p_primary_concern TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_profile RECORD;
  v_uid uuid;
  v_role text := current_setting('role', true);
BEGIN
  IF v_role IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION 'Birth profile access denied' USING ERRCODE = '42501';
  END IF;
  BEGIN
    v_uid := auth.uid();
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'Birth profile access denied' USING ERRCODE = '42501';
  END;
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Birth profile access denied' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User ID required');
  END IF;
  IF v_uid IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION 'Birth profile access denied' USING ERRCODE = '42501';
  END IF;

  INSERT INTO "public"."BirthProfile" (
    "userId", "fullName", "dateOfBirth", "timeOfBirth",
    "placeOfBirth", "latitude", "longitude", "gender",
    "primaryConcern", "createdAt", "updatedAt"
  ) VALUES (
    p_user_id, p_full_name, p_date_of_birth, p_time_of_birth,
    p_place_of_birth, p_latitude, p_longitude, p_gender,
    p_primary_concern, now(), now()
  )
  ON CONFLICT ("userId") DO UPDATE SET
    "fullName"       = COALESCE(NULLIF(p_full_name, ''), "public"."BirthProfile"."fullName"),
    "dateOfBirth"    = COALESCE(p_date_of_birth, "public"."BirthProfile"."dateOfBirth"),
    "timeOfBirth"    = COALESCE(p_time_of_birth, "public"."BirthProfile"."timeOfBirth"),
    "placeOfBirth"   = COALESCE(NULLIF(p_place_of_birth, ''), "public"."BirthProfile"."placeOfBirth"),
    "latitude"       = COALESCE(p_latitude, "public"."BirthProfile"."latitude"),
    "longitude"      = COALESCE(p_longitude, "public"."BirthProfile"."longitude"),
    "gender"         = COALESCE(p_gender, "public"."BirthProfile"."gender"),
    "primaryConcern" = COALESCE(NULLIF(p_primary_concern, ''), "public"."BirthProfile"."primaryConcern"),
    "updatedAt"      = now();

  SELECT "id", "userId", "fullName", "dateOfBirth", "timeOfBirth",
         "placeOfBirth", "latitude", "longitude", "gender",
         "primaryConcern", "createdAt", "updatedAt"
  INTO v_profile
  FROM "public"."BirthProfile"
  WHERE "userId" = p_user_id;

  RETURN jsonb_build_object(
    'success', true,
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'userId', v_profile."userId",
      'fullName', v_profile."fullName",
      'dateOfBirth', v_profile."dateOfBirth",
      'timeOfBirth', v_profile."timeOfBirth",
      'placeOfBirth', v_profile."placeOfBirth",
      'latitude', v_profile."latitude",
      'longitude', v_profile."longitude",
      'gender', v_profile."gender",
      'primaryConcern', v_profile."primaryConcern",
      'createdAt', v_profile."createdAt",
      'updatedAt', v_profile."updatedAt"
    )
  );
END;
$function$;
$ddl$;
  END IF;
END;
$legacy$;

DO $grants$
DECLARE
  v_function regprocedure;
  v_get oid := to_regprocedure('public.get_birth_profile(uuid)');
  v_write oid := to_regprocedure('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text,text)');
  v_legacy oid := to_regprocedure('public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text)');
BEGIN
  IF v_get IS NULL OR v_write IS NULL
     OR (v_legacy IS NOT NULL) IS DISTINCT FROM
        (current_setting('zeal.birth_profile_install_mode') = 'existing_with_legacy')
     OR EXISTS (
       SELECT 1 FROM pg_proc AS p
       WHERE p.pronamespace = 'public'::regnamespace
         AND p.proname IN ('get_birth_profile', 'upsert_birth_profile')
         AND NOT (p.oid = ANY(array_remove(ARRAY[v_get, v_write, v_legacy], NULL)))
     )
  THEN
    RAISE EXCEPTION 'Birth-profile RPC inventory changed during installation';
  END IF;

  -- Check the actual ACL after CREATE, including any project default grants.
  -- Unrecognized defaults abort the transaction before any function is exposed.
  IF EXISTS (
    SELECT 1 FROM pg_proc AS p
    CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS a
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('get_birth_profile', 'upsert_birth_profile')
      AND (a.grantor <> p.proowner
           OR (a.grantee <> p.proowner AND a.is_grantable)
           OR a.grantee NOT IN (0, p.proowner, 'anon'::regrole, 'authenticated'::regrole, 'service_role'::regrole))
  ) THEN
    RAISE EXCEPTION 'Unhandled birth-profile grants; review the catalog snapshot';
  END IF;

  FOR v_function IN
    SELECT p.oid::regprocedure FROM pg_proc AS p
    WHERE p.oid IN (v_get, v_write, v_legacy)
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', v_function);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_function);
  END LOOP;

  -- Only fetchBirthProfile's existing server-side seed read needs this grant.
  GRANT EXECUTE ON FUNCTION public.get_birth_profile(uuid) TO service_role;

  IF EXISTS (
    SELECT 1 FROM pg_proc AS p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('get_birth_profile', 'upsert_birth_profile')
      AND (p.proowner <> 'postgres'::regrole
           OR has_function_privilege('anon', p.oid, 'EXECUTE')
           OR EXISTS (
             SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS a
             WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
           )
           OR NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
           OR has_function_privilege('service_role', p.oid, 'EXECUTE')
                IS DISTINCT FROM (p.proname = 'get_birth_profile'))
  ) THEN
    RAISE EXCEPTION 'Unexpected effective birth-profile EXECUTE permissions';
  END IF;
END;
$grants$;

NOTIFY pgrst, 'reload schema';
COMMIT;
