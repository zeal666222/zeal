BEGIN;

-- Normalize the two historical ContentReport column layouts without rewriting rows.
DO $migration$
DECLARE
  type_column text;
  id_column text;
  note_column text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_attribute WHERE attrelid = 'public."ContentReport"'::regclass
      AND attname = 'contentId' AND NOT attisdropped
  ) THEN
    type_column := 'contentType';
    id_column := 'contentId';
    note_column := 'description';
  ELSE
    type_column := 'targetType';
    id_column := 'targetId';
    note_column := 'notes';
  END IF;

  EXECUTE format('CREATE VIEW public.post_report_records WITH (security_invoker = true) AS
    SELECT id, "reporterId", %1$I AS "contentType", %2$I AS "contentId", reason,
      %3$I AS description, status, "reviewedBy", "reviewedAt", "createdAt"
    FROM public."ContentReport"', type_column, id_column, note_column);
  EXECUTE format('CREATE INDEX IF NOT EXISTS post_reports_pending_lookup_idx
    ON public."ContentReport" (%1$I, "createdAt" DESC, id DESC)
    WHERE %2$I = ''post'' AND status = ''pending''', id_column, type_column);
END;
$migration$;

CREATE VIEW public.pending_post_reports WITH (security_invoker = true) AS
  SELECT DISTINCT ON (r."contentId")
    r."contentId", r.reason, r."reporterId", r."createdAt", u.name, u.username
  FROM public.post_report_records r
  JOIN public."Post" p ON p.id = r."contentId"
  LEFT JOIN public."User" u ON u.id = r."reporterId"
  WHERE r."contentType" = 'post' AND r.status = 'pending' AND p."deletedAt" IS NULL
  ORDER BY r."contentId", r."createdAt" DESC, r.id DESC;

REVOKE ALL ON public.post_report_records, public.pending_post_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.post_report_records, public.pending_post_reports TO service_role;

CREATE FUNCTION public.record_post_report(p_post_id uuid, p_reporter_id uuid, p_reason text, p_note text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  report_id uuid;
  notification_saved boolean := true;
BEGIN
  IF p_reporter_id IS NULL OR p_reason IS NULL
    OR p_reason NOT IN ('spam', 'harassment', 'misinformation', 'inappropriate', 'other')
    OR length(p_note) > 500 THEN
    RAISE EXCEPTION 'Invalid report' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public."Post" WHERE id = p_post_id AND "deletedAt" IS NULL
    AND NOT "isArchived" AND NOT coalesce("isFlagged", false)
    FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'post_not_found'); END IF;

  SELECT id INTO report_id FROM public.post_report_records
    WHERE "contentId" = p_post_id AND "contentType" = 'post' AND "reporterId" = p_reporter_id
      AND status = 'pending' LIMIT 1;
  IF FOUND THEN RETURN jsonb_build_object('id', report_id, 'duplicate', true); END IF;

  INSERT INTO public.post_report_records ("reporterId", "contentType", "contentId", reason, description)
    VALUES (p_reporter_id, 'post', p_post_id, p_reason, p_note)
    RETURNING id INTO report_id;

  BEGIN
    INSERT INTO public."Notification" ("userId", type, message)
      VALUES (p_reporter_id, 'system', 'Your post report was submitted for review.');
  EXCEPTION WHEN OTHERS THEN
    notification_saved := false;
    RAISE WARNING 'Post report receipt could not be saved: %', SQLSTATE;
  END;

  RETURN jsonb_build_object('id', report_id, 'duplicate', false, 'notificationSaved', notification_saved);
END;
$$;

CREATE FUNCTION public.moderate_reported_posts(p_post_ids uuid[], p_reviewer_id uuid, p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_reviewer_id IS NULL OR p_action IS NULL
    OR p_action NOT IN ('approve', 'dismiss', 'reject', 'delete', 'restore', 'archive')
    OR coalesce(cardinality(p_post_ids), 0) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid moderation action' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public."Post" WHERE id = ANY(p_post_ids) ORDER BY id FOR NO KEY UPDATE;
  IF p_action = 'delete' THEN
    DELETE FROM public."Post" WHERE id = ANY(p_post_ids);
  ELSIF p_action = 'approve' THEN
    UPDATE public."Post" SET "isFlagged" = false, "isArchived" = false WHERE id = ANY(p_post_ids);
  ELSIF p_action = 'dismiss' THEN
    UPDATE public."Post" SET "isFlagged" = false WHERE id = ANY(p_post_ids);
  ELSE
    UPDATE public."Post" SET "isArchived" = p_action <> 'restore' WHERE id = ANY(p_post_ids);
  END IF;

  IF p_action <> 'restore' THEN
    UPDATE public.post_report_records
      SET status = CASE WHEN p_action IN ('approve', 'dismiss') THEN 'dismissed' ELSE 'resolved' END,
        "reviewedBy" = p_reviewer_id, "reviewedAt" = now()
      WHERE "contentType" = 'post' AND "contentId" = ANY(p_post_ids) AND status = 'pending';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.record_post_report(uuid, uuid, text, text),
  public.moderate_reported_posts(uuid[], uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_post_report(uuid, uuid, text, text),
  public.moderate_reported_posts(uuid[], uuid, text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
