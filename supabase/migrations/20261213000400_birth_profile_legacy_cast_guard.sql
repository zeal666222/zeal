BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE OR REPLACE FUNCTION public.mirror_chat_birth_profile(p_user_id uuid, p_revision bigint, p_fields jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  dob date;
  tob time;
  date_text text := btrim(p_fields->>'dob');
  time_text text := lower(btrim(p_fields->>'tob'));
  accept_dob boolean := coalesce(p_fields->'dob' = 'null'::jsonb, false);
  accept_tob boolean := coalesce(p_fields->'tob' = 'null'::jsonb, false);
BEGIN
  IF current_setting('role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Birth profile mirror access denied' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR p_revision IS NULL OR p_revision < 0 OR jsonb_typeof(p_fields) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid birth profile mirror';
  END IF;
  -- An invalid input behaves like an omission. JSON null is the only clear.
  IF jsonb_typeof(p_fields->'dob') = 'string' THEN
    IF date_text ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(T00:00:00(\.0+)?Z)?$' THEN
      date_text := left(date_text, 10);
    ELSIF date_text ~ '^(1[3-9]|2[0-9]|3[01])[-/](0?[1-9]|1[0-2])[-/][0-9]{4}$' THEN
      date_text := right(date_text, 4) || '-' || lpad(split_part(replace(date_text, '/', '-'), '-', 2), 2, '0')
        || '-' || left(date_text, 2);
    ELSE
      date_text := NULL;
    END IF;
    BEGIN
      dob := date_text::date;
      accept_dob := coalesce(dob BETWEEN DATE '1900-01-01' AND DATE '2100-12-31', false);
    EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
      accept_dob := false;
    END;
  END IF;
  IF jsonb_typeof(p_fields->'tob') = 'string' THEN
    time_text := replace(replace(time_text, 'a.m.', 'am'), 'p.m.', 'pm');
    IF time_text ~ '^(0?[1-9]|1[0-2])([:.][0-5][0-9])?[[:space:]]*(am|pm)$' THEN
      time_text := replace(time_text, '.', ':');
      time_text := regexp_replace(time_text, '^([0-9]{1,2})[[:space:]]*(am|pm)$', '\1:00 \2');
    ELSIF time_text ~ '^([01]?[0-9]|2[0-3])[:.][0-5][0-9](:[0-5][0-9](\.[0-9]{1,6})?)?$' THEN
      time_text := regexp_replace(time_text, '^([0-9]{1,2})\.', '\1:');
    ELSE
      time_text := NULL;
    END IF;
    BEGIN
      tob := time_text::time;
      accept_tob := tob IS NOT NULL;
    EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
      accept_tob := false;
    END;
  END IF;
  INSERT INTO public."BirthProfile" (
    "userId", "d1Revision", "fullName", "dateOfBirth", "timeOfBirth", "placeOfBirth",
    "latitude", "longitude", "timezone", "gender", "primaryConcern", "updatedAt"
  ) VALUES (
    p_user_id, p_revision, coalesce(p_fields->>'name', ''), CASE WHEN accept_dob THEN dob END,
    CASE WHEN accept_tob THEN tob END, coalesce(p_fields->>'pob', ''),
    (p_fields->>'latitude')::double precision, (p_fields->>'longitude')::double precision,
    p_fields->>'timezone', p_fields->>'gender', coalesce(p_fields->>'concern', ''), now()
  )
  ON CONFLICT ("userId") DO UPDATE SET
    "d1Revision" = excluded."d1Revision", "fullName" = excluded."fullName",
    "dateOfBirth" = CASE WHEN accept_dob THEN excluded."dateOfBirth" ELSE "BirthProfile"."dateOfBirth" END,
    "timeOfBirth" = CASE WHEN accept_tob THEN excluded."timeOfBirth" ELSE "BirthProfile"."timeOfBirth" END,
    "placeOfBirth" = excluded."placeOfBirth", "latitude" = excluded."latitude",
    "longitude" = excluded."longitude", "timezone" = excluded."timezone", "gender" = excluded."gender",
    "primaryConcern" = excluded."primaryConcern", "updatedAt" = excluded."updatedAt"
  WHERE public."BirthProfile"."d1Revision" < excluded."d1Revision"
     OR (public."BirthProfile"."d1Revision" IS NULL
         AND p_fields ?& ARRAY['name', 'dob', 'tob', 'pob', 'latitude', 'longitude', 'timezone', 'gender', 'concern']
         AND accept_dob AND accept_tob
         AND ROW("BirthProfile"."fullName", "BirthProfile"."dateOfBirth", "BirthProfile"."timeOfBirth",
                 "BirthProfile"."placeOfBirth", "BirthProfile"."latitude", "BirthProfile"."longitude",
                 "BirthProfile"."timezone", "BirthProfile"."gender", "BirthProfile"."primaryConcern")
             IS NOT DISTINCT FROM
             ROW(excluded."fullName", excluded."dateOfBirth", excluded."timeOfBirth", excluded."placeOfBirth",
                 excluded."latitude", excluded."longitude", excluded."timezone", excluded."gender",
                 excluded."primaryConcern"));
  IF FOUND THEN RETURN true; END IF;
  -- A lost response can be retried. A mismatched first handoff or a stale write must not be acknowledged.
  RETURN EXISTS (
    SELECT 1 FROM public."BirthProfile" b
    WHERE b."userId" = p_user_id AND b."d1Revision" = p_revision
      AND ROW(b."fullName", b."dateOfBirth", b."timeOfBirth", b."placeOfBirth", b.latitude,
              b.longitude, b.timezone, b.gender, b."primaryConcern")
          IS NOT DISTINCT FROM
          ROW(coalesce(p_fields->>'name', ''), CASE WHEN accept_dob THEN dob ELSE b."dateOfBirth" END,
              CASE WHEN accept_tob THEN tob ELSE b."timeOfBirth" END, coalesce(p_fields->>'pob', ''),
              (p_fields->>'latitude')::double precision, (p_fields->>'longitude')::double precision,
              p_fields->>'timezone', p_fields->>'gender', coalesce(p_fields->>'concern', ''))
  );
END;
$$;
COMMIT;
