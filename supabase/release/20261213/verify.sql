DO $$
DECLARE
  getter regprocedure := 'public.get_birth_profile(uuid)'::regprocedure;
  setter regprocedure := 'public.upsert_birth_profile(uuid,text,date,time,text,double precision,double precision,text,text,text)'::regprocedure;
  mirror regprocedure := 'public.mirror_chat_birth_profile(uuid,bigint,jsonb)'::regprocedure;
BEGIN
  IF (SELECT count(*) FROM zeal_training.consultant_graph_revision WHERE version = 'graph-v1') <> 3
     OR (SELECT count(*) FROM zeal_training.consultant_graph_revision WHERE version = 'graph-v2') <> 41
     OR (SELECT count(*) FROM zeal_training.consultant_graph_revision WHERE version = 'graph-v3') <> 44
     OR EXISTS (
       SELECT FROM zeal_training.consultant_graph_revision r
       LEFT JOIN public."AIConsultant" c ON c.id = r.consultant_id
       WHERE r.version = 'graph-v3' AND (c.id IS NULL OR NOT c."isActive")
     ) THEN
    RAISE EXCEPTION 'Graph release is incomplete or the active catalogue differs';
  END IF;
  IF has_function_privilege('anon', getter, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', getter, 'EXECUTE')
     OR NOT has_function_privilege('service_role', getter, 'EXECUTE')
     OR has_function_privilege('anon', setter, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', setter, 'EXECUTE')
     OR has_function_privilege('service_role', setter, 'EXECUTE')
     OR has_function_privilege('anon', mirror, 'EXECUTE')
     OR has_function_privilege('authenticated', mirror, 'EXECUTE')
     OR NOT has_function_privilege('service_role', mirror, 'EXECUTE')
     OR NOT has_table_privilege('service_role', 'public."BirthProfile"', 'SELECT')
     OR EXISTS (
       SELECT FROM (VALUES ('anon'), ('authenticated')) roles(role_name)
       WHERE has_any_column_privilege(role_name::name, 'public."BirthProfile"', 'SELECT,INSERT,UPDATE')
          OR has_table_privilege(role_name::name, 'public."BirthProfile"', 'DELETE,TRUNCATE')
     ) THEN
    RAISE EXCEPTION 'Birth profile grants differ from the reviewed production contract';
  END IF;
  IF NOT EXISTS (
    SELECT FROM pg_trigger WHERE tgrelid = 'public."BirthProfile"'::regclass
      AND tgname = 'guard_d1_birth_profile' AND tgenabled = 'O'
  ) OR (SELECT count(*) FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'BirthProfile') <> 18 THEN
    RAISE EXCEPTION 'Canonical birth profile schema is incomplete';
  END IF;
END $$;

SELECT version, count(*) AS graph_revisions
FROM zeal_training.consultant_graph_revision GROUP BY version ORDER BY version;

SELECT count(*) AS birth_profiles,
       count(*) FILTER (WHERE "dateOfBirth" IS NOT NULL AND "timeOfBirth" IS NOT NULL
                        AND btrim("placeOfBirth") <> '') AS complete_birth_profiles,
       count("d1Revision") AS claimed_profiles
FROM public."BirthProfile";
