BEGIN READ ONLY;
DO $verify$
DECLARE signature regprocedure;
BEGIN
  FOREACH signature IN ARRAY ARRAY['public.human_chat_store_message(uuid,uuid,uuid,text)'::regprocedure,
      'public.publish_server_event(text,text,jsonb)'::regprocedure]
  LOOP
    IF has_function_privilege('anon', signature, 'EXECUTE') OR has_function_privilege('authenticated', signature, 'EXECUTE')
      OR NOT has_function_privilege('service_role', signature, 'EXECUTE') THEN
      RAISE EXCEPTION 'Unexpected server write privileges for %', signature;
    END IF;
  END LOOP;
  FOREACH signature IN ARRAY ARRAY['public.human_chat_room_access(uuid)'::regprocedure,
      'public.human_chat_history(uuid,timestamptz,uuid,integer)'::regprocedure,
      'public.human_chat_inbox_summary()'::regprocedure, 'public.human_chat_read_state(uuid)'::regprocedure,
      'public.human_chat_mark_read(uuid,uuid)'::regprocedure, 'public.human_chat_own_message(uuid,uuid)'::regprocedure]
  LOOP
    IF has_function_privilege('anon', signature, 'EXECUTE') OR NOT has_function_privilege('authenticated', signature, 'EXECUTE') THEN
      RAISE EXCEPTION 'Unexpected read or receipt privileges for %', signature;
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_class idx ON idx.oid=i.indexrelid JOIN pg_am am ON am.oid=idx.relam
    WHERE i.indrelid = 'public."Message"'::regclass AND i.indisvalid AND i.indisready AND i.indnkeyatts >= 3
      AND i.indpred IS NULL AND i.indexprs IS NULL AND am.amname = 'btree' AND i.indoption[1] = i.indoption[2]
      AND i.indkey[0] = (SELECT attnum FROM pg_attribute WHERE attrelid = i.indrelid AND attname = 'conversationId')
      AND i.indkey[1] = (SELECT attnum FROM pg_attribute WHERE attrelid = i.indrelid AND attname = 'createdAt')
      AND i.indkey[2] = (SELECT attnum FROM pg_attribute WHERE attrelid = i.indrelid AND attname = 'id'))
    OR NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_class idx ON idx.oid=i.indexrelid JOIN pg_am am ON am.oid=idx.relam
    WHERE i.indrelid = 'public."ConversationParticipant"'::regclass AND i.indisvalid AND i.indisready AND i.indnkeyatts >= 2
      AND i.indpred IS NULL AND i.indexprs IS NULL AND am.amname = 'btree'
      AND i.indkey[0] = (SELECT attnum FROM pg_attribute WHERE attrelid = i.indrelid AND attname = 'userId')
      AND i.indkey[1] = (SELECT attnum FROM pg_attribute WHERE attrelid = i.indrelid AND attname = 'conversationId')) THEN
    RAISE EXCEPTION 'Phase 2 indexes are unavailable';
  END IF;
  IF (SELECT count(*) FROM pg_policies WHERE schemaname = 'realtime' AND tablename = 'messages'
    AND policyname IN ('zeal_human_realtime_select','zeal_human_realtime_insert') AND permissive = 'RESTRICTIVE') <> 2 THEN
    RAISE EXCEPTION 'Missing restrictive Realtime policies';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public."Message"'::regclass
    AND t.tgname IN ('trg_broadcast_message','trg_broadcast_message_to_inboxes')
    AND pg_get_triggerdef(t.oid) NOT LIKE '%zeal.human_chat_store%') THEN
    RAISE EXCEPTION 'A legacy broadcast trigger lacks the Human Chat guard';
  END IF;
END;
$verify$;
ROLLBACK;
