BEGIN;

CREATE TABLE IF NOT EXISTS public."ConsultantApplicationDetails" (
  "userId" uuid PRIMARY KEY REFERENCES public."User"(id) ON DELETE CASCADE,
  details jsonb NOT NULL
);
ALTER TABLE public."ConsultantApplicationDetails" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."ConsultantApplicationDetails" FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."ConsultantApplicationDetails" TO service_role;

ALTER TABLE public."Consultant"
  ADD COLUMN IF NOT EXISTS faith text DEFAULT 'HINDU',
  ADD COLUMN IF NOT EXISTS availability jsonb DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS "yearsOfExperience" integer,
  ADD COLUMN IF NOT EXISTS "areasOfExpertise" text[],
  ADD COLUMN IF NOT EXISTS "introVideoUrl" text;

CREATE OR REPLACE FUNCTION public.submit_consultant_application(
  p_user_id uuid, p_profile jsonb, p_details jsonb
)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  profile public."Consultant" := jsonb_populate_record(NULL::public."Consultant", p_profile);
  application_id uuid;
BEGIN
  INSERT INTO public."Consultant" AS existing (
    "userId", category, specialties, languages, bio, "perMinuteRate", faith,
    availability, "yearsOfExperience", "areasOfExpertise", "introVideoUrl",
    status, "isVerified", "isActive", "updatedAt"
  ) VALUES (
    p_user_id, profile.category, profile.specialties, profile.languages, profile.bio,
    profile."perMinuteRate", profile.faith, profile.availability, profile."yearsOfExperience",
    profile."areasOfExpertise", profile."introVideoUrl", 'PENDING', false, false, now()
  )
  ON CONFLICT ("userId") DO UPDATE SET
    category = excluded.category, specialties = excluded.specialties, languages = excluded.languages,
    bio = excluded.bio, "perMinuteRate" = excluded."perMinuteRate", faith = excluded.faith,
    "yearsOfExperience" = excluded."yearsOfExperience", "areasOfExpertise" = excluded."areasOfExpertise",
    "introVideoUrl" = excluded."introVideoUrl", "updatedAt" = excluded."updatedAt"
  WHERE existing.status = 'PENDING'
  RETURNING id INTO application_id;

  IF application_id IS NULL THEN RETURN NULL; END IF;

  INSERT INTO public."ConsultantApplicationDetails" ("userId", details) VALUES (p_user_id, p_details)
  ON CONFLICT ("userId") DO UPDATE SET details = excluded.details;
  UPDATE public."User" SET name = p_details->>'displayName', "updatedAt" = now() WHERE id = p_user_id;

  RETURN jsonb_build_object('id', application_id, 'status', 'PENDING');
END;
$$;
REVOKE ALL ON FUNCTION public.submit_consultant_application(uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_consultant_application(uuid, jsonb, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
