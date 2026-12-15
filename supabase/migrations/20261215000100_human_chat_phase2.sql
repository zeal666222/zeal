-- Primary zeal-dev only. Run the adjacent release preflight independently first.
BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '5s';

DO $preflight$
BEGIN
  IF (SELECT count(*) FROM pg_attribute WHERE attrelid = 'public."Message"'::regclass
        AND attname IN ('id', 'conversationId', 'senderId') AND atttypid = 'uuid'::regtype AND NOT attisdropped) <> 3
    OR NOT EXISTS (SELECT 1 FROM pg_constraint k JOIN pg_attribute a
      ON a.attrelid = k.conrelid AND a.attname = 'id'
      WHERE k.conrelid = 'public."Message"'::regclass AND k.contype = 'p' AND k.conkey = ARRAY[a.attnum])
    OR (SELECT count(*) FROM pg_attribute WHERE attrelid = 'public."Message"'::regclass
        AND attname IN ('createdAt', 'editedAt', 'deletedAt') AND atttypid = 'timestamptz'::regtype AND NOT attisdropped) <> 3
    OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public."ConversationParticipant"'::regclass
        AND attname = 'lastReadAt' AND atttypid = 'timestamptz'::regtype AND NOT attisdropped)
    OR NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public."ConversationParticipant"'::regclass
        AND k.contype IN ('p', 'u') AND cardinality(k.conkey) = 2 AND k.conkey @> ARRAY(
          SELECT a.attnum FROM pg_attribute a WHERE a.attrelid = k.conrelid
            AND a.attname IN ('conversationId', 'userId') AND a.atttypid = 'uuid'::regtype AND NOT a.attisdropped)
        AND (SELECT count(*) FROM pg_attribute a WHERE a.attrelid = k.conrelid
          AND a.attname IN ('conversationId', 'userId') AND a.atttypid = 'uuid'::regtype AND NOT a.attisdropped) = 2) THEN
    RAISE EXCEPTION 'Unexpected Human Chat UUID or timestamp contract';
  END IF;
  IF (SELECT count(*) FROM pg_class WHERE oid IN ('public."Message"'::regclass,
        'public."ConversationParticipant"'::regclass, 'realtime.messages'::regclass) AND relrowsecurity) <> 3
    OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'realtime.messages'::regclass
        AND attname = 'extension' AND NOT attisdropped)
    OR to_regprocedure('realtime.send(jsonb,text,text,boolean)') IS NULL
    OR NOT has_table_privilege('authenticated', 'realtime.messages', 'SELECT')
    OR NOT has_table_privilege('authenticated', 'realtime.messages', 'INSERT')
    OR to_regprocedure('public.publish_server_event(text,text,jsonb)') IS NULL
    OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname IN ('publish_server_event', 'safe_broadcast')
        AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))) THEN
    RAISE EXCEPTION 'Realtime RLS, transport or server-only publisher contract differs from preflight';
  END IF;
END
$preflight$;

ALTER TABLE public."ConversationParticipant" ADD COLUMN IF NOT EXISTS "lastReadMessageId" uuid;
DO $cursor_column$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'public."ConversationParticipant"'::regclass
      AND attname = 'lastReadMessageId' AND atttypid = 'uuid'::regtype AND NOT attisdropped) THEN
    RAISE EXCEPTION 'Unexpected lastReadMessageId type';
  END IF;
END
$cursor_column$;
DO $indexes$
DECLARE messages regclass := 'public."Message"'::regclass; members regclass := 'public."ConversationParticipant"'::regclass;
BEGIN
  IF to_regclass('public.zeal_human_message_cursor_idx') IS NOT NULL OR to_regclass('public.zeal_human_participant_inbox_idx') IS NOT NULL THEN
    RAISE EXCEPTION 'Phase 2 index names already exist; review ownership before migration';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_class idx ON idx.oid = i.indexrelid JOIN pg_am am ON am.oid = idx.relam
    WHERE i.indrelid = messages AND i.indisvalid AND i.indisready AND i.indnkeyatts >= 3 AND am.amname = 'btree'
      AND i.indpred IS NULL AND i.indexprs IS NULL AND i.indoption[1] = i.indoption[2]
      AND i.indkey[0] = (SELECT attnum FROM pg_attribute WHERE attrelid = messages AND attname = 'conversationId')
      AND i.indkey[1] = (SELECT attnum FROM pg_attribute WHERE attrelid = messages AND attname = 'createdAt')
      AND i.indkey[2] = (SELECT attnum FROM pg_attribute WHERE attrelid = messages AND attname = 'id')) THEN
    CREATE INDEX zeal_human_message_cursor_idx ON public."Message" ("conversationId", "createdAt" DESC, id DESC);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_class idx ON idx.oid = i.indexrelid JOIN pg_am am ON am.oid = idx.relam
    WHERE i.indrelid = members AND i.indisvalid AND i.indisready AND i.indnkeyatts >= 2 AND am.amname = 'btree'
      AND i.indpred IS NULL AND i.indexprs IS NULL
      AND i.indkey[0] = (SELECT attnum FROM pg_attribute WHERE attrelid = members AND attname = 'userId')
      AND i.indkey[1] = (SELECT attnum FROM pg_attribute WHERE attrelid = members AND attname = 'conversationId')) THEN
    CREATE INDEX zeal_human_participant_inbox_idx ON public."ConversationParticipant" ("userId", "conversationId");
  END IF;
END;
$indexes$;

CREATE FUNCTION public.human_chat_member(p_room uuid, p_actor uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $sql$
  SELECT EXISTS (
    SELECT 1 FROM public."Conversation" c JOIN public."ConversationParticipant" cp ON cp."conversationId" = c.id
    WHERE c.id = p_room AND cp."userId" = p_actor
      AND coalesce(c.metadata->>'aiConsultantId', '') = '' AND coalesce(c.metadata->>'type', '') <> 'ai'
  );
$sql$;

CREATE FUNCTION public.human_chat_room_access(p_room uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $sql$
  SELECT public.human_chat_member(p_room, auth.uid());
$sql$;

CREATE FUNCTION public.human_chat_client_legacy_room(p_room uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $sql$
  SELECT p_room IS NULL OR EXISTS (
    SELECT 1 FROM public."Conversation" c JOIN public."ConversationParticipant" cp ON cp."conversationId" = c.id
    WHERE c.id = p_room AND cp."userId" = auth.uid()
      AND (coalesce(c.metadata->>'aiConsultantId', '') <> '' OR c.metadata->>'type' = 'ai')
  );
$sql$;

-- Restrictive policies survive older permissive sender or participant policies.
-- Backend entry points own the Human Chat write boundary and legacy reads stay available.
CREATE POLICY zeal_human_message_insert ON public."Message" AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (public.human_chat_client_legacy_room("conversationId"));
CREATE POLICY zeal_human_message_read ON public."Message" AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.human_chat_client_legacy_room("conversationId") OR ("deletedAt" IS NULL AND public.human_chat_room_access("conversationId")));
CREATE POLICY zeal_human_message_anon_read ON public."Message" AS RESTRICTIVE FOR SELECT TO anon
  USING ("conversationId" IS NULL);
CREATE POLICY zeal_human_message_update ON public."Message" AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (public.human_chat_client_legacy_room("conversationId")) WITH CHECK (public.human_chat_client_legacy_room("conversationId"));
CREATE POLICY zeal_human_message_delete ON public."Message" AS RESTRICTIVE FOR DELETE TO anon, authenticated
  USING (public.human_chat_client_legacy_room("conversationId"));
CREATE POLICY zeal_human_member_insert ON public."ConversationParticipant" AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (public.human_chat_client_legacy_room("conversationId"));
CREATE POLICY zeal_human_member_read ON public."ConversationParticipant" AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.human_chat_client_legacy_room("conversationId") OR public.human_chat_room_access("conversationId"));
CREATE POLICY zeal_human_member_anon_read ON public."ConversationParticipant" AS RESTRICTIVE FOR SELECT TO anon USING (false);
CREATE POLICY zeal_human_member_update ON public."ConversationParticipant" AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (public.human_chat_client_legacy_room("conversationId")) WITH CHECK (public.human_chat_client_legacy_room("conversationId"));
CREATE POLICY zeal_human_member_delete ON public."ConversationParticipant" AS RESTRICTIVE FOR DELETE TO anon, authenticated
  USING (public.human_chat_client_legacy_room("conversationId"));

CREATE FUNCTION public.human_chat_guard_room_type()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $sql$
BEGIN
  IF current_user IN ('anon', 'authenticated') AND (
    coalesce(NEW.metadata->>'aiConsultantId', '') <> coalesce(OLD.metadata->>'aiConsultantId', '')
    OR (coalesce(NEW.metadata->>'type', '') = 'ai') <> (coalesce(OLD.metadata->>'type', '') = 'ai')
  ) THEN
    RAISE EXCEPTION 'Conversation type is server-managed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$sql$;
CREATE TRIGGER zeal_human_chat_room_type BEFORE UPDATE OF metadata ON public."Conversation"
  FOR EACH ROW EXECUTE FUNCTION public.human_chat_guard_room_type();

CREATE FUNCTION public.human_chat_history(p_room uuid, p_before_at timestamptz DEFAULT NULL, p_before_id uuid DEFAULT NULL, p_limit integer DEFAULT 50)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $sql$
  WITH access AS MATERIALIZED (SELECT public.human_chat_member(p_room, auth.uid()) AS allowed),
  page AS MATERIALIZED (
    SELECT m.id, m."conversationId", m."senderId",
      CASE WHEN m."deletedAt" IS NULL THEN m.content ELSE '[Message deleted]' END AS content,
      m.type, m."createdAt", m."editedAt", m."deletedAt"
    FROM public."Message" m JOIN access ON access.allowed
    WHERE m."conversationId" = p_room AND NOT (p_before_at IS NULL AND p_before_id IS NOT NULL)
      AND (p_before_at IS NULL OR CASE WHEN p_before_id IS NULL THEN m."createdAt" < p_before_at
        ELSE (m."createdAt", m.id) < (p_before_at, p_before_id) END)
    ORDER BY m."createdAt" DESC, m.id DESC
    LIMIT least(greatest(coalesce(p_limit, 50), 1), 200) + 1
  )
  SELECT jsonb_build_object('isParticipant', allowed,
    'hasMore', (SELECT count(*) FROM page) > least(greatest(coalesce(p_limit, 50), 1), 200),
    'messages', coalesce((SELECT jsonb_agg(to_jsonb(selected) ORDER BY selected."createdAt" DESC, selected.id DESC)
      FROM (SELECT * FROM page ORDER BY "createdAt" DESC, id DESC LIMIT least(greatest(coalesce(p_limit, 50), 1), 200)) selected), '[]'::jsonb))
  FROM access;
$sql$;

CREATE FUNCTION public.human_chat_inbox_summary()
RETURNS TABLE (id uuid, "lastMessageId" uuid, "lastMessageAt" timestamptz, "lastMessageText" text, "lastMessageSenderId" uuid, "unreadCount" bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $sql$
  SELECT own."conversationId", latest.id, latest."createdAt", left(latest.content, 120), latest."senderId", unread.total
  FROM public."ConversationParticipant" own JOIN public."Conversation" c ON c.id = own."conversationId"
  LEFT JOIN LATERAL (
    SELECT m.id, m."createdAt", m.content, m."senderId" FROM public."Message" m
    WHERE m."conversationId" = own."conversationId" AND m."deletedAt" IS NULL
    ORDER BY m."createdAt" DESC, m.id DESC LIMIT 1
  ) latest ON true
  CROSS JOIN LATERAL (
    SELECT count(*) AS total FROM public."Message" m
    WHERE m."conversationId" = own."conversationId" AND m."deletedAt" IS NULL AND m."senderId" <> own."userId"
      AND (own."lastReadAt" IS NULL OR m."createdAt" > own."lastReadAt"
           OR (m."createdAt" = own."lastReadAt" AND m.id > own."lastReadMessageId"))
  ) unread
  WHERE own."userId" = auth.uid() AND coalesce(c.metadata->>'aiConsultantId', '') = '' AND coalesce(c.metadata->>'type', '') <> 'ai';
$sql$;

CREATE FUNCTION public.human_chat_read_state(p_room uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $sql$
  SELECT CASE WHEN public.human_chat_member(p_room, auth.uid()) THEN coalesce((
    SELECT jsonb_agg(jsonb_build_object('userId', cp."userId", 'lastReadAt', cp."lastReadAt", 'lastReadMessageId', cp."lastReadMessageId"))
    FROM public."ConversationParticipant" cp WHERE cp."conversationId" = p_room
  ), '[]'::jsonb) END;
$sql$;

CREATE FUNCTION public.human_chat_mark_read(p_room uuid, p_message uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $sql$
DECLARE actor uuid := auth.uid(); stamp timestamptz;
BEGIN
  IF NOT public.human_chat_member(p_room, actor) THEN RETURN false; END IF;
  SELECT m."createdAt" INTO stamp FROM public."Message" m WHERE m.id = p_message AND m."conversationId" = p_room;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public."ConversationParticipant" cp SET "lastReadAt" = stamp, "lastReadMessageId" = p_message
    WHERE cp."conversationId" = p_room AND cp."userId" = actor
      AND (cp."lastReadAt" IS NULL OR cp."lastReadAt" < stamp
           OR (cp."lastReadAt" = stamp AND cp."lastReadMessageId" < p_message));
  RETURN true;
END;
$sql$;

CREATE FUNCTION public.human_chat_own_message(p_room uuid, p_message uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $sql$
  SELECT jsonb_build_object('id', m.id, 'conversationId', m."conversationId", 'senderId', m."senderId",
    'content', m.content, 'type', m.type, 'createdAt', m."createdAt")
  FROM public."Message" m WHERE m.id = p_message AND m."conversationId" = p_room
    AND m."senderId" = auth.uid() AND m."deletedAt" IS NULL AND public.human_chat_member(p_room, auth.uid());
$sql$;

CREATE FUNCTION public.human_chat_realtime_allowed(p_topic text, p_extension text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $sql$
DECLARE actor uuid := auth.uid(); room_key text := split_part(p_topic, ':', 2);
BEGIN
  IF actor IS NULL THEN RETURN false; END IF;
  IF p_topic = 'user:' || actor::text || ':inbox' AND p_extension = 'broadcast' THEN RETURN true; END IF;
  IF room_key !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN RETURN false; END IF;
  IF p_topic = 'chat-presence:' || room_key AND p_extension = 'presence' THEN
    RETURN public.human_chat_member(room_key::uuid, actor);
  END IF;
  IF p_topic = 'room:' || room_key || ':messages' AND p_extension = 'broadcast' THEN
    RETURN EXISTS (SELECT 1 FROM public."ConversationParticipant" cp WHERE cp."conversationId" = room_key::uuid AND cp."userId" = actor);
  END IF;
  RETURN false;
END;
$sql$;

-- The private typing namespace is outside the old server-topic write denylist.
-- Its only browser-writable extension is Presence, including under older policies.
CREATE POLICY zeal_human_realtime_select ON realtime.messages AS RESTRICTIVE FOR SELECT TO anon, authenticated USING (
  CASE WHEN realtime.topic() LIKE 'presence:room:%:typing' THEN false
    WHEN realtime.topic() LIKE 'chat-presence:%' OR realtime.topic() LIKE 'room:%:messages' OR realtime.topic() LIKE 'user:%:inbox'
      THEN public.human_chat_realtime_allowed(realtime.topic(), extension::text)
    ELSE true END
);
CREATE POLICY zeal_human_realtime_read ON realtime.messages FOR SELECT TO authenticated
  USING (public.human_chat_realtime_allowed(realtime.topic(), extension::text));
CREATE POLICY zeal_human_realtime_insert ON realtime.messages AS RESTRICTIVE FOR INSERT TO anon, authenticated WITH CHECK (
  CASE WHEN realtime.topic() LIKE 'presence:room:%:typing' OR realtime.topic() LIKE 'room:%:messages' OR realtime.topic() LIKE 'user:%:inbox' THEN false
    WHEN realtime.topic() LIKE 'chat-presence:%' THEN public.human_chat_realtime_allowed(realtime.topic(), extension::text)
    ELSE true END
);
CREATE POLICY zeal_human_realtime_presence ON realtime.messages FOR INSERT TO authenticated
  WITH CHECK (realtime.topic() LIKE 'chat-presence:%' AND public.human_chat_realtime_allowed(realtime.topic(), extension::text));

-- Check known legacy triggers before adding a guard to them. Their original
-- function and behavior remain in place for writes outside the Human Chat RPC.
DO $triggers$
DECLARE old_trigger record; events text;
BEGIN
  FOR old_trigger IN SELECT t.tgname, t.tgtype, t.tgenabled, t.tgqual, t.tgnargs, t.tgconstraint,
      t.tgattr, t.tgoldtable, t.tgnewtable, n.nspname AS schema_name, p.proname
    FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE t.tgrelid = 'public."Message"'::regclass AND NOT t.tgisinternal
      AND (t.tgname IN ('trg_broadcast_message', 'trg_broadcast_message_to_inboxes') OR p.prosrc ~* 'broadcast|realtime[.]send')
  LOOP
    IF old_trigger.tgname NOT IN ('trg_broadcast_message', 'trg_broadcast_message_to_inboxes')
      OR old_trigger.schema_name <> 'public' OR old_trigger.proname NOT IN ('broadcast_message_changes', 'broadcast_message_to_inboxes', 'trg_fn_message_broadcast', 'broadcast_new_message')
      OR old_trigger.tgtype NOT IN (5, 29) OR old_trigger.tgenabled <> 'O' OR old_trigger.tgqual IS NOT NULL
      OR old_trigger.tgnargs <> 0 OR old_trigger.tgconstraint <> 0 OR cardinality(old_trigger.tgattr) <> 0
      OR old_trigger.tgoldtable IS NOT NULL OR old_trigger.tgnewtable IS NOT NULL THEN
      RAISE EXCEPTION 'Unreviewed Message broadcast trigger: %', old_trigger.tgname;
    END IF;
    EXECUTE format('DROP TRIGGER %I ON public."Message"', old_trigger.tgname);
    events := CASE old_trigger.tgtype WHEN 29 THEN 'INSERT OR UPDATE OR DELETE' ELSE 'INSERT' END;
    EXECUTE format($fmt$CREATE TRIGGER %I AFTER %s ON public."Message" FOR EACH ROW
      WHEN (current_setting('zeal.human_chat_store', true) IS DISTINCT FROM 'on') EXECUTE FUNCTION public.%I()$fmt$,
      old_trigger.tgname, events, old_trigger.proname);
  END LOOP;
END;
$triggers$;

CREATE FUNCTION public.human_chat_store_message(p_room uuid, p_sender uuid, p_message uuid, p_content text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $sql$
DECLARE row_data public."Message"%ROWTYPE; event jsonb; member uuid; prior text;
BEGIN
  IF p_message IS NULL OR p_content IS NULL OR char_length(p_content) NOT BETWEEN 1 AND 4000 OR btrim(p_content) = ''
    OR NOT public.human_chat_member(p_room, p_sender) THEN RETURN NULL; END IF;

  prior := current_setting('zeal.human_chat_store', true);
  PERFORM set_config('zeal.human_chat_store', 'on', true);
  INSERT INTO public."Message" (id, "conversationId", "senderId", content, type)
    VALUES (p_message, p_room, p_sender, p_content, 'text') ON CONFLICT (id) DO NOTHING RETURNING * INTO row_data;
  PERFORM set_config('zeal.human_chat_store', coalesce(prior, ''), true);

  IF row_data.id IS NULL THEN
    SELECT * INTO row_data FROM public."Message" m WHERE m.id = p_message AND m."conversationId" = p_room
      AND m."senderId" = p_sender AND m.content = p_content AND m."deletedAt" IS NULL;
    IF NOT FOUND THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('id', row_data.id, 'conversationId', row_data."conversationId", 'senderId', row_data."senderId",
      'content', row_data.content, 'type', row_data.type, 'createdAt', row_data."createdAt");
  END IF;

  event := jsonb_build_object('id', row_data.id, 'conversationId', row_data."conversationId", 'senderId', row_data."senderId",
    'content', row_data.content, 'type', row_data.type, 'createdAt', row_data."createdAt");
  BEGIN
    PERFORM realtime.send(jsonb_build_object('type', 'INSERT', 'record', event), 'INSERT', 'room:' || p_room::text || ':messages', true);
    FOR member IN SELECT cp."userId" FROM public."ConversationParticipant" cp WHERE cp."conversationId" = p_room LOOP
      PERFORM realtime.send(jsonb_build_object('type', 'INSERT', 'record', event || jsonb_build_object('content', left(row_data.content, 120))),
        'INSERT', 'user:' || member::text || ':inbox', true);
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Human Chat broadcast failed (SQLSTATE %); history recovery remains available', SQLSTATE;
  END;
  RETURN event;
END;
$sql$;

REVOKE ALL ON FUNCTION public.human_chat_member(uuid,uuid), public.human_chat_room_access(uuid), public.human_chat_client_legacy_room(uuid), public.human_chat_guard_room_type(),
  public.human_chat_history(uuid,timestamptz,uuid,integer), public.human_chat_inbox_summary(),
  public.human_chat_read_state(uuid), public.human_chat_mark_read(uuid,uuid), public.human_chat_own_message(uuid,uuid),
  public.human_chat_realtime_allowed(text,text), public.human_chat_store_message(uuid,uuid,uuid,text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.human_chat_client_legacy_room(uuid), public.human_chat_realtime_allowed(text,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.human_chat_room_access(uuid), public.human_chat_history(uuid,timestamptz,uuid,integer), public.human_chat_inbox_summary(),
  public.human_chat_read_state(uuid), public.human_chat_mark_read(uuid,uuid), public.human_chat_own_message(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.human_chat_store_message(uuid,uuid,uuid,text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
