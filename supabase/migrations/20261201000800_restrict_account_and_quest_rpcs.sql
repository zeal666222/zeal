BEGIN;
SET LOCAL search_path = pg_catalog;

DO $migration$
DECLARE
  target record;
BEGIN
  FOR target IN
    SELECT p.oid, p.oid::regprocedure AS signature, p.proname
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND p.proname IN ('delete_user_cascade', 'claim_quest')
  LOOP
    EXECUTE format(
      'REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role',
      target.signature
    );

    -- The authenticated web endpoint binds the target to the verified user.
    IF target.oid = to_regprocedure('public.delete_user_cascade(uuid)') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', target.signature);
    END IF;

    IF has_function_privilege('anon', target.oid, 'EXECUTE')
       OR has_function_privilege('authenticated', target.oid, 'EXECUTE')
       OR (target.proname = 'claim_quest'
           AND has_function_privilege('service_role', target.oid, 'EXECUTE')) THEN
      RAISE EXCEPTION 'An unapproved role retains EXECUTE on %', target.signature;
    END IF;
  END LOOP;
END;
$migration$;

NOTIFY pgrst, 'reload schema';
COMMIT;
