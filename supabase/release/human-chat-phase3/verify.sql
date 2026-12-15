BEGIN READ ONLY;
DO $verify$
DECLARE fn regprocedure;
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.human_chat_send_customer(uuid,uuid,uuid,text,integer)'::regprocedure,
    'public.human_chat_paid_control(uuid,uuid,uuid,text)'::regprocedure, 'public.human_chat_paid_expire()'::regprocedure]
  LOOP
    IF has_function_privilege('anon',fn,'EXECUTE') OR has_function_privilege('authenticated',fn,'EXECUTE')
       OR NOT has_function_privilege('service_role',fn,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected billing ACL for %',fn; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM (VALUES ('anon'),('authenticated')) roles(role_name)
      CROSS JOIN (VALUES ('public."HumanChatPaidSession"'),('public."HumanChatChargedMinute"'),('public."HumanChatBillingPolicy"')) tables(table_name)
      WHERE has_table_privilege(roles.role_name,tables.table_name,'SELECT,INSERT,UPDATE,DELETE')) THEN
    RAISE EXCEPTION 'Client role has direct billing table privileges';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_index WHERE indexrelid='public.zeal_human_chat_one_open_payer'::regclass AND indisunique AND indisvalid) THEN
    RAISE EXCEPTION 'Missing active-session uniqueness';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public."CallSession"'::regclass
      AND tgname='zeal_human_chat_block_legacy_start' AND tgenabled='O') THEN
    RAISE EXCEPTION 'Legacy Human Chat start guard is missing';
  END IF;
END;
$verify$;
SELECT EXISTS (SELECT 1 FROM public."HumanChatBillingPolicy" WHERE enabled) AS paid_starts_enabled;
ROLLBACK;
