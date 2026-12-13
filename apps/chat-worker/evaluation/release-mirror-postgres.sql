-- Run against an isolated fixture after the mirror migrations. No production data.
BEGIN;
SET LOCAL ROLE service_role;
SELECT public.mirror_chat_birth_profile('00000000-0000-4000-8000-000000000001', 5,
  '{"dob":"16/2/2000","tob":"11.29 AM","name":"Synthetic"}');
SELECT public.mirror_chat_birth_profile('00000000-0000-4000-8000-000000000001', 6,
  '{"dob":"2000-02-30","tob":"wrong","name":"Synthetic updated"}');
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public."BirthProfile" WHERE "d1Revision" = 6
    AND "dateOfBirth" = DATE '2000-02-16' AND "timeOfBirth" = TIME '11:29'
    AND "fullName" = 'Synthetic updated') THEN
    RAISE EXCEPTION 'Invalid cast did not preserve valid existing values';
  END IF;
END $$;
SELECT public.mirror_chat_birth_profile('00000000-0000-4000-8000-000000000001', 7,
  '{"dob":null,"tob":"23:59:00.125000","name":"Synthetic"}');
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public."BirthProfile" WHERE "d1Revision" = 7
    AND "dateOfBirth" IS NULL AND "timeOfBirth" = TIME '23:59:00.125') THEN
    RAISE EXCEPTION 'Date clear or fractional time was lost';
  END IF;
END $$;
SELECT public.mirror_chat_birth_profile('00000000-0000-4000-8000-000000000001', 8,
  '{"dob":"02/03/2000","tob":null,"name":"Synthetic"}');
SELECT public.mirror_chat_birth_profile('00000000-0000-4000-8000-000000000001', 7,
  '{"dob":"2000-02-16","tob":"11.29 AM"}');
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public."BirthProfile" WHERE "d1Revision" = 8
    AND "dateOfBirth" IS NULL AND "timeOfBirth" IS NULL) THEN
    RAISE EXCEPTION 'Ambiguous date or older mirror undid the clear';
  END IF;
END $$;
ROLLBACK;
