-- D1 owns profiles after import. Existing Supabase owners and readers keep their
-- RLS and RPC grants. The service-only mirror applies the full canonical state.
ALTER TABLE public."BirthProfile" ADD COLUMN IF NOT EXISTS "d1Revision" bigint;

CREATE FUNCTION public.guard_d1_birth_profile() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."d1Revision" IS NOT NULL AND current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
      RAISE EXCEPTION 'Canonical birth profile is managed by the chat service' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW."d1Revision" IS DISTINCT FROM OLD."d1Revision" AND current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Canonical birth profile is managed by the chat service' USING ERRCODE = '42501';
  ELSIF OLD."d1Revision" IS NOT NULL AND (
    coalesce(NEW."d1Revision", -1) < OLD."d1Revision"
    OR (NEW."d1Revision" = OLD."d1Revision" AND
      (to_jsonb(NEW) - ARRAY['updatedAt', 'currentLocation', 'hometown', 'preferredLanguage', 'phone'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['updatedAt', 'currentLocation', 'hometown', 'preferredLanguage', 'phone']))
  ) THEN
    RAISE EXCEPTION 'Update the canonical birth profile through the profile API' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_d1_birth_profile BEFORE INSERT OR UPDATE ON public."BirthProfile"
FOR EACH ROW EXECUTE FUNCTION public.guard_d1_birth_profile();

CREATE FUNCTION public.mirror_chat_birth_profile(p_user_id uuid, p_revision bigint, p_fields jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Birth profile mirror access denied' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR p_revision IS NULL OR p_revision < 0 OR jsonb_typeof(p_fields) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid birth profile mirror';
  END IF;
  INSERT INTO public."BirthProfile" (
    "userId", "d1Revision", "fullName", "dateOfBirth", "timeOfBirth", "placeOfBirth",
    "latitude", "longitude", "timezone", "gender", "primaryConcern", "updatedAt"
  ) VALUES (
    p_user_id, p_revision, coalesce(p_fields->>'name', ''), (p_fields->>'dob')::date,
    (p_fields->>'tob')::time, coalesce(p_fields->>'pob', ''),
    (p_fields->>'latitude')::double precision, (p_fields->>'longitude')::double precision,
    p_fields->>'timezone', p_fields->>'gender', coalesce(p_fields->>'concern', ''), now()
  )
  ON CONFLICT ("userId") DO UPDATE SET
    "d1Revision" = excluded."d1Revision", "fullName" = excluded."fullName",
    "dateOfBirth" = CASE WHEN p_fields ? 'dob' THEN excluded."dateOfBirth" ELSE "BirthProfile"."dateOfBirth" END,
    "timeOfBirth" = CASE WHEN p_fields ? 'tob' THEN excluded."timeOfBirth" ELSE "BirthProfile"."timeOfBirth" END,
    "placeOfBirth" = excluded."placeOfBirth", "latitude" = excluded."latitude",
    "longitude" = excluded."longitude", "timezone" = excluded."timezone", "gender" = excluded."gender",
    "primaryConcern" = excluded."primaryConcern", "updatedAt" = excluded."updatedAt"
  WHERE public."BirthProfile"."d1Revision" IS NULL OR public."BirthProfile"."d1Revision" < excluded."d1Revision";
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.mirror_chat_birth_profile(uuid, bigint, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mirror_chat_birth_profile(uuid, bigint, jsonb) TO service_role;

-- A profile invalidation needs only a revision. Avoid sending private fields
-- through the old database notification payload on mirror or legacy writes.
CREATE OR REPLACE FUNCTION public.birth_profile_realtime_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM pg_notify('realtime', jsonb_build_object(
    'topic', 'user:' || NEW."userId" || ':birth-profile',
    'event', 'UPDATED',
    'payload', jsonb_build_object('revision', NEW."d1Revision")
  )::text);
  RETURN NEW;
END;
$$;
