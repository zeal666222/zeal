BEGIN;

SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
SELECT public.upsert_birth_profile('00000000-0000-4000-8000-000000000001', p_time_of_birth => TIME '13:00');
RESET ROLE;

SET ROLE service_role;
DO $$
DECLARE
  owner_id uuid := '00000000-0000-4000-8000-000000000001';
  other_id uuid := '00000000-0000-4000-8000-000000000002';
  baseline jsonb := '{"name":"Synthetic","dob":"2000-02-16","tob":"11:29","pob":"Synthetic Town",
                      "latitude":null,"longitude":null,"timezone":null,"gender":null,"concern":null}';
  incomplete jsonb := baseline || '{"dob":null,"tob":null,"pob":null}';
  edited jsonb := baseline || '{"tob":"13:00"}';
  cleared jsonb := edited || '{"tob":null}';
BEGIN
  IF public.mirror_chat_birth_profile(owner_id, 8, incomplete)
     OR public.mirror_chat_birth_profile(other_id, 0, incomplete)
     OR public.mirror_chat_birth_profile(owner_id, 8, baseline) THEN
    RAISE EXCEPTION 'Incomplete or stale baseline was accepted';
  END IF;
  IF NOT EXISTS (
    SELECT FROM public."BirthProfile" WHERE "userId" = owner_id AND "timeOfBirth" = TIME '13:00'
      AND "dateOfBirth" = DATE '2000-02-16' AND "placeOfBirth" = 'Synthetic Town' AND "d1Revision" IS NULL
  ) THEN RAISE EXCEPTION 'A rejected handoff modified the legacy profile'; END IF;

  IF NOT public.mirror_chat_birth_profile(owner_id, 8, edited) THEN
    RAISE EXCEPTION 'Matching baseline could not claim the profile';
  END IF;
  IF NOT public.mirror_chat_birth_profile(owner_id, 8, edited)
     OR public.mirror_chat_birth_profile(owner_id, 8, cleared) THEN
    RAISE EXCEPTION 'Same-revision replay accepted the wrong values';
  END IF;
  IF NOT public.mirror_chat_birth_profile(owner_id, 9, cleared)
     OR public.mirror_chat_birth_profile(owner_id, 8, edited) THEN
    RAISE EXCEPTION 'Clear or stale replay failed';
  END IF;
  IF NOT EXISTS (
    SELECT FROM public."BirthProfile" WHERE "userId" = owner_id AND "timeOfBirth" IS NULL
      AND "dateOfBirth" = DATE '2000-02-16' AND "placeOfBirth" = 'Synthetic Town' AND "d1Revision" = 9
  ) THEN RAISE EXCEPTION 'An authorized clear did not preserve the other fields'; END IF;
END $$;
RESET ROLE;

SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.upsert_birth_profile('00000000-0000-4000-8000-000000000001', p_time_of_birth => TIME '11:29');
    RAISE EXCEPTION 'Legacy edit bypassed D1 ownership';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;

ROLLBACK;
