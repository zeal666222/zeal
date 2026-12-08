-- Disposable UUID baseline replacement for 1208_comment_parent_id.sql.
-- Preserve any existing parent values. An incompatible prior column fails
-- validation instead of being dropped or converted implicitly.
DO $$
BEGIN
  ALTER TABLE public."Comment" ADD COLUMN IF NOT EXISTS "parentId" UUID;

  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
    WHERE attrelid = 'public."Comment"'::regclass
      AND attname = 'parentId' AND atttypid = 'uuid'::regtype AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'Comment.parentId must be UUID for the disposable UUID baseline';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public."Comment"'::regclass AND conname = 'Comment_parentId_fkey'
  ) THEN
    ALTER TABLE public."Comment"
      ADD CONSTRAINT "Comment_parentId_fkey"
      FOREIGN KEY ("parentId") REFERENCES public."Comment" ("id") ON DELETE SET NULL;
  END IF;

  CREATE INDEX IF NOT EXISTS "Comment_parentId_idx"
    ON public."Comment" ("parentId") WHERE "parentId" IS NOT NULL;
END $$;
