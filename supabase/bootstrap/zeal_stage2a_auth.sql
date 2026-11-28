-- ZEAL stage 2A: restricted development authentication bootstrap.
-- Only run in zeal-dev after stage 1. Email-based signup only.
-- Adapted from 017_auth_foundation, 110_fix_auth_hook, 111_signup_router.
-- Consultant auto-activation, self-heal, admin helpers and app policies deferred.
BEGIN;
SET LOCAL search_path = pg_catalog;
DO $guard$
BEGIN
  IF (SELECT count(*) FROM pg_catalog.pg_tables WHERE schemaname = 'public') <> 50
     OR EXISTS (SELECT 1 FROM auth.users)
     OR EXISTS (SELECT 1 FROM public."User")
     OR EXISTS (SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid = 'auth.users'::regclass AND NOT tgisinternal AND (tgtype::integer & 4) <> 0 AND tgenabled <> 'D') THEN
    RAISE EXCEPTION 'Expected clean stage-1 development database with no users or existing signup triggers. Stop and inspect.';
  END IF;
END;
$guard$;

CREATE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  v_base text;
  v_name text;
BEGIN
  IF NEW.email IS NULL OR NEW.email = '' THEN
    RAISE EXCEPTION 'Development signup requires email';
  END IF;
  v_base := left(regexp_replace(lower(split_part(NEW.email, '@', 1)), '[^a-z0-9_]', '', 'g'), 20);
  IF length(v_base) < 3 THEN v_base := 'user'; END IF;
  v_name := coalesce(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1));
  INSERT INTO public."User" (id, email, username, name, full_name, avatar_url, role, sparks)
  VALUES (NEW.id, NEW.email, v_base || '_' || replace(NEW.id::text, '-', ''), v_name, v_name,
          NEW.raw_user_meta_data->>'avatar_url', 'USER'::public."AppRole", 100);
  INSERT INTO public."Wallet" ("userId", balance, escrow, "pendingIn", "pendingOut", blocked)
  VALUES (NEW.id, 0, 0, 0, 0, 0);
  UPDATE auth.users SET raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'USER') WHERE id = NEW.id;
  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE FUNCTION public.auth_user_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
 SELECT coalesce((SELECT u.role::text FROM public."User" u WHERE u.id = (SELECT auth.uid())), 'USER');
$fn$;
REVOKE ALL ON FUNCTION public.auth_user_role() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.auth_user_role() TO authenticated;

CREATE FUNCTION public.custom_access_token_hook(event jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
DECLARE
  v_claims jsonb := event->'claims';
  v_uid uuid := (event->>'user_id')::uuid;
  v_role text;
  v_status text;
BEGIN
  IF v_claims IS NULL OR jsonb_typeof(v_claims) <> 'object' OR v_uid IS NULL THEN
    RAISE EXCEPTION 'Invalid auth hook event';
  END IF;
  SELECT coalesce(u.role::text, 'USER'), coalesce(c.status, 'none') INTO v_role, v_status
  FROM (SELECT v_uid AS id) x
  LEFT JOIN public."User" u ON u.id=x.id
  LEFT JOIN public."Consultant" c ON c."userId"=x.id;
  v_claims := jsonb_set(v_claims, '{user_role}', to_jsonb(v_role));
  v_claims := jsonb_set(v_claims, '{consultant_status}', to_jsonb(v_status));
  v_claims := jsonb_set(v_claims, '{app_metadata}', coalesce(v_claims->'app_metadata', '{}'::jsonb) || jsonb_build_object('role', v_role));
  RETURN jsonb_set(event, '{claims}', v_claims);
END;
$fn$;
REVOKE ALL ON FUNCTION public.custom_access_token_hook(jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.custom_access_token_hook(jsonb) TO supabase_auth_admin;
NOTIFY pgrst, 'reload schema';
COMMIT;
