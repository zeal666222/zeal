BEGIN;

CREATE TABLE IF NOT EXISTS public.post_draft_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  object_key text NOT NULL CHECK (
    object_key ~ ('^posts/drafts/' || owner_id::text || '/[0-9a-f-]{36}[.][a-z0-9]{1,8}$')
  ),
  provider text NOT NULL CHECK (provider IN ('r2', 'supabase')),
  public_url text NOT NULL UNIQUE,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'attached', 'deleting')),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
  locked_until timestamptz,
  UNIQUE (object_key, provider)
);

ALTER TABLE public.post_draft_uploads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.post_draft_uploads FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, DELETE ON TABLE public.post_draft_uploads TO service_role;

CREATE INDEX IF NOT EXISTS post_draft_uploads_cleanup_idx
  ON public.post_draft_uploads (expires_at, id) WHERE state <> 'attached';

-- Parse the URL before decoding any path characters. A draft reference must
-- match both the registered origin and the full path, including the bucket or
-- custom R2 prefix. Legacy bare object keys stay valid outside this namespace.
CREATE OR REPLACE FUNCTION public.post_media_location(
  value text, OUT origin text, OUT path text, OUT object_key text, OUT valid boolean
) RETURNS record LANGUAGE plpgsql IMMUTABLE STRICT SET search_path = '' AS $$
DECLARE
  parts text[];
  token text[];
  piece text;
  decoded_path text := '';
  byte_value integer;
BEGIN
  valid := false;
  IF value ~ '[[:cntrl:]]' OR strpos(value, chr(92)) > 0 THEN RETURN; END IF;

  path := regexp_replace(value, '[?#].*$', '');
  parts := regexp_match(path, '^(https?://(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::[0-9]{1,5})?)(/.*)?$', 'i');
  IF parts IS NOT NULL THEN
    origin := lower(parts[1]);
    origin := regexp_replace(origin, '^(https://.*):443$', '\1');
    origin := regexp_replace(origin, '^(http://.*):80$', '\1');
    path := COALESCE(parts[2], '');
  ELSIF path ~* '^[a-z][a-z0-9+.-]*:' THEN
    RETURN;
  END IF;

  IF strpos(path, '//') > 0 OR strpos(regexp_replace(path, '%[0-9a-f]{2}', '', 'gi'), '%') > 0 THEN
    RETURN;
  END IF;

  IF strpos(path, '%') > 0 THEN
    FOR token IN SELECT regexp_matches(path, '(?:%[89a-f][0-9a-f])+|%[0-9a-f]{2}|[^%]+', 'gi')
    LOOP
      piece := token[1];
      IF left(piece, 1) = '%' THEN
        byte_value := get_byte(decode(substr(piece, 2, 2), 'hex'), 0);
        IF byte_value >= 128 THEN
          -- Validate non-ASCII sequences without interpreting them as delimiters.
          BEGIN
            PERFORM convert_from(decode(replace(piece, '%', ''), 'hex'), 'UTF8');
          EXCEPTION WHEN data_exception THEN
            RETURN;
          END;
          piece := upper(piece);
        ELSIF byte_value IN (32, 45, 46, 95, 126)
          OR byte_value BETWEEN 48 AND 57 OR byte_value BETWEEN 65 AND 90
          OR byte_value BETWEEN 97 AND 122 THEN
          piece := chr(byte_value);
        ELSIF byte_value BETWEEN 33 AND 126 AND byte_value NOT IN (37, 47, 92) THEN
          -- Keep literal escapes in legacy paths and trusted storage prefixes.
          -- They cannot become delimiters or enter a valid draft object key.
          piece := upper(piece);
        ELSE
          -- Never accept encoded separators, percent signs, or controls.
          RETURN;
        END IF;
      END IF;
      decoded_path := decoded_path || piece;
    END LOOP;
    path := decoded_path;
  END IF;

  IF path ~ '(^|/)[.]{1,2}(/|$)' THEN RETURN; END IF;
  IF path ~ '^(?:[^/]*/)*posts/drafts(?:/.*)?$' THEN
    parts := regexp_match(path, '(?:^|/)(posts/drafts/[0-9a-f-]{36}/[0-9a-f-]{36}[.][a-z0-9]{1,8})$');
    IF origin IS NULL OR parts IS NULL THEN RETURN; END IF;
    object_key := parts[1];
  END IF;
  valid := true;
END;
$$;
REVOKE ALL ON FUNCTION public.post_media_location(text) FROM PUBLIC, anon, authenticated, service_role;

-- Lock each upload before the post can commit. Running after the row write
-- keeps failed inserts and ON CONFLICT DO NOTHING from attaching photos.
CREATE OR REPLACE FUNCTION public.attach_post_draft_uploads()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  location record;
  upload public.post_draft_uploads%ROWTYPE;
  media_urls text[];
  matched boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW."mediaUrls" IS NOT DISTINCT FROM OLD."mediaUrls"
      AND NEW."authorId" IS NOT DISTINCT FROM OLD."authorId"
      AND (to_jsonb(NEW)->>'media') IS NOT DISTINCT FROM (to_jsonb(OLD)->>'media') THEN
      RETURN NEW;
    END IF;
  END IF;

  media_urls := array_append(COALESCE(NEW."mediaUrls", ARRAY[]::text[]), to_jsonb(NEW)->>'media');
  FOR location IN
    SELECT DISTINCT parsed.* FROM unnest(media_urls) AS media(value)
    CROSS JOIN LATERAL public.post_media_location(media.value) AS parsed
    WHERE media.value IS NOT NULL
    ORDER BY parsed.object_key, parsed.origin, parsed.path
  LOOP
    IF NOT location.valid THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid post image URL';
    END IF;
    IF location.object_key IS NULL THEN CONTINUE; END IF;

    matched := false;
    FOR upload IN
      SELECT candidate.* FROM public.post_draft_uploads AS candidate
      CROSS JOIN LATERAL public.post_media_location(candidate.public_url) AS registered
      WHERE candidate.object_key = location.object_key
        AND registered.valid AND registered.origin = location.origin AND registered.path = location.path
      ORDER BY candidate.id FOR UPDATE OF candidate
    LOOP
      matched := true;
      IF upload.state = 'deleting' THEN
        RAISE EXCEPTION USING ERRCODE = 'ZP001', MESSAGE = 'Post photo upload is no longer available';
      END IF;
      IF upload.owner_id::text IS DISTINCT FROM NEW."authorId"::text THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Post photo belongs to another account';
      END IF;
      IF upload.state = 'pending' THEN
        UPDATE public.post_draft_uploads SET state = 'attached' WHERE id = upload.id;
      END IF;
    END LOOP;
    IF NOT matched THEN
      RAISE EXCEPTION USING ERRCODE = 'ZP001', MESSAGE = 'Post photo upload is no longer available';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.attach_post_draft_uploads() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS attach_post_draft_uploads ON public."Post";
CREATE TRIGGER attach_post_draft_uploads AFTER INSERT OR UPDATE ON public."Post"
FOR EACH ROW EXECUTE FUNCTION public.attach_post_draft_uploads();

-- On a staging database that ran the earlier revision, recover existing
-- valid aliases before enabling cleanup. A prior deletion claim may already
-- have reached storage, so it requires operator reconciliation.
DO $$
DECLARE
  referenced record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.post_draft_uploads WHERE state <> 'attached') THEN RETURN; END IF;
  FOR referenced IN
    SELECT upload.id, upload.state,
      bool_and(post."authorId"::text IS NOT DISTINCT FROM upload.owner_id::text) AS owned
    FROM public."Post" AS post
    CROSS JOIN LATERAL unnest(array_append(COALESCE(post."mediaUrls", ARRAY[]::text[]), to_jsonb(post)->>'media')) AS media(value)
    CROSS JOIN LATERAL public.post_media_location(media.value) AS location
    JOIN public.post_draft_uploads AS upload ON upload.object_key = location.object_key
    CROSS JOIN LATERAL public.post_media_location(upload.public_url) AS registered
    WHERE upload.state <> 'attached' AND location.valid AND registered.valid
      AND registered.origin = location.origin AND registered.path = location.path
    GROUP BY upload.id, upload.state
  LOOP
    IF referenced.state = 'deleting' OR NOT referenced.owned THEN
      RAISE EXCEPTION 'Reconcile previously claimed or foreign post image % before enabling cleanup', referenced.id;
    END IF;
    UPDATE public.post_draft_uploads SET state = 'attached' WHERE id = referenced.id;
  END LOOP;
END;
$$;

-- A claim is irreversible for attachment. A failed storage delete is retried
-- after the lease expires, with the same recorded owner, key, and provider.
CREATE OR REPLACE FUNCTION public.claim_abandoned_post_uploads()
RETURNS SETOF public.post_draft_uploads
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  WITH claims AS (
    SELECT id FROM public.post_draft_uploads
    WHERE (state = 'pending' AND expires_at <= now())
       OR (state = 'deleting' AND locked_until <= now())
    ORDER BY expires_at, id
    LIMIT 10
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.post_draft_uploads AS upload
  SET state = 'deleting', locked_until = now() + interval '15 minutes'
  FROM claims WHERE upload.id = claims.id
  RETURNING upload.*;
$$;
REVOKE ALL ON FUNCTION public.claim_abandoned_post_uploads() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_abandoned_post_uploads() TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
