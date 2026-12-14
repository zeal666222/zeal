SET LOCAL lock_timeout = '3s';

LOCK TABLE public."BirthProfile", public."AIConsultant", zeal_training.consultant,
  zeal_training.revision, zeal_training.pointer, zeal_training.event IN SHARE ROW EXCLUSIVE MODE;

DO $$
BEGIN
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'BirthProfile') <> 17
     OR NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema = 'public'
                    AND table_name = 'BirthProfile' AND column_name = 'timezone')
     OR EXISTS (SELECT FROM information_schema.columns WHERE table_schema = 'public'
                AND table_name = 'BirthProfile' AND column_name = 'd1Revision')
     OR EXISTS (SELECT FROM pg_policies WHERE schemaname = 'public' AND tablename = 'BirthProfile')
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public."BirthProfile"'::regclass)
     OR NOT EXISTS (SELECT FROM information_schema.columns WHERE table_schema = 'public'
                    AND table_name = 'AIConsultant' AND column_name = 'avatar' AND is_nullable = 'NO')
     OR to_regclass('zeal_training.consultant_graph_revision') IS NOT NULL
     OR to_regclass('zeal_training.consultant_graph_node') IS NOT NULL
     OR to_regclass('zeal_training.consultant_graph_edge') IS NOT NULL
     OR to_regprocedure('public.mirror_chat_birth_profile(uuid,bigint,jsonb)') IS NOT NULL THEN
    RAISE EXCEPTION 'Release prerequisites differ from the reviewed zeal-dev schema';
  END IF;
  IF (SELECT count(*) FROM public."BirthProfile" WHERE "dateOfBirth" IS NOT NULL
      AND "timeOfBirth" IS NOT NULL AND btrim("placeOfBirth") <> '') < 6 THEN
    RAISE EXCEPTION 'Fewer complete birth profiles than the audited baseline';
  END IF;
END $$;

CREATE TEMP TABLE release_birth_profiles ON COMMIT DROP AS
  SELECT "userId", to_jsonb(p) AS data FROM public."BirthProfile" p;
CREATE TEMP TABLE release_avatars ON COMMIT DROP AS SELECT id, avatar FROM public."AIConsultant";
CREATE TEMP TABLE release_training_ledger ON COMMIT DROP AS
  SELECT 'consultant' AS kind, to_jsonb(c) AS data FROM zeal_training.consultant c
  UNION ALL SELECT 'revision', to_jsonb(r) FROM zeal_training.revision r
  UNION ALL SELECT 'pointer', to_jsonb(p) FROM zeal_training.pointer p
  UNION ALL SELECT 'event', to_jsonb(e) FROM zeal_training.event e;
