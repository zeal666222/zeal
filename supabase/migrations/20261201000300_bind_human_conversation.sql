BEGIN;
SET LOCAL search_path = pg_catalog;

CREATE OR REPLACE FUNCTION public.open_human_conversation(actor uuid, partner uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE room_id uuid;
BEGIN
  IF auth.uid() IS NULL OR actor IS DISTINCT FROM auth.uid() OR partner IS NULL OR partner = actor THEN
    RAISE EXCEPTION 'Conversation participant required' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public."User" WHERE id = partner) THEN
    RAISE EXCEPTION 'Conversation partner not found' USING ERRCODE = 'P0002';
  END IF;

  -- Normalize the pair so even requests arriving from opposite ends serialize.
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'human-conversation:' || least(actor, partner)::text || ':' || greatest(actor, partner)::text, 0
  ));
  SELECT c.id INTO room_id
  FROM public."Conversation" c
  JOIN public."ConversationParticipant" a ON a."conversationId" = c.id AND a."userId" = actor
  JOIN public."ConversationParticipant" b ON b."conversationId" = c.id AND b."userId" = partner
  WHERE c."isGroup" = false AND (
    SELECT count(*) FROM public."ConversationParticipant" p WHERE p."conversationId" = c.id
  ) = 2
  ORDER BY c."createdAt", c.id
  LIMIT 1;

  IF room_id IS NULL THEN
    INSERT INTO public."Conversation" ("isGroup") VALUES (false) RETURNING id INTO room_id;
    INSERT INTO public."ConversationParticipant" ("conversationId", "userId")
    VALUES (room_id, actor), (room_id, partner);
  END IF;
  RETURN room_id;
END;
$$;
REVOKE ALL ON FUNCTION public.open_human_conversation(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.open_human_conversation(uuid, uuid) TO authenticated;

-- Preserve UUID and JSON return shapes and all existing named parameters.
DO $$
DECLARE entry record;
DECLARE body text;
BEGIN
  FOR entry IN
    SELECT p.oid::regprocedure AS signature, pg_get_function_arguments(p.oid) AS args,
           p.prorettype::regtype AS result, p.proargtypes::regtype[] AS types
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_or_create_conversation' AND p.prokind = 'f'
  LOOP
    IF cardinality(entry.types) <> 2
       OR NOT (entry.types <@ ARRAY['text'::regtype, 'uuid'::regtype])
       OR entry.result NOT IN ('uuid'::regtype, 'jsonb'::regtype) THEN
      RAISE EXCEPTION 'Unrecognized conversation RPC contract: %', entry.signature;
    END IF;
    body := 'SELECT public.open_human_conversation($1::uuid, $2::uuid)';
    IF entry.result = 'jsonb'::regtype THEN
      body := 'SELECT jsonb_build_object(''success'', true, ''conversationId'', public.open_human_conversation($1::uuid, $2::uuid), ''isAI'', false)';
    END IF;
    EXECUTE format(
      'CREATE OR REPLACE FUNCTION public.get_or_create_conversation(%s) RETURNS %s LANGUAGE sql SECURITY INVOKER SET search_path = %L AS %L',
      entry.args, entry.result, '', body
    );
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', entry.signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', entry.signature);
  END LOOP;
END;
$$;

-- Preserve the billing RPC contract while binding both the subject and membership.
DO $$
BEGIN
  IF to_regprocedure('public.auto_start_chat_billing_unchecked(uuid,uuid)') IS NULL THEN
    ALTER FUNCTION public.auto_start_chat_billing(uuid, uuid) RENAME TO auto_start_chat_billing_unchecked;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.auto_start_chat_billing_unchecked(uuid, uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.auto_start_chat_billing(p_conversation_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid()
     OR public.user_is_in_conversation(p_conversation_id) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Conversation participant required' USING ERRCODE = '42501';
  END IF;
  RETURN public.auto_start_chat_billing_unchecked(p_conversation_id, p_user_id);
END;
$$;
REVOKE ALL ON FUNCTION public.auto_start_chat_billing(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.auto_start_chat_billing(uuid, uuid) TO authenticated;

-- Server-owned session operations with explicit IDs are unavailable as client RPCs.
DO $$
DECLARE target regprocedure;
BEGIN
  FOR target IN
    SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname IN ('end_call_session', 'resume_session') AND p.prokind = 'f'
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', target);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', target);
    IF has_function_privilege('authenticated', target, 'EXECUTE') OR has_function_privilege('anon', target, 'EXECUTE') THEN
      RAISE EXCEPTION 'Client execution grants remain for %', target;
    END IF;
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
