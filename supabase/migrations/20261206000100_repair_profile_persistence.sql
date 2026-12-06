-- Repair the permissions used by the profile editor.
-- The profile row is public application data, but only its owner may update it.
BEGIN;

ALTER TABLE public."User" ENABLE ROW LEVEL SECURITY;

GRANT SELECT, UPDATE ON TABLE public."User" TO authenticated;

-- Role checks used by RLS must never read User itself. Read only the signed
-- Supabase JWT claims so evaluating an admin policy cannot recurse into User.
CREATE OR REPLACE FUNCTION public.auth_user_role()
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    auth.jwt() -> 'app_metadata' ->> 'role',
    auth.jwt() ->> 'user_role',
    'USER'
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT public.auth_user_role() IN ('ADMIN', 'SUPER_ADMIN', 'SUPPORT', 'VIEWER');
$$;

GRANT EXECUTE ON FUNCTION public.auth_user_role() TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.auth_is_admin() TO authenticated, anon;

-- Remove unknown legacy User policies as well; leaving one recursive policy
-- behind is enough to keep every User read/update failing.
DO $$
DECLARE
  policy_name text;
BEGIN
  FOR policy_name IN
    SELECT polname FROM pg_policy
    WHERE polrelid = 'public."User"'::regclass
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public."User"', policy_name);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "user_self_select" ON public."User";
DROP POLICY IF EXISTS user_self_select ON public."User";
DROP POLICY IF EXISTS "users_select_self" ON public."User";
CREATE POLICY "user_self_select" ON public."User"
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));

CREATE POLICY user_self_insert ON public."User"
  FOR INSERT TO authenticated
  WITH CHECK (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "user_self_update" ON public."User";
DROP POLICY IF EXISTS user_self_update ON public."User";
DROP POLICY IF EXISTS "users_update_self" ON public."User";
DROP POLICY IF EXISTS admin_full_access ON public."User";
DROP POLICY IF EXISTS user_admin_all ON public."User";
CREATE POLICY "user_self_update" ON public."User"
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY user_admin_all ON public."User"
  FOR ALL TO authenticated
  USING ((SELECT public.auth_is_admin()))
  WITH CHECK ((SELECT public.auth_is_admin()));

-- Do not query User from its own RLS policy: PostgreSQL recursively evaluates
-- that policy and raises 42P17. Immutable account fields are protected here,
-- where OLD is available without another RLS query.
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND (
       NEW.role IS DISTINCT FROM OLD.role
       OR NEW."isVerified" IS DISTINCT FROM OLD."isVerified"
       OR NEW."sparks" IS DISTINCT FROM OLD."sparks"
       OR NEW."sparkScore" IS DISTINCT FROM OLD."sparkScore"
     ) THEN
    RAISE EXCEPTION 'Profile privilege fields cannot be changed by the profile owner'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_privilege_changes ON public."User";
CREATE TRIGGER trg_prevent_profile_privilege_changes
  BEFORE UPDATE OF role, "isVerified", "sparks", "sparkScore"
  ON public."User"
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_privilege_changes();

-- Deployed databases may have the six parameters recorded as varchar or
-- another text-compatible type. Resolve the existing overload by name and
-- arity instead of assuming its exact argument OIDs.
DO $$
DECLARE
  fn regprocedure;
BEGIN
  SELECT p.oid::regprocedure
    INTO fn
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname = 'update_profile'
     AND p.pronargs = 6
   ORDER BY p.oid DESC
   LIMIT 1;

  IF fn IS NOT NULL THEN
    EXECUTE format('ALTER FUNCTION %s SECURITY DEFINER', fn);
    EXECUTE format('ALTER FUNCTION %s SET search_path = public', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn);
  END IF;
END $$;

COMMIT;
