BEGIN;
SET LOCAL search_path = pg_catalog;

-- Preserve the existing trigger and service-side publisher. Browser roles
-- have no reason to call a function that accepts an arbitrary topic/payload.
DO $$
DECLARE target regprocedure;
BEGIN
  FOR target IN
    SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'safe_broadcast' AND p.prokind = 'f'
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', target);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', target);
    IF has_function_privilege('authenticated', target, 'EXECUTE') OR has_function_privilege('anon', target, 'EXECUTE') THEN
      RAISE EXCEPTION 'Client execution grants remain for %', target;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_server_event(p_topic text, p_event text, p_payload jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM realtime.send(p_payload, p_event, p_topic, NOT (
    p_topic IN ('consultants:live', 'consultant:ai:updates', 'feed:posts', 'directory:counts', 'system:health')
    OR p_topic LIKE 'slots:%' OR p_topic LIKE 'presence:%'
  ));
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.publish_server_event(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_server_event(text, text, jsonb) TO service_role;

-- A restrictive policy applies even when a legacy permissive policy survives.
CREATE OR REPLACE FUNCTION public.may_read_server_topic(p_topic text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  kind text := split_part(p_topic, ':', 1);
  identity text := split_part(p_topic, ':', 2);
  actor uuid := auth.uid();
BEGIN
  IF p_topic = 'consultant:ai:updates' THEN RETURN true; END IF;
  IF kind = 'admin' THEN RETURN public.auth_is_admin() IS TRUE; END IF;
  IF kind IN ('user', 'consultant') THEN RETURN coalesce(actor::text = identity, false); END IF;
  IF kind NOT IN ('room', 'booking', 'session') OR kind IS NULL THEN RETURN true; END IF;
  IF actor IS NULL OR identity !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN RETURN false; END IF;
  IF kind = 'room' THEN
    RETURN public.user_is_in_conversation(identity::uuid) IS TRUE;
  ELSIF kind = 'booking' THEN
    RETURN EXISTS (
      SELECT 1 FROM public."Booking" b LEFT JOIN public."Consultant" c ON c.id = b."consultantId"
      WHERE b.id = identity::uuid AND (b."userId" = actor OR c."userId" = actor)
    );
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public."CallSession" s LEFT JOIN public."Consultant" c ON c.id = s."consultantId"
    WHERE s.id = identity::uuid AND (s."userId" = actor OR c."userId" = actor)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.may_read_server_topic(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.may_read_server_topic(text) TO anon, authenticated;

DROP POLICY IF EXISTS zeal_server_topic_read ON realtime.messages;
CREATE POLICY zeal_server_topic_read ON realtime.messages AS RESTRICTIVE
FOR SELECT TO anon, authenticated USING (public.may_read_server_topic(realtime.topic()));

DROP POLICY IF EXISTS zeal_server_topic_write ON realtime.messages;
CREATE POLICY zeal_server_topic_write ON realtime.messages AS RESTRICTIVE
FOR INSERT TO anon, authenticated WITH CHECK (
  split_part(realtime.topic(), ':', 1) NOT IN ('user', 'consultant', 'room', 'booking', 'session', 'admin')
);

NOTIFY pgrst, 'reload schema';
COMMIT;
