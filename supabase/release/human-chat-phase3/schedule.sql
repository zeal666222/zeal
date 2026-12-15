-- Run only during an approved primary zeal-dev rollout. No credentials or HTTP calls.
BEGIN;
DO $schedule$
BEGIN
  IF to_regprocedure('cron.schedule(text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'pg_cron must already be available before activating paid Human Chat';
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname='zeal-human-chat-expiry') THEN
    RAISE EXCEPTION 'Review existing zeal-human-chat-expiry job rather than replacing it';
  END IF;
  PERFORM cron.schedule('zeal-human-chat-expiry','* * * * *','SELECT public.human_chat_paid_expire()');
END;
$schedule$;
COMMIT;
