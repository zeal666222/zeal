BEGIN;

DO $preflight$
BEGIN
  IF to_regprocedure('public.human_chat_send_customer(uuid,uuid,uuid,text,integer)') IS NULL
    OR to_regprocedure('public.human_chat_store_message(uuid,uuid,uuid,text)') IS NULL
    OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'storage.objects'::regclass AND relrowsecurity)
    OR NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'storage.buckets'::regclass AND relrowsecurity)
    OR EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'human-chat-private' OR name = 'human-chat-private') THEN
    RAISE EXCEPTION 'Human Chat attachment prerequisites or bucket ownership require review';
  END IF;
END;
$preflight$;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('human-chat-private', 'human-chat-private', false, 4194304,
  ARRAY['image/png','image/jpeg','image/webp','text/plain']);

-- Guard this bucket even where an existing policy grants broad access.
CREATE POLICY zeal_human_chat_storage_server_only ON storage.objects AS RESTRICTIVE
FOR ALL TO anon, authenticated USING (bucket_id <> 'human-chat-private')
WITH CHECK (bucket_id <> 'human-chat-private');
CREATE POLICY zeal_human_chat_bucket_server_only ON storage.buckets AS RESTRICTIVE
FOR ALL TO anon, authenticated USING (id <> 'human-chat-private' AND name <> 'human-chat-private')
WITH CHECK (id <> 'human-chat-private' AND name <> 'human-chat-private');

CREATE TABLE public."HumanChatAttachment" (
  id uuid PRIMARY KEY,
  room_id uuid NOT NULL,
  uploader_id uuid NOT NULL,
  message_id uuid REFERENCES public."Message"(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 180),
  mime text NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/webp','text/plain')),
  size integer NOT NULL CHECK (size BETWEEN 1 AND 4194304),
  digest text NOT NULL CHECK (digest ~ '^[a-f0-9]{64}$'),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','ready','deleting')),
  created_at timestamptz NOT NULL DEFAULT now(),
  cleanup_after timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  CHECK (message_id IS NULL OR state = 'ready')
);
CREATE INDEX zeal_human_chat_attachment_message ON public."HumanChatAttachment"(message_id) WHERE message_id IS NOT NULL;
CREATE INDEX zeal_human_chat_attachment_cleanup ON public."HumanChatAttachment"(cleanup_after) WHERE message_id IS NULL;
ALTER TABLE public."HumanChatAttachment" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."HumanChatAttachment" FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public."HumanChatAttachment" TO service_role;

CREATE FUNCTION public.human_chat_attachment_list(p_room uuid, p_messages uuid[])
RETURNS TABLE (message_id uuid, id uuid, name text, mime text, size integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $sql$
  SELECT a.message_id, a.id, a.name, a.mime, a.size
  FROM public."HumanChatAttachment" a JOIN public."Message" m ON m.id = a.message_id
  WHERE cardinality(p_messages) <= 200 AND a.message_id = ANY(p_messages)
    AND a.room_id = p_room AND m."conversationId" = p_room AND m."deletedAt" IS NULL
    AND public.human_chat_member(p_room, auth.uid())
  ORDER BY a.created_at, a.id;
$sql$;

CREATE FUNCTION public.human_chat_attachment_access(p_room uuid, p_attachment uuid)
RETURNS TABLE (id uuid, name text, mime text, size integer, digest text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $sql$
  SELECT a.id, a.name, a.mime, a.size, a.digest
  FROM public."HumanChatAttachment" a JOIN public."Message" m ON m.id = a.message_id
  WHERE a.id = p_attachment AND a.room_id = p_room
    AND m."conversationId" = p_room AND m."deletedAt" IS NULL
    AND public.human_chat_member(p_room, auth.uid());
$sql$;

CREATE FUNCTION public.human_chat_send_with_attachments(
  p_room uuid, p_actor uuid, p_message uuid, p_content text, p_attachments uuid[],
  p_customer boolean, p_accepted_rate_paise integer
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $sql$
DECLARE
  ids uuid[];
  saved_ids uuid[];
  draft public."HumanChatAttachment"%ROWTYPE;
  result jsonb;
  descriptors jsonb;
  ready_count integer := 0;
  is_retry boolean;
BEGIN
  IF NOT public.human_chat_member(p_room, p_actor) THEN RETURN jsonb_build_object('error','forbidden'); END IF;
  SELECT ARRAY(SELECT DISTINCT value FROM unnest(p_attachments) value ORDER BY value) INTO ids;
  IF p_message IS NULL OR p_content IS NULL OR char_length(p_content) > 4000
    OR cardinality(ids) <> coalesce(cardinality(p_attachments), 0) OR cardinality(ids) > 5
    OR array_position(ids, NULL::uuid) IS NOT NULL OR (btrim(p_content) = '' AND cardinality(ids) = 0) THEN
    RETURN jsonb_build_object('error','invalid_attachments');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('human-chat-message:' || p_message::text, 0));
  SELECT EXISTS (SELECT 1 FROM public."Message" WHERE id = p_message) INTO is_retry;
  IF is_retry THEN
    SELECT ARRAY(SELECT a.id FROM public."HumanChatAttachment" a WHERE a.message_id = p_message ORDER BY a.id) INTO saved_ids;
    IF saved_ids <> ids THEN RETURN jsonb_build_object('error','message_conflict'); END IF;
  ELSE
    FOR draft IN SELECT * FROM public."HumanChatAttachment" a WHERE a.id = ANY(ids) ORDER BY a.id FOR UPDATE LOOP
      IF draft.uploader_id <> p_actor OR draft.room_id <> p_room OR draft.state <> 'ready'
        OR draft.message_id IS NOT NULL OR draft.cleanup_after <= now() THEN
        RETURN jsonb_build_object('error','attachments_unavailable');
      END IF;
      ready_count := ready_count + 1;
    END LOOP;
    IF ready_count <> cardinality(ids) THEN RETURN jsonb_build_object('error','attachments_unavailable'); END IF;
  END IF;

  -- Keep the Phase 3 transaction and billing policy exactly as before.
  p_content := coalesce(nullif(btrim(p_content), ''), '[Attachment]');
  IF p_customer THEN
    result := public.human_chat_send_customer(p_room, p_actor, p_message, p_content, p_accepted_rate_paise);
  ELSE
    result := jsonb_build_object('message', public.human_chat_store_message(p_room, p_actor, p_message, p_content));
  END IF;
  IF coalesce(jsonb_typeof(result->'message'), '') <> 'object' THEN
    RETURN coalesce(NULLIF(result, '{"message":null}'::jsonb), jsonb_build_object('error','message_conflict'));
  END IF;
  IF NOT is_retry THEN
    UPDATE public."HumanChatAttachment" SET message_id = p_message WHERE id = ANY(ids);
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'mime', a.mime, 'size', a.size)
    ORDER BY a.created_at, a.id), '[]'::jsonb)
    INTO descriptors FROM public."HumanChatAttachment" a WHERE a.message_id = p_message;
  RETURN jsonb_set(result, '{message,attachments}', descriptors);
END;
$sql$;

CREATE FUNCTION public.human_chat_claim_orphan_uploads()
RETURNS TABLE (id uuid, room_id uuid, cleanup_after timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $sql$
  WITH claim AS (
    SELECT a.id FROM public."HumanChatAttachment" a WHERE a.message_id IS NULL AND a.cleanup_after <= now()
    ORDER BY a.cleanup_after, a.id LIMIT 25 FOR UPDATE SKIP LOCKED
  )
  UPDATE public."HumanChatAttachment" a SET state = 'deleting', cleanup_after = now() + interval '15 minutes'
  FROM claim WHERE a.id = claim.id RETURNING a.id, a.room_id, a.cleanup_after;
$sql$;

REVOKE ALL ON FUNCTION public.human_chat_attachment_list(uuid,uuid[]),
  public.human_chat_attachment_access(uuid,uuid), public.human_chat_send_with_attachments(uuid,uuid,uuid,text,uuid[],boolean,integer),
  public.human_chat_claim_orphan_uploads() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.human_chat_attachment_list(uuid,uuid[]), public.human_chat_attachment_access(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.human_chat_send_with_attachments(uuid,uuid,uuid,text,uuid[],boolean,integer),
  public.human_chat_claim_orphan_uploads() TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
