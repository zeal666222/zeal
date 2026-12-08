BEGIN;

CREATE OR REPLACE FUNCTION public.guard_profile_role()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' AND NEW.role::text IS DISTINCT FROM 'USER' THEN
      RAISE EXCEPTION 'Role is assigned by provisioning' USING ERRCODE = '42501';
    ELSIF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Role is assigned by provisioning' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_profile_role ON public."User";
CREATE TRIGGER guard_profile_role BEFORE INSERT OR UPDATE ON public."User"
FOR EACH ROW EXECUTE FUNCTION public.guard_profile_role();

CREATE OR REPLACE FUNCTION public.guard_consultant_review()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.status::text IS DISTINCT FROM 'PENDING' OR NEW."isVerified" IS TRUE THEN
        RAISE EXCEPTION 'Verification is assigned by staff' USING ERRCODE = '42501';
      END IF;
    ELSIF NEW."isVerified" IS DISTINCT FROM OLD."isVerified"
       OR (NEW.status IS DISTINCT FROM OLD.status
           AND NOT (OLD.status::text IS NOT DISTINCT FROM 'REJECTED'
                    AND NEW.status::text IS NOT DISTINCT FROM 'PENDING')) THEN
      RAISE EXCEPTION 'Verification is assigned by staff' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS guard_consultant_review ON public."Consultant";
CREATE TRIGGER guard_consultant_review BEFORE INSERT OR UPDATE ON public."Consultant"
FOR EACH ROW EXECUTE FUNCTION public.guard_consultant_review();

CREATE OR REPLACE FUNCTION public.auth_is_admin()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public."User" p JOIN auth.users a ON a.id = p.id
    WHERE p.id = (SELECT auth.uid()) AND upper(p.role::text) IN ('ADMIN', 'SUPER_ADMIN')
      AND a.raw_app_meta_data->>'role' = upper(p.role::text)
  );
$$;

-- Staff dashboards may subscribe to admin topics. Participant topics keep
-- their separate ownership policies.
DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS realtime_admin_all ON realtime.messages;
    CREATE POLICY realtime_admin_all ON realtime.messages FOR SELECT TO authenticated
    USING (
      realtime.topic() LIKE 'admin:%' AND public.auth_is_admin()
    );
  END IF;
END;
$$;

-- The explicit actor is supplied only by trusted web server code.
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
    SET status = 'VERIFIED', "isVerified" = true, "isActive" = true, "updatedAt" = now()
    WHERE id = p_consultant_id AND status = 'PENDING' RETURNING "userId" INTO target_user;
  ELSE
    UPDATE public."Consultant"
    SET status = 'REJECTED', "isVerified" = false, "isActive" = false, "updatedAt" = now()
    WHERE id = p_consultant_id AND status = 'PENDING' RETURNING "userId" INTO target_user;
  END IF;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_pending');
  END IF;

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
  INSERT INTO public."Notification" ("userId", type, message, "redirectUrl", "actorId")
  VALUES (target_user, 'verification', decision_message, '/consultant/onboarding', p_admin_id);
  RETURN jsonb_build_object('success', true);
END;
$$;

DO $$
DECLARE target regprocedure;
BEGIN
  FOR target IN
    SELECT p.oid::regprocedure FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'verify_consultant' AND p.prokind = 'f'
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', target);
    IF has_function_privilege('authenticated', target, 'EXECUTE') OR has_function_privilege('anon', target, 'EXECUTE') THEN
      RAISE EXCEPTION 'Client execution grants remain for %', target;
    END IF;
  END LOOP;
END;
$$;
GRANT EXECUTE ON FUNCTION public.verify_consultant(uuid, uuid, text, text) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
