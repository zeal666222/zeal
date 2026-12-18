BEGIN;

-- Engagement triggers also run on installations that have the current
-- publisher but never installed the older trigger helper.
DO $migration$
BEGIN
  IF to_regprocedure('public.safe_broadcast(text,text,text,text,jsonb,jsonb)') IS NULL THEN
    CREATE FUNCTION public.safe_broadcast(
      p_channel text,
      p_operation text,
      p_table text,
      p_schema text,
      p_new jsonb,
      p_old jsonb
    ) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
    AS $function$
    BEGIN
      IF p_channel IS NULL OR p_operation IS NULL THEN RETURN; END IF;

      PERFORM public.publish_server_event(p_channel, p_operation, jsonb_build_object(
        'type', p_operation,
        'table', p_table,
        'schema', p_schema,
        'record', p_new,
        'old_record', p_old,
        'id', gen_random_uuid()
      ));
    EXCEPTION WHEN OTHERS THEN
      -- Realtime delivery is best-effort. Keep the engagement transaction intact.
      RAISE WARNING 'safe_broadcast(%): %', p_channel, SQLERRM;
    END;
    $function$;

    REVOKE ALL ON FUNCTION public.safe_broadcast(text, text, text, text, jsonb, jsonb)
      FROM PUBLIC, anon, authenticated;
  END IF;
END;
$migration$;

COMMIT;
