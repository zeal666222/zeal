-- Public web flows call these through the service-role client after application
-- authorization. Apply after confirming the deployed RPC inventory and callers.
-- Rollback requires the pre-migration ACL inventory. Restore explicit grants
-- only for reviewed callers, since restoring client EXECUTE reopens the defect.
BEGIN;
SET LOCAL search_path = pg_catalog;

DO $migration$
DECLARE
  target record;
BEGIN
  FOR target IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND p.proname IN (
        'credit_funds_safe', 'credit_wallet_versioned', 'process_wallet_topup',
        'recharge_wallet', 'ledger_credit', 'ledger_debit', 'ledger_transfer',
        'debit_wallet_versioned', 'process_wallet_deduction', 'process_wallet_deduction_safe',
        'hold_in_escrow_safe', 'release_session_escrow', 'process_per_minute_deduction',
        'billing_settle_session', 'cancel_booking', 'confirm_booking_payment'
      )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', target.signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', target.signature);

    IF has_function_privilege('anon', target.signature::oid, 'EXECUTE')
       OR has_function_privilege('authenticated', target.signature::oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Client roles retain EXECUTE on % through ownership or inherited privileges',
        target.signature;
    END IF;
  END LOOP;
END;
$migration$;

NOTIFY pgrst, 'reload schema';
COMMIT;
