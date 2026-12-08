-- REVIEW ONLY. zeal-dev only. Coordinate with the application changes.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5s';

DO $preflight$
BEGIN
  IF current_user <> 'postgres' OR NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = current_user AND rolbypassrls
  ) OR to_regprocedure('auth.uid()') IS NULL THEN
    RAISE EXCEPTION 'Unexpected function owner or missing auth.uid()';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_proc AS p
    JOIN pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname IN (
      'user_is_in_conversation', 'chat_read_inbox', 'chat_read_history'
    )
  ) THEN
    RAISE EXCEPTION 'A proposed function name is already in use';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class AS c
    WHERE c.oid IN ('public."Conversation"'::regclass,
                    'public."ConversationParticipant"'::regclass,
                    'public."Message"'::regclass)
      AND (c.relowner <> 'postgres'::regrole OR NOT c.relrowsecurity
           OR c.relforcerowsecurity
           OR EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = c.oid)
           OR EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = c.oid AND NOT tgisinternal))
  ) THEN
    RAISE EXCEPTION 'Chat ownership, RLS, policies or triggers differ from the reviewed baseline';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname IN ('anon', 'authenticated')
      AND (rolsuper OR rolbypassrls)
  ) OR EXISTS (
    SELECT 1 FROM pg_class AS c
    CROSS JOIN (VALUES ('anon'::regrole), ('authenticated'::regrole)) AS r(role_oid)
    WHERE c.oid IN ('public."Conversation"'::regclass,
                    'public."ConversationParticipant"'::regclass,
                    'public."Message"'::regclass)
      AND has_any_column_privilege(r.role_oid, c.oid, 'SELECT')
  ) THEN
    RAISE EXCEPTION 'Unexpected client bypass capability or preexisting chat SELECT access';
  END IF;
END;
$preflight$;

CREATE FUNCTION public.user_is_in_conversation(p_conversation_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $sql$
  SELECT EXISTS (
    SELECT 1 FROM public."ConversationParticipant" AS member
    WHERE member."conversationId" = p_conversation_id
      AND member."userId" = (SELECT auth.uid())
  );
$sql$;

CREATE FUNCTION public.chat_read_inbox(p_conversation_id uuid DEFAULT NULL)
RETURNS TABLE (
  id uuid, metadata jsonb, "lastMessageAt" timestamptz, "lastMessageText" text,
  partners jsonb, "isGroup" boolean, title text, "createdAt" timestamptz,
  "updatedAt" timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $sql$
  WITH caller AS MATERIALIZED (SELECT auth.uid() AS uid)
  SELECT c.id,
         CASE WHEN jsonb_typeof(c.metadata->'aiConsultantId') = 'string'
                   AND c.metadata->>'aiConsultantId' <> ''
              THEN jsonb_build_object('aiConsultantId', c.metadata->>'aiConsultantId')
         END,
         c."lastMessageAt", preview.content,
         CASE WHEN partner."userId" IS NULL THEN '[]'::jsonb
              ELSE jsonb_build_array(jsonb_build_object('userId', partner."userId"))
         END,
         c."isGroup", c.title, c."createdAt", c."updatedAt"
  FROM caller
  JOIN public."ConversationParticipant" AS member ON member."userId" = caller.uid
  JOIN public."Conversation" AS c ON c.id = member."conversationId"
  LEFT JOIN LATERAL (
    SELECT p."userId" FROM public."ConversationParticipant" AS p
    WHERE p."conversationId" = c.id AND p."userId" <> caller.uid
    ORDER BY p."userId"
    LIMIT 1
  ) AS partner ON true
  LEFT JOIN LATERAL (
    SELECT left(m.content, 120) AS content FROM public."Message" AS m
    WHERE m."conversationId" = c.id AND m."deletedAt" IS NULL
    ORDER BY m."createdAt" DESC, m.id DESC
    LIMIT 1
  ) AS preview ON true
  WHERE p_conversation_id IS NULL OR c.id = p_conversation_id
  ORDER BY c."lastMessageAt" DESC NULLS FIRST, c.id;
$sql$;

CREATE FUNCTION public.chat_read_history(
  p_conversation_id uuid, p_before timestamptz DEFAULT NULL, p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $sql$
  WITH access AS MATERIALIZED (
    SELECT public.user_is_in_conversation(p_conversation_id) AS allowed
  ), page AS (
    SELECT m.id, m."conversationId", m."senderId",
           CASE WHEN m."deletedAt" IS NULL THEN m.content ELSE '[Message deleted]' END AS content,
           m.type, m."createdAt", m."editedAt", m."deletedAt"
    FROM access
    JOIN public."Message" AS m ON access.allowed AND m."conversationId" = p_conversation_id
    WHERE p_before IS NULL OR m."createdAt" < p_before
    ORDER BY m."createdAt" DESC, m.id DESC
    LIMIT least(greatest(coalesce(p_limit, 50), 1), 200)
  )
  SELECT jsonb_build_object(
    'isParticipant', access.allowed,
    'messages', coalesce((
      SELECT jsonb_agg(to_jsonb(page) ORDER BY page."createdAt" DESC, page.id DESC)
      FROM page
    ), '[]'::jsonb)
  )
  FROM access;
$sql$;

REVOKE ALL ON FUNCTION public.user_is_in_conversation(uuid),
  public.chat_read_inbox(uuid), public.chat_read_history(uuid, timestamptz, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_is_in_conversation(uuid),
  public.chat_read_inbox(uuid), public.chat_read_history(uuid, timestamptz, integer)
  TO authenticated;

CREATE POLICY zeal_chat_participant_read ON public."ConversationParticipant"
  FOR SELECT TO authenticated
  USING (public.user_is_in_conversation("conversationId"));
GRANT SELECT ("conversationId", "userId", "lastReadAt")
  ON public."ConversationParticipant" TO authenticated;

DO $verify$
DECLARE
  fn regprocedure;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.user_is_in_conversation(uuid)'::regprocedure,
    'public.chat_read_inbox(uuid)'::regprocedure,
    'public.chat_read_history(uuid,timestamptz,integer)'::regprocedure
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_proc AS p WHERE p.oid = fn
        AND p.proowner = 'postgres'::regrole AND p.prosecdef
        AND p.provolatile = 's' AND p.proconfig = ARRAY['search_path=pg_catalog']
    ) OR EXISTS (
      SELECT 1 FROM pg_proc AS p
      CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS a
      WHERE p.oid = fn AND a.grantee <> p.proowner
        AND (a.grantee <> 'authenticated'::regrole OR a.is_grantable)
    ) OR EXISTS (
      SELECT 1 FROM pg_roles AS r WHERE NOT r.rolsuper AND r.rolname <> 'postgres'
        AND has_function_privilege(r.oid, fn, 'EXECUTE')
            IS DISTINCT FROM (r.rolname = 'authenticated')
    ) THEN
      RAISE EXCEPTION 'Unexpected function security for %', fn;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM pg_class AS c
    JOIN pg_attribute AS a ON a.attrelid = c.oid
    CROSS JOIN (VALUES ('anon'::regrole), ('authenticated'::regrole)) AS r(role_oid)
    WHERE c.oid IN ('public."Conversation"'::regclass,
                    'public."ConversationParticipant"'::regclass,
                    'public."Message"'::regclass)
      AND a.attnum > 0 AND NOT a.attisdropped
      AND (has_column_privilege(r.role_oid, c.oid, a.attnum, 'SELECT')
             IS DISTINCT FROM (r.role_oid = 'authenticated'::regrole
               AND c.relname = 'ConversationParticipant'
               AND a.attname IN ('conversationId', 'userId', 'lastReadAt'))
           OR has_column_privilege(r.role_oid, c.oid, a.attnum, 'INSERT, UPDATE, REFERENCES')
           OR has_table_privilege(r.role_oid, c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'))
  ) THEN
    RAISE EXCEPTION 'Unexpected effective chat table or column privileges';
  END IF;

  IF auth.uid() IS NOT NULL
     OR public.user_is_in_conversation(NULL)
     OR EXISTS (SELECT 1 FROM public.chat_read_inbox())
     OR public.chat_read_history(NULL) IS DISTINCT FROM
          '{"isParticipant":false,"messages":[]}'::jsonb THEN
    RAISE EXCEPTION 'Missing identity must have no chat access';
  END IF;
END;
$verify$;

NOTIFY pgrst, 'reload schema';
COMMIT;
