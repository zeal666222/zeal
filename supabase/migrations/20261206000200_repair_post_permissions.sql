-- Restore the table privileges required by the Post API.
-- Grants do not bypass RLS; every write remains ownership constrained below.
BEGIN;

ALTER TABLE public."Post" ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON TABLE public."Post" TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public."Post" TO authenticated;

-- Replace conflicting legacy write policies with explicit ownership checks.
DROP POLICY IF EXISTS posts_author_insert ON public."Post";
DROP POLICY IF EXISTS "posts_author_insert" ON public."Post";
DROP POLICY IF EXISTS posts_author_update ON public."Post";
DROP POLICY IF EXISTS "posts_author_update" ON public."Post";
DROP POLICY IF EXISTS posts_author_delete ON public."Post";
DROP POLICY IF EXISTS "posts_author_delete" ON public."Post";

CREATE POLICY posts_author_insert ON public."Post"
  FOR INSERT TO authenticated
  WITH CHECK (("authorId")::text = (SELECT auth.uid())::text);

CREATE POLICY posts_author_update ON public."Post"
  FOR UPDATE TO authenticated
  USING (("authorId")::text = (SELECT auth.uid())::text)
  WITH CHECK (("authorId")::text = (SELECT auth.uid())::text);

CREATE POLICY posts_author_delete ON public."Post"
  FOR DELETE TO authenticated
  USING (("authorId")::text = (SELECT auth.uid())::text);

-- Keep public visibility limited to non-flagged posts. The null-safe predicate
-- keeps older rows with a null moderation flag visible instead of silently
-- treating them as missing posts.
DROP POLICY IF EXISTS posts_public_read ON public."Post";
DROP POLICY IF EXISTS "posts_public_read" ON public."Post";
DROP POLICY IF EXISTS post_public_read ON public."Post";

CREATE POLICY posts_public_read ON public."Post"
  FOR SELECT TO anon, authenticated
  USING (COALESCE("isFlagged", false) = false);

COMMIT;
