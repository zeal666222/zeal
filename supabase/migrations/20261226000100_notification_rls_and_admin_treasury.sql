-- Forward-only migration:
-- 1. Ensure authenticated users can SELECT/UPDATE only their own Notification rows.
-- 2. Ensure public.admin_treasury() exists and is restricted strictly to service_role.
-- Safe to run multiple times (idempotent).

GRANT SELECT, UPDATE ON public."Notification" TO authenticated;
ALTER TABLE public."Notification" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own notifications" ON public."Notification";
CREATE POLICY "Users read own notifications"
  ON public."Notification" FOR SELECT TO authenticated
  USING ("userId" = auth.uid());

DROP POLICY IF EXISTS "Users update own notifications" ON public."Notification";
CREATE POLICY "Users update own notifications"
  ON public."Notification" FOR UPDATE TO authenticated
  USING ("userId" = auth.uid())
  WITH CHECK ("userId" = auth.uid());

CREATE OR REPLACE FUNCTION public.admin_treasury()
RETURNS jsonb
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT jsonb_build_object(
    'totalBalance',    COALESCE(SUM(balance), 0),
    'totalEscrow',     COALESCE(SUM(escrow), 0),
    'totalPendingOut', COALESCE(SUM("pendingOut"), 0),
    'totalBlocked',    COALESCE(SUM(blocked), 0),
    'walletCount',     COUNT(*)
  ) FROM public."Wallet";
$$;

REVOKE ALL ON FUNCTION public.admin_treasury() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_treasury() TO service_role;

NOTIFY pgrst, 'reload schema';
