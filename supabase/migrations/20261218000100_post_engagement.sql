BEGIN;

-- Freeze engagement writes while installing the triggers and reconciling counts.
LOCK TABLE public."Post", public."Cheer", public."Comment" IN SHARE ROW EXCLUSIVE MODE;

-- The consolidated schema has a unique constraint, but the Stage 1 export does not.
-- Fail the migration on legacy duplicates so they can be reviewed before cleanup.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_index
    WHERE indrelid = 'public."Cheer"'::regclass AND indisunique AND indisvalid
      AND indimmediate AND indpred IS NULL AND indexprs IS NULL AND indnkeyatts = 2
      AND pg_get_indexdef(indexrelid, 1, true) IN ('"postId"', '"userId"')
      AND pg_get_indexdef(indexrelid, 2, true) IN ('"postId"', '"userId"')
  ) THEN
    CREATE UNIQUE INDEX cheer_post_user_unique_idx ON public."Cheer" ("postId", "userId");
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS comments_post_created_id_idx
  ON public."Comment" ("postId", "createdAt" DESC, id DESC);

CREATE OR REPLACE FUNCTION public.post_accepts_engagement(p_post_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public."Post"
    WHERE id = p_post_id AND NOT coalesce("isFlagged", false)
    AND NOT "isArchived" AND "deletedAt" IS NULL);
$$;
REVOKE ALL ON FUNCTION public.post_accepts_engagement(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.post_accepts_engagement(uuid) TO anon, authenticated;

ALTER TABLE public."Comment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Cheer" ENABLE ROW LEVEL SECURITY;
CREATE POLICY comments_visible_post ON public."Comment" AS RESTRICTIVE
  USING (public.post_accepts_engagement("postId"))
  WITH CHECK (public.post_accepts_engagement("postId"));
CREATE POLICY cheers_visible_post ON public."Cheer" AS RESTRICTIVE
  USING (public.post_accepts_engagement("postId"))
  WITH CHECK (public.post_accepts_engagement("postId"));

CREATE FUNCTION public.protect_post_engagement_counts()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW."cheerCount" := 0;
      NEW."commentCount" := 0;
    ELSE
      NEW."cheerCount" := OLD."cheerCount";
      NEW."commentCount" := OLD."commentCount";
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER protect_post_engagement_counts
  BEFORE INSERT OR UPDATE ON public."Post"
  FOR EACH ROW EXECUTE FUNCTION public.protect_post_engagement_counts();

CREATE FUNCTION public.update_post_engagement_count()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_post uuid;
  v_delta integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."postId" <> OLD."postId" THEN
      RAISE EXCEPTION 'Engagement cannot be moved between posts' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    IF TG_TABLE_NAME = 'Comment' THEN
      IF (TG_OP = 'INSERT' OR NEW.content IS DISTINCT FROM OLD.content)
         AND (length(NEW.content) > 1000 OR NEW.content !~ '[^[:space:]]') THEN
        RAISE EXCEPTION 'Comment must contain 1 to 1000 characters' USING ERRCODE = '23514';
      END IF;
      IF NEW."parentId" IS NOT NULL
        AND (TG_OP = 'INSERT' OR NEW."parentId" IS DISTINCT FROM OLD."parentId") AND (
        NEW."parentId" = NEW.id OR NOT EXISTS (
          SELECT 1 FROM public."Comment" WHERE id = NEW."parentId" AND "postId" = NEW."postId"
        )
      ) THEN
        RAISE EXCEPTION 'Parent comment must belong to the same post' USING ERRCODE = '23514';
      END IF;
    END IF;
    IF TG_OP = 'UPDATE' THEN RETURN NULL; END IF;
    v_post := NEW."postId";
    v_delta := 1;
  ELSE
    v_post := OLD."postId";
    v_delta := -1;
  END IF;

  IF TG_TABLE_NAME = 'Cheer' THEN
    UPDATE public."Post" SET "cheerCount" = coalesce("cheerCount", 0) + v_delta WHERE id = v_post;
  ELSE
    UPDATE public."Post" SET "commentCount" = coalesce("commentCount", 0) + v_delta WHERE id = v_post;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.update_post_engagement_count() FROM PUBLIC;
CREATE TRIGGER adjust_post_cheers AFTER INSERT OR DELETE OR UPDATE OF "postId"
  ON public."Cheer" FOR EACH ROW EXECUTE FUNCTION public.update_post_engagement_count();
CREATE TRIGGER adjust_post_comments AFTER INSERT OR DELETE OR UPDATE OF "postId", "parentId", content
  ON public."Comment" FOR EACH ROW EXECUTE FUNCTION public.update_post_engagement_count();

-- The old trigger can call a helper that is missing on some installations.
-- The write lock covers the recount and the replacement trigger installation.
DROP TRIGGER IF EXISTS trg_broadcast_post ON public."Post";

WITH totals AS (
  SELECT p.id,
    (SELECT count(*)::integer FROM public."Cheer" WHERE "postId" = p.id) AS cheers,
    (SELECT count(*)::integer FROM public."Comment" WHERE "postId" = p.id) AS comments
  FROM public."Post" p
)
UPDATE public."Post" p SET "cheerCount" = t.cheers, "commentCount" = t.comments
FROM totals t WHERE p.id = t.id
  AND (p."cheerCount", p."commentCount") IS DISTINCT FROM (t.cheers, t.comments);

CREATE FUNCTION public.write_post_cheer(p_post_id uuid, p_user_id uuid, p_cheered boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_cheered boolean;
  v_count integer;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  -- Serialize toggles and explicit state changes before reading an existing cheer.
  PERFORM 1 FROM public."Post" WHERE id = p_post_id
    AND NOT coalesce("isFlagged", false) AND NOT "isArchived" AND "deletedAt" IS NULL
    FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_found');
  END IF;

  v_cheered := coalesce(p_cheered, NOT EXISTS (
    SELECT 1 FROM public."Cheer" WHERE "postId" = p_post_id AND "userId" = p_user_id
  ));
  IF v_cheered THEN
    INSERT INTO public."Cheer" ("postId", "userId") VALUES (p_post_id, p_user_id)
      ON CONFLICT ("postId", "userId") DO NOTHING;
  ELSE
    DELETE FROM public."Cheer" WHERE "postId" = p_post_id AND "userId" = p_user_id;
  END IF;

  SELECT "cheerCount" INTO v_count FROM public."Post" WHERE id = p_post_id;
  RETURN jsonb_build_object('success', true, 'cheered', v_cheered, 'cheers', v_count);
END;
$$;
REVOKE ALL ON FUNCTION public.write_post_cheer(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.toggle_cheer(p_post_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ SELECT public.write_post_cheer(p_post_id, auth.uid(), NULL); $$;
CREATE OR REPLACE FUNCTION public.toggle_cheer(p_post_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ SELECT public.write_post_cheer(p_post_id, p_user_id, NULL); $$;
CREATE FUNCTION public.set_post_cheer(p_post_id uuid, p_cheered boolean)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$ SELECT public.write_post_cheer(p_post_id, auth.uid(), p_cheered); $$;

REVOKE ALL ON FUNCTION public.toggle_cheer(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_cheer(uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.toggle_cheer(uuid), public.set_post_cheer(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_cheer(uuid), public.set_post_cheer(uuid, boolean) TO authenticated;

-- Old web instances still call this after inserting a comment.
DO $$
DECLARE v_return oid;
BEGIN
  SELECT prorettype INTO v_return FROM pg_proc
  WHERE oid = to_regprocedure('public.increment_comment_count(uuid)');
  IF v_return = 'void'::regtype THEN
    EXECUTE 'CREATE OR REPLACE FUNCTION public.increment_comment_count(p_post_id uuid)
      RETURNS void LANGUAGE plpgsql SET search_path = '''' AS $fn$ BEGIN RETURN; END; $fn$';
  ELSIF v_return = 'integer'::regtype THEN
    EXECUTE 'CREATE OR REPLACE FUNCTION public.increment_comment_count(p_post_id uuid)
      RETURNS integer LANGUAGE sql SET search_path = '''' AS $fn$
        SELECT "commentCount" FROM public."Post" WHERE id = p_post_id
      $fn$';
  ELSIF v_return IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected increment_comment_count return type: %', v_return::regtype;
  END IF;
END;
$$;

CREATE FUNCTION public.create_post_comment(
  p_post_id uuid, p_content text, p_parent_id uuid, p_comment_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_comment public."Comment"%ROWTYPE;
  v_count integer;
  v_author jsonb;
BEGIN
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  IF p_content IS NULL OR length(p_content) > 1000 OR p_content !~ '[^[:space:]]' THEN
    RETURN jsonb_build_object('error', 'invalid_content');
  END IF;
  PERFORM 1 FROM public."Post" WHERE id = p_post_id
    AND NOT coalesce("isFlagged", false) AND NOT "isArchived" AND "deletedAt" IS NULL
    FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'post_not_found');
  END IF;
  IF p_parent_id IS NOT NULL THEN
    PERFORM 1 FROM public."Comment" WHERE id = p_parent_id AND "postId" = p_post_id FOR KEY SHARE;
    IF NOT FOUND THEN RETURN jsonb_build_object('error', 'invalid_parent'); END IF;
  END IF;

  p_comment_id := coalesce(p_comment_id, gen_random_uuid());
  INSERT INTO public."Comment" (id, "postId", "authorId", content, "parentId")
    VALUES (p_comment_id, p_post_id, v_user, p_content, p_parent_id)
    ON CONFLICT (id) DO NOTHING;
  SELECT * INTO v_comment FROM public."Comment" WHERE id = p_comment_id;
  IF NOT FOUND OR v_comment."authorId" <> v_user OR v_comment."postId" <> p_post_id
    OR v_comment.content <> p_content OR v_comment."parentId" IS DISTINCT FROM p_parent_id THEN
    RETURN jsonb_build_object('error', 'comment_conflict');
  END IF;

  SELECT "commentCount" INTO v_count FROM public."Post" WHERE id = p_post_id;
  SELECT jsonb_build_object('id', id, 'username', username, 'name', name, 'avatar', avatar)
    INTO v_author FROM public."User" WHERE id = v_user;
  RETURN jsonb_build_object('commentCount', v_count, 'comment', jsonb_build_object(
    'id', v_comment.id, 'content', v_comment.content, 'parentId', v_comment."parentId",
    'createdAt', v_comment."createdAt", 'author', v_author
  ));
END;
$$;
REVOKE ALL ON FUNCTION public.create_post_comment(uuid, text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_post_comment(uuid, text, uuid, uuid) TO authenticated;

-- Publish committed changes from every writer, including cascades and moderation.
CREATE OR REPLACE FUNCTION public.trg_fn_post_broadcast()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_was_visible boolean := false;
  v_is_visible boolean := false;
  v_record jsonb;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    v_was_visible := NOT coalesce(OLD."isFlagged", false)
      AND NOT OLD."isArchived" AND OLD."deletedAt" IS NULL;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    v_is_visible := NOT coalesce(NEW."isFlagged", false)
      AND NOT NEW."isArchived" AND NEW."deletedAt" IS NULL;
  END IF;
  IF v_is_visible THEN
    v_record := jsonb_build_object('id', NEW.id, 'authorId', NEW."authorId");
    IF NOT v_was_visible THEN
      v_record := v_record || jsonb_build_object(
        'content', NEW.content, 'mediaUrls', to_jsonb(NEW)->'mediaUrls',
        'createdAt', to_jsonb(NEW)->'createdAt', 'cheerCount', NEW."cheerCount",
        'commentCount', NEW."commentCount", 'author', (
        SELECT jsonb_build_object('id', id, 'username', username, 'name', name, 'avatar', avatar)
        FROM public."User" WHERE id = NEW."authorId"
      ));
    ELSE
      IF NEW."cheerCount" IS DISTINCT FROM OLD."cheerCount" THEN
        v_record := v_record || jsonb_build_object('cheerCount', NEW."cheerCount");
      END IF;
      IF NEW."commentCount" IS DISTINCT FROM OLD."commentCount" THEN
        v_record := v_record || jsonb_build_object('commentCount', NEW."commentCount");
      END IF;
      IF NEW.content IS DISTINCT FROM OLD.content OR
        (to_jsonb(NEW)->'mediaUrls') IS DISTINCT FROM (to_jsonb(OLD)->'mediaUrls') THEN
        v_record := v_record || jsonb_build_object('content', NEW.content, 'mediaUrls', to_jsonb(NEW)->'mediaUrls');
      END IF;
      IF NOT (v_record ?| ARRAY['cheerCount', 'commentCount', 'content']) THEN RETURN NULL; END IF;
    END IF;
    PERFORM public.safe_broadcast('feed:posts',
      CASE WHEN v_was_visible THEN 'UPDATE' ELSE 'INSERT' END,
      TG_TABLE_NAME, TG_TABLE_SCHEMA, v_record, NULL);
  ELSIF v_was_visible THEN
    PERFORM public.safe_broadcast('feed:posts', 'DELETE',
      TG_TABLE_NAME, TG_TABLE_SCHEMA, NULL, jsonb_build_object('id', OLD.id, 'authorId', OLD."authorId"));
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER trg_broadcast_post AFTER INSERT OR UPDATE OR DELETE ON public."Post"
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_post_broadcast();

NOTIFY pgrst, 'reload schema';
COMMIT;
