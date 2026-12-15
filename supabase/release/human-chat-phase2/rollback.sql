-- Roll back the web version with Human Chat traffic paused before running this.
BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '5s';

DO $check$
BEGIN
  IF to_regprocedure('public.human_chat_send_customer(uuid,uuid,uuid,text,integer)') IS NOT NULL
     OR to_regclass('public."HumanChatAttachment"') IS NOT NULL THEN
    RAISE EXCEPTION 'Phase 2 rollback would break installed billing or attachments; use the coordinated rollback procedure';
  END IF;
END;
$check$;

DO $restore$
DECLARE guarded record; events text;
BEGIN
  FOR guarded IN SELECT t.tgname, t.tgtype, p.proname, n.nspname, pg_get_triggerdef(t.oid) AS definition
    FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE t.tgrelid = 'public."Message"'::regclass AND t.tgname IN ('trg_broadcast_message', 'trg_broadcast_message_to_inboxes')
  LOOP
    IF guarded.definition NOT LIKE '%zeal.human_chat_store%' OR guarded.tgtype NOT IN (5, 29) OR guarded.nspname <> 'public' THEN
      RAISE EXCEPTION 'Review changed broadcast trigger before rollback: %', guarded.tgname;
    END IF;
    events := CASE guarded.tgtype WHEN 29 THEN 'INSERT OR UPDATE OR DELETE' ELSE 'INSERT' END;
    EXECUTE format('DROP TRIGGER %I ON public."Message"', guarded.tgname);
    EXECUTE format('CREATE TRIGGER %I AFTER %s ON public."Message" FOR EACH ROW EXECUTE FUNCTION public.%I()',
      guarded.tgname, events, guarded.proname);
  END LOOP;
END;
$restore$;

DROP TRIGGER zeal_human_chat_room_type ON public."Conversation";
DROP POLICY zeal_human_message_read ON public."Message";
DROP POLICY zeal_human_message_anon_read ON public."Message";
DROP POLICY zeal_human_message_insert ON public."Message";
DROP POLICY zeal_human_message_update ON public."Message";
DROP POLICY zeal_human_message_delete ON public."Message";
DROP POLICY zeal_human_member_read ON public."ConversationParticipant";
DROP POLICY zeal_human_member_anon_read ON public."ConversationParticipant";
DROP POLICY zeal_human_member_insert ON public."ConversationParticipant";
DROP POLICY zeal_human_member_update ON public."ConversationParticipant";
DROP POLICY zeal_human_member_delete ON public."ConversationParticipant";
DROP POLICY zeal_human_realtime_select ON realtime.messages;
DROP POLICY zeal_human_realtime_read ON realtime.messages;
DROP POLICY zeal_human_realtime_insert ON realtime.messages;
DROP POLICY zeal_human_realtime_presence ON realtime.messages;

DROP FUNCTION public.human_chat_store_message(uuid,uuid,uuid,text), public.human_chat_realtime_allowed(text,text),
  public.human_chat_own_message(uuid,uuid), public.human_chat_mark_read(uuid,uuid), public.human_chat_read_state(uuid),
  public.human_chat_inbox_summary(), public.human_chat_history(uuid,timestamptz,uuid,integer), public.human_chat_guard_room_type(),
  public.human_chat_client_legacy_room(uuid), public.human_chat_room_access(uuid), public.human_chat_member(uuid,uuid);
DROP INDEX IF EXISTS public.zeal_human_message_cursor_idx, public.zeal_human_participant_inbox_idx;
-- Retain messages, timestamps and lastReadMessageId so rollback discards no read state.
NOTIFY pgrst, 'reload schema';
COMMIT;
