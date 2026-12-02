BEGIN;

ALTER TABLE public."BirthProfile"
  ADD COLUMN IF NOT EXISTS "currentLocation" text,
  ADD COLUMN IF NOT EXISTS hometown text,
  ADD COLUMN IF NOT EXISTS phone text CHECK (char_length(phone) <= 30),
  ADD COLUMN IF NOT EXISTS "preferredLanguage" text CHECK (char_length("preferredLanguage") <= 80);

CREATE OR REPLACE FUNCTION public.seed_customer_registration_profile()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $$
DECLARE
  profile jsonb := NEW.raw_user_meta_data->'customer_profile';
  birth_date date;
BEGIN
  IF profile IS NULL OR NEW.raw_user_meta_data->>'account_type' IS DISTINCT FROM 'seeker' THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."User" WHERE id = NEW.id AND role::text = 'USER') THEN
    RAISE EXCEPTION 'Customer account provisioning failed';
  END IF;

  IF coalesce(char_length(btrim(profile->>'fullName')), 0) NOT BETWEEN 2 AND 160
    OR coalesce(char_length(btrim(profile->>'placeOfBirth')), 0) NOT BETWEEN 2 AND 160
    OR coalesce(char_length(btrim(profile->>'currentLocation')), 0) NOT BETWEEN 2 AND 160
    OR coalesce(char_length(btrim(profile->>'hometown')), 0) NOT BETWEEN 2 AND 160
    OR coalesce(profile->>'dateOfBirth', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
    RAISE EXCEPTION 'Invalid customer profile';
  END IF;

  birth_date := (profile->>'dateOfBirth')::date;
  IF birth_date > (now() AT TIME ZONE 'UTC')::date THEN
    RAISE EXCEPTION 'Invalid date of birth';
  END IF;

  INSERT INTO public."BirthProfile" ("userId", "fullName", "dateOfBirth", "placeOfBirth", "currentLocation", hometown, "preferredLanguage", phone, gender, "timeOfBirth")
  VALUES (NEW.id, btrim(profile->>'fullName'), birth_date, btrim(profile->>'placeOfBirth'),
    btrim(profile->>'currentLocation'), btrim(profile->>'hometown'), nullif(btrim(profile->>'preferredLanguage'), ''),
    nullif(btrim(profile->>'phone'), ''), nullif(profile->>'gender', ''), nullif(profile->>'timeOfBirth', '')::time)
  ON CONFLICT ("userId") DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.seed_customer_registration_profile() FROM PUBLIC, anon, authenticated;

-- PostgreSQL runs same-kind triggers in name order, after on_auth_user_created.
DROP TRIGGER IF EXISTS zz_seed_customer_registration_profile ON auth.users;
CREATE TRIGGER zz_seed_customer_registration_profile AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.seed_customer_registration_profile();

NOTIFY pgrst, 'reload schema';
COMMIT;
