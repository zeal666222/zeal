-- Read-only before and after cutover. Verify the project ref independently.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '15s';

SELECT current_database() AS database_name,
  current_setting('transaction_read_only') AS read_only,
  to_regprocedure('public.human_chat_store_message(uuid,uuid,uuid,text)') IS NOT NULL AS phase2_writer,
  to_regprocedure('public.human_chat_send_customer(uuid,uuid,uuid,text,integer)') IS NOT NULL AS phase3_writer,
  to_regprocedure('public.human_chat_send_with_attachments(uuid,uuid,uuid,text,uuid[],boolean,integer)') IS NOT NULL AS phase4_writer,
  to_regclass('public."HumanChatBillingPolicy"') IS NOT NULL AS billing_policy_table,
  to_regclass('public."HumanChatPaidSession"') IS NOT NULL AS paid_session_table,
  to_regclass('public."HumanChatAttachment"') IS NOT NULL AS attachment_metadata_table,
  to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NOT NULL AS realtime_broadcast,
  to_regprocedure('cron.schedule(text,text,text)') IS NOT NULL AS pg_cron_available;

SELECT c.oid::regclass AS storage_relation, c.relrowsecurity AS rls_enabled
FROM pg_class c
WHERE c.oid IN (to_regclass('storage.buckets'), to_regclass('storage.objects'))
ORDER BY 1;

DO $report$
DECLARE
  enabled_count bigint;
  unresolved_count bigint;
  last_sweep timestamptz;
  bucket_count bigint;
  public_bucket_count bigint;
  expiry_jobs bigint;
  active_expiry_jobs bigint;
BEGIN
  IF to_regclass('public."HumanChatBillingPolicy"') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FILTER (WHERE enabled), max(last_sweep_at) FROM public."HumanChatBillingPolicy"'
      INTO enabled_count, last_sweep;
    RAISE NOTICE 'Paid policy enabled rows: %, last expiry sweep: %', enabled_count, last_sweep;
  END IF;
  IF to_regclass('public."HumanChatPaidSession"') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public."HumanChatPaidSession" WHERE settled_at IS NULL' INTO unresolved_count;
    RAISE NOTICE 'Unsettled paid sessions: %', unresolved_count;
  END IF;
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    EXECUTE 'SELECT count(*), count(*) FILTER (WHERE public IS DISTINCT FROM false)
      FROM storage.buckets WHERE id = $1 OR name = $1'
      INTO bucket_count, public_bucket_count USING 'human-chat-private';
    RAISE NOTICE 'Attachment bucket matches: %, non-private matches: %', bucket_count, public_bucket_count;
  END IF;
  IF to_regclass('cron.job') IS NOT NULL THEN
    IF has_table_privilege('cron.job', 'SELECT') AND has_schema_privilege('cron', 'USAGE') THEN
      EXECUTE 'SELECT count(*), count(*) FILTER (WHERE active) FROM cron.job WHERE jobname = $1'
        INTO expiry_jobs, active_expiry_jobs USING 'zeal-human-chat-expiry';
      RAISE NOTICE 'Visible expiry jobs: %, active: %. Confirm effective jobs with an authorized scheduler operator.',
        expiry_jobs, active_expiry_jobs;
    ELSE
      RAISE NOTICE 'Expiry job status unavailable to this role. Confirm with an authorized scheduler operator.';
    END IF;
  END IF;
END;
$report$;

ROLLBACK;
