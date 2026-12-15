-- Review proposal. Integrate the trigger predicate below into the effective
-- production definitions in the same transaction before applying this SQL.
BEGIN;
CREATE SCHEMA private_consultant_review;
REVOKE ALL ON SCHEMA private_consultant_review FROM PUBLIC;
CREATE TABLE private_consultant_review.profile_write (
  txid xid8 NOT NULL, user_id uuid NOT NULL, approved boolean NOT NULL,
  PRIMARY KEY (txid, user_id)
);
REVOKE ALL ON private_consultant_review.profile_write FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.is_consultant_review_profile_write(old_row jsonb, new_row jsonb)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(
    old_row->>'role' IN ('USER', 'CLIENT_ADMIN')
    AND (old_row - ARRAY['role','isVerified','updatedAt']) =
        (new_row - ARRAY['role','isVerified','updatedAt'])
    AND EXISTS (
      SELECT 1 FROM private_consultant_review.profile_write w
      WHERE w.txid = pg_current_xact_id_if_assigned()
        AND w.user_id::text = old_row->>'id'
        AND new_row->>'role' = CASE WHEN w.approved THEN 'CLIENT_ADMIN' ELSE 'USER' END
        AND new_row->'isVerified' = to_jsonb(w.approved)
    ), false
  );
$$;
-- Trigger callers can check eligibility. Only trusted SQL can create a marker.
REVOKE ALL ON FUNCTION public.is_consultant_review_profile_write(jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_consultant_review_profile_write(jsonb,jsonb)
  TO anon, authenticated, service_role;

-- The existing RPC owner must be the reviewed migration owner, which owns
-- the private marker table. Stop on a different owner and review privileges.
DO $check$
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Unexpected migration owner';
  END IF;

  IF to_regprocedure(
    'public.verify_consultant(uuid,uuid,text,text)'
  ) IS NOT NULL THEN
    RAISE EXCEPTION 'RPC already exists; review required';
  END IF;
END
$check$;

CREATE OR REPLACE FUNCTION public.verify_consultant(
  p_consultant_id uuid, p_admin_id uuid, p_action text, p_reason text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target_user uuid;
  approved boolean := p_action = 'APPROVE';
  decision_message text;
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('APPROVE', 'REJECT') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_action');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public."User" p JOIN auth.users a ON a.id = p.id
    WHERE p.id = p_admin_id AND upper(p.role::text) IN ('ADMIN', 'SUPER_ADMIN')
      AND a.raw_app_meta_data->>'role' = upper(p.role::text)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF approved THEN
    UPDATE public."Consultant"
    SET status = 'VERIFIED', "isVerified" = true, "isActive" = true, "updatedAt" = now(),
        "approvedBy" = p_admin_id, "approvedAt" = now(), "rejectionReason" = NULL
    WHERE id = p_consultant_id AND status = 'PENDING' RETURNING "userId" INTO target_user;
  ELSE
    UPDATE public."Consultant"
    SET status = 'REJECTED', "isVerified" = false, "isActive" = false, "updatedAt" = now(),
        "rejectionReason" = p_reason, "approvedBy" = NULL, "approvedAt" = NULL
    WHERE id = p_consultant_id AND status = 'PENDING' RETURNING "userId" INTO target_user;
  END IF;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_pending');
  END IF;

  INSERT INTO private_consultant_review.profile_write (txid, user_id, approved)
  VALUES (pg_current_xact_id(), target_user, approved);

  -- Staff accounts retain their independently provisioned roles.
  IF approved THEN
    UPDATE public."User" SET role = 'CLIENT_ADMIN', "isVerified" = true, "updatedAt" = now()
    WHERE id = target_user AND role::text IN ('USER', 'CLIENT_ADMIN');
    decision_message := 'Your consultant application was approved.';
  ELSE
    UPDATE public."User" SET role = 'USER', "isVerified" = false, "updatedAt" = now()
    WHERE id = target_user AND role::text IN ('USER', 'CLIENT_ADMIN');
    decision_message := 'Your consultant application was not approved.';
    IF nullif(btrim(p_reason), '') IS NOT NULL THEN
      decision_message := decision_message || ' Reason: ' || p_reason;
    END IF;
  END IF;
  DELETE FROM private_consultant_review.profile_write
  WHERE txid = pg_current_xact_id() AND user_id = target_user;

  INSERT INTO public."Notification" ("userId", type, message, "redirectUrl", "actorId")
  VALUES (target_user, 'verification', decision_message, '/consultant/onboarding', p_admin_id::text);
  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.verify_consultant(uuid,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_consultant(uuid,uuid,text,text) TO service_role;

DO $grants$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'verify_consultant'
      AND (has_function_privilege('anon', p.oid, 'EXECUTE')
        OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
  ) THEN
    RAISE EXCEPTION 'Review client execution grants on verify_consultant overloads';
  END IF;
END
$grants$;

-- In each effective trigger function, add this condition only to the IF
-- predicate that raises for protected profile writes:
--   AND NOT public.is_consultant_review_profile_write(to_jsonb(OLD), to_jsonb(NEW))
-- Parenthesize the original predicate before appending the condition.
-- Keep all other logic, trigger bindings, security modes and RLS policies.
--
-- Integration must supply both reviewed trigger definitions above this point.
-- The proposal is intentionally rolled back until that review is complete.

CREATE OR REPLACE FUNCTION public.protect_user_profile_fields()
RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
  IF (
       NEW.role IS DISTINCT FROM OLD.role
       OR NEW."isVerified" IS DISTINCT FROM OLD."isVerified"
       OR NEW.sparks IS DISTINCT FROM OLD.sparks
       OR NEW."sparkScore" IS DISTINCT FROM OLD."sparkScore"
     )
     AND NOT public.is_consultant_review_profile_write(
       to_jsonb(OLD), to_jsonb(NEW)
     )
  THEN
    RAISE EXCEPTION
      'You are not allowed to modify protected profile fields.';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_changes()
RETURNS trigger LANGUAGE plpgsql
SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL AND (
       NEW.role IS DISTINCT FROM OLD.role
       OR NEW."isVerified" IS DISTINCT FROM OLD."isVerified"
       OR NEW.sparks IS DISTINCT FROM OLD.sparks
       OR NEW."sparkScore" IS DISTINCT FROM OLD."sparkScore"
     )
     AND NOT public.is_consultant_review_profile_write(
       to_jsonb(OLD), to_jsonb(NEW)
     )
  THEN
    RAISE EXCEPTION
      'Profile privilege fields cannot be changed by the profile owner'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$function$;


COMMIT;
