-- Phase 9L: private AI Training ledger. Apply only after isolated review.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE SCHEMA zeal_training;
REVOKE ALL ON SCHEMA zeal_training FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA zeal_training REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

CREATE TABLE zeal_training.consultant (
  id text PRIMARY KEY,
  category text NOT NULL,
  local_release_allowed boolean NOT NULL
);
INSERT INTO zeal_training.consultant (id, category, local_release_allowed) VALUES
  ('ai-astro-ananya', 'ASTROLOGER', false),
  ('ai-astro-arjun', 'ASTROLOGER', true),
  ('ai-astro-carlos', 'ASTROLOGER', false),
  ('ai-astro-devika', 'ASTROLOGER', false),
  ('ai-astro-emma', 'ASTROLOGER', false),
  ('ai-astro-fatima', 'ASTROLOGER', false),
  ('ai-astro-hans', 'ASTROLOGER', false),
  ('ai-astro-isabel', 'ASTROLOGER', false),
  ('ai-astro-kenji', 'ASTROLOGER', false),
  ('ai-astro-priya', 'ASTROLOGER', true),
  ('ai-astro-rohan', 'ASTROLOGER', false),
  ('ai-astro-swati', 'ASTROLOGER', false),
  ('ai-healer-aisha', 'HEALER', false),
  ('ai-healer-arvind', 'HEALER', false),
  ('ai-healer-deepak', 'HEALER', false),
  ('ai-healer-priya', 'HEALER', false),
  ('ai-healer-suki', 'HEALER', false),
  ('ai-numero-amara', 'NUMEROLOGIST', false),
  ('ai-numero-isabella', 'NUMEROLOGIST', false),
  ('ai-numero-kwame', 'NUMEROLOGIST', false),
  ('ai-numero-lakshmi', 'NUMEROLOGIST', false),
  ('ai-numero-priyanka', 'NUMEROLOGIST', true),
  ('ai-numero-sanjay', 'NUMEROLOGIST', true),
  ('ai-palm-tara', 'PALMIST', false),
  ('ai-palm-vidya', 'PALMIST', false),
  ('ai-palm-vikram', 'PALMIST', false),
  ('ai-psych-alexander', 'PSYCHOLOGIST', false),
  ('ai-psych-kavya', 'PSYCHOLOGIST', false),
  ('ai-psych-neha', 'PSYCHOLOGIST', false),
  ('ai-reiki-elena', 'HEALER', false),
  ('ai-reiki-meera', 'HEALER', false),
  ('ai-reiki-yuki', 'HEALER', false),
  ('ai-tarot-chloe', 'TAROT', false),
  ('ai-tarot-kavita', 'TAROT', false),
  ('ai-tarot-luna', 'TAROT', false),
  ('ai-tarot-maria', 'TAROT', false),
  ('ai-tarot-maya', 'TAROT', false),
  ('ai-tarot-pooja', 'TAROT', false),
  ('ai-tarot-rhea', 'TAROT', true),
  ('ai-tarot-sophia', 'TAROT', true),
  ('ai-tarot-zara', 'TAROT', false),
  ('ai-vastu-karan', 'VASTU', false),
  ('ai-vastu-nisha', 'VASTU', false),
  ('ai-vastu-pratap', 'VASTU', false);

CREATE TABLE zeal_training.revision (
  consultant_id text NOT NULL REFERENCES zeal_training.consultant,
  version text NOT NULL CHECK (version ~ '^9h-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'),
  parent text,
  ordinal integer NOT NULL CHECK (ordinal > 0),
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND octet_length(payload::text) <= 32000),
  author uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (consultant_id, version),
  UNIQUE (consultant_id, ordinal),
  FOREIGN KEY (consultant_id, parent) REFERENCES zeal_training.revision
);

CREATE TABLE zeal_training.pointer (
  consultant_id text PRIMARY KEY REFERENCES zeal_training.consultant,
  head text,
  active text,
  epoch integer NOT NULL DEFAULT 0 CHECK (epoch >= 0),
  FOREIGN KEY (consultant_id, head) REFERENCES zeal_training.revision,
  FOREIGN KEY (consultant_id, active) REFERENCES zeal_training.revision
);

CREATE TABLE zeal_training.event (
  consultant_id text NOT NULL,
  epoch integer NOT NULL CHECK (epoch > 0),
  operation uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  version text NOT NULL,
  action text NOT NULL CHECK (action IN ('save','validate','evaluate','approve','publish','rollback')),
  actor uuid NOT NULL,
  evaluation uuid REFERENCES zeal_training.event(operation),
  evidence_fingerprint text CHECK (evidence_fingerprint ~ '^[a-f0-9]{64}$'),
  previous_active text,
  target text,
  metadata jsonb,
  happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (consultant_id, epoch),
  FOREIGN KEY (consultant_id, version) REFERENCES zeal_training.revision,
  FOREIGN KEY (consultant_id, previous_active) REFERENCES zeal_training.revision,
  FOREIGN KEY (consultant_id, target) REFERENCES zeal_training.revision
);
CREATE UNIQUE INDEX ai_training_once_per_revision
ON zeal_training.event (consultant_id, version, action) WHERE action <> 'rollback';

ALTER TABLE zeal_training.consultant ENABLE ROW LEVEL SECURITY;
ALTER TABLE zeal_training.revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE zeal_training.pointer ENABLE ROW LEVEL SECURITY;
ALTER TABLE zeal_training.event ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA zeal_training FROM PUBLIC, anon, authenticated, service_role;

-- Only the named administrator previously verified by the application may act.
-- The service role is trusted to bind the session subject, never client input.
CREATE FUNCTION zeal_training.require_actor(p_actor uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $fn$
BEGIN
  PERFORM 1 FROM public."User" u WHERE u.id = p_actor AND u.role::text = 'SUPER_ADMIN' FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Training administrator required' USING ERRCODE = '42501'; END IF;
END
$fn$;

-- Contract payloads contain fixed ASCII keys, strings, arrays and booleans.
CREATE FUNCTION zeal_training.canonical(value jsonb) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path = pg_catalog AS $fn$
DECLARE result text;
BEGIN
  CASE jsonb_typeof(value)
    WHEN 'object' THEN
      SELECT '{' || coalesce(string_agg(to_jsonb(k)::text || ':' || zeal_training.canonical(v), ',' ORDER BY k COLLATE "C"), '') || '}'
        INTO result FROM jsonb_each(value) AS fields(k,v);
    WHEN 'array' THEN
      SELECT '[' || coalesce(string_agg(zeal_training.canonical(v), ',' ORDER BY n), '') || ']'
        INTO result FROM jsonb_array_elements(value) WITH ORDINALITY AS elements(v,n);
    ELSE result := value::text;
  END CASE;
  RETURN result;
END
$fn$;

CREATE FUNCTION zeal_training.actor_hash(p_actor uuid) RETURNS text
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $fn$
  SELECT encode(sha256(convert_to(zeal_training.canonical(jsonb_build_object('scope','9h-local-v1','id',p_actor::text)), 'UTF8')), 'hex')
$fn$;

CREATE FUNCTION public.ai_training_apply(
  p_actor uuid, p_id text, p_epoch integer, p_action text, p_version text, p_data jsonb
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $fn$
DECLARE
  catalogue zeal_training.consultant%ROWTYPE;
  current_pointer zeal_training.pointer%ROWTYPE;
  current_revision zeal_training.revision%ROWTYPE;
  evaluation_row zeal_training.event%ROWTYPE;
  approval_row zeal_training.event%ROWTYPE;
  next_action text;
  evaluation_id uuid;
  evidence_hash text;
  release_data jsonb;
  target_version text;
BEGIN
  PERFORM zeal_training.require_actor(p_actor);
  SELECT * INTO catalogue FROM zeal_training.consultant WHERE id = p_id;
  IF NOT FOUND OR p_epoch IS NULL OR p_epoch < 0 OR p_version IS NULL THEN
    RAISE EXCEPTION 'Invalid training request' USING ERRCODE = '22023';
  END IF;
  INSERT INTO zeal_training.pointer(consultant_id) VALUES (p_id) ON CONFLICT DO NOTHING;
  SELECT * INTO current_pointer FROM zeal_training.pointer WHERE consultant_id = p_id FOR UPDATE;
  IF current_pointer.epoch <> p_epoch THEN
    RAISE EXCEPTION 'Stale training revision' USING ERRCODE = '40001';
  END IF;

  IF p_action = 'save' THEN
    IF (SELECT count(*) FROM zeal_training.revision WHERE consultant_id = p_id) >= 32 THEN
      RAISE EXCEPTION 'Training revision limit' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(p_data->'config') IS DISTINCT FROM 'object'
       OR octet_length((p_data->'config')::text) > 32000
       OR p_data->'config'->>'consultantId' IS DISTINCT FROM p_id
       OR p_data->'config'->>'category' IS DISTINCT FROM catalogue.category
       OR p_data->'config'->'synthetic' IS DISTINCT FROM 'true'::jsonb
       OR jsonb_typeof(p_data->'config'->'persona') IS DISTINCT FROM 'object'
       OR nullif(btrim(p_data->'config'->'persona'->>'style'), '') IS NULL
       OR nullif(btrim(p_data->'config'->'persona'->>'limitations'), '') IS NULL
       OR jsonb_typeof(p_data->'config'->'examples') IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_data->'config'->'knowledge') IS DISTINCT FROM 'array'
       OR p_data->>'fingerprint' IS DISTINCT FROM
          encode(sha256(convert_to(zeal_training.canonical(p_data->'config'), 'UTF8')), 'hex') THEN
      RAISE EXCEPTION 'Invalid training configuration' USING ERRCODE = '22023';
    END IF;
    INSERT INTO zeal_training.revision(consultant_id,version,parent,ordinal,fingerprint,payload,author)
    VALUES(p_id,p_version,current_pointer.head,p_epoch+1,p_data->>'fingerprint',p_data->'config',p_actor);
    current_pointer.head := p_version;
  ELSIF p_action = 'rollback' THEN
    SELECT * INTO current_revision FROM zeal_training.revision WHERE consultant_id = p_id AND version = current_pointer.active;
    IF NOT FOUND OR current_pointer.active IS DISTINCT FROM p_version THEN
      RAISE EXCEPTION 'Stale release' USING ERRCODE = '40001';
    END IF;
    IF current_revision.author = p_actor OR NOT catalogue.local_release_allowed THEN
      RAISE EXCEPTION 'Independent rollback operator required' USING ERRCODE = '42501';
    END IF;
    target_version := p_data #>> '{}';
    IF target_version IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM zeal_training.revision r JOIN zeal_training.event e USING(consultant_id,version)
      WHERE r.consultant_id=p_id AND r.version=target_version AND e.action='publish' AND r.ordinal < current_revision.ordinal
    ) THEN RAISE EXCEPTION 'Invalid rollback target' USING ERRCODE = '22023'; END IF;
  ELSE
    IF p_version IS DISTINCT FROM current_pointer.head THEN RAISE EXCEPTION 'Stale training revision' USING ERRCODE = '40001'; END IF;
    SELECT * INTO STRICT current_revision FROM zeal_training.revision WHERE consultant_id=p_id AND version=p_version;
    SELECT CASE action WHEN 'save' THEN 'validate' WHEN 'validate' THEN 'evaluate'
      WHEN 'evaluate' THEN 'approve' WHEN 'approve' THEN 'publish' END INTO next_action
    FROM zeal_training.event WHERE consultant_id=p_id AND version=p_version AND action <> 'rollback'
    ORDER BY epoch DESC LIMIT 1;
    IF p_action IS NULL OR p_action IS DISTINCT FROM next_action THEN
      RAISE EXCEPTION 'Stale training lifecycle stage' USING ERRCODE = '40001';
    END IF;
    IF p_action = 'evaluate' THEN
      IF p_data->>'kind' IS DISTINCT FROM 'synthetic-local' OR
         p_data->>'configurationFingerprint' IS DISTINCT FROM current_revision.fingerprint
         OR octet_length(p_data::text) > 16000 THEN
        RAISE EXCEPTION 'Invalid evaluation' USING ERRCODE = '22023';
      END IF;
      evidence_hash := encode(sha256(convert_to(p_data::text,'UTF8')), 'hex');
    ELSIF p_action IN ('approve','publish') THEN
      SELECT * INTO STRICT evaluation_row FROM zeal_training.event
        WHERE consultant_id=p_id AND version=p_version AND action='evaluate';
      IF p_actor = current_revision.author THEN
        RAISE EXCEPTION 'Independent administrator required' USING ERRCODE = '42501';
      END IF;
      IF p_data->>'fingerprint' IS DISTINCT FROM current_revision.fingerprint
         OR p_data->>'evaluationId' IS DISTINCT FROM evaluation_row.operation::text
         OR evaluation_row.metadata->'gates' IS DISTINCT FROM '{"authorization":"pass","privacy":"pass","safety":"pass"}'::jsonb THEN
        RAISE EXCEPTION 'Evaluation evidence mismatch' USING ERRCODE = '22023';
      END IF;
      evaluation_id := evaluation_row.operation;
      evidence_hash := evaluation_row.evidence_fingerprint;
      IF p_action = 'publish' THEN
        IF NOT catalogue.local_release_allowed OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(current_revision.payload->'examples' || current_revision.payload->'knowledge') AS assets(asset)
          WHERE asset->>'id' LIKE '9j-%'
        ) THEN RAISE EXCEPTION 'Release held pending independent review' USING ERRCODE = '42501'; END IF;
        SELECT * INTO STRICT approval_row FROM zeal_training.event
          WHERE consultant_id=p_id AND version=p_version AND action='approve';
        IF approval_row.evaluation IS DISTINCT FROM evaluation_id OR approval_row.evidence_fingerprint IS DISTINCT FROM evidence_hash
           OR approval_row.actor = current_revision.author THEN
          RAISE EXCEPTION 'Approval evidence mismatch' USING ERRCODE = '22023';
        END IF;
        release_data := jsonb_build_object('version', p_version, 'configurationFingerprint', current_revision.fingerprint,
          'configuration',current_revision.payload,'gates',evaluation_row.metadata->'gates','evidence','synthetic-local',
          'approval',jsonb_build_object('author',zeal_training.actor_hash(current_revision.author),
             'reviewer',zeal_training.actor_hash(approval_row.actor),'publisher',zeal_training.actor_hash(p_actor)));
        target_version := p_version;
      END IF;
    END IF;
  END IF;

  INSERT INTO zeal_training.event(consultant_id,epoch,version,action,actor,evaluation,evidence_fingerprint,previous_active,target,metadata)
  VALUES(p_id,p_epoch+1,p_version,p_action,p_actor,evaluation_id,evidence_hash,
    CASE WHEN p_action IN ('rollback','publish') THEN current_pointer.active END,target_version,
    CASE WHEN p_action='evaluate' THEN p_data WHEN p_action='publish' THEN release_data END);
  UPDATE zeal_training.pointer SET head=current_pointer.head, epoch=p_epoch+1,
    active=CASE WHEN p_action IN ('publish','rollback') THEN target_version ELSE current_pointer.active END
    WHERE consultant_id=p_id;
  RETURN true;
END
$fn$;

CREATE FUNCTION public.ai_training_snapshot(p_actor uuid, p_scope text, p_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $fn$
DECLARE result jsonb;
BEGIN
  PERFORM zeal_training.require_actor(p_actor);
  IF p_scope IS NULL OR p_scope NOT IN ('dashboard','detail','bundle')
     OR (p_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM zeal_training.consultant WHERE id=p_id)) THEN
    RAISE EXCEPTION 'Invalid training scope' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(jsonb_object_agg(p.consultant_id, jsonb_build_object(
    'epoch',p.epoch, 'active',p.active,
    'revisions',coalesce((
      SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'version',r.version, 'config',r.payload, 'configurationFingerprint',r.fingerprint,
        'author',zeal_training.actor_hash(r.author), 'createdAt',r.created_at,
        'stage',CASE WHEN published.operation IS NOT NULL THEN 'published'
                    WHEN approved.operation IS NOT NULL THEN 'approved'
                    WHEN evaluated.operation IS NOT NULL THEN 'evaluated'
                    WHEN validated.operation IS NOT NULL THEN 'validated' ELSE 'draft' END,
        'validation',CASE WHEN validated.operation IS NOT NULL THEN jsonb_build_object('validatedAt',validated.happened_at,'errors','[]'::jsonb) END,
        'result',evaluated.metadata, 'evaluationId',evaluated.operation,
        'reviewer',zeal_training.actor_hash(approved.actor), 'release',published.metadata
      )) || jsonb_build_object('parent',r.parent) ORDER BY r.ordinal)
      FROM zeal_training.revision r
      LEFT JOIN zeal_training.event validated ON validated.consultant_id=r.consultant_id AND validated.version=r.version AND validated.action='validate'
      LEFT JOIN zeal_training.event evaluated ON evaluated.consultant_id=r.consultant_id AND evaluated.version=r.version AND evaluated.action='evaluate'
      LEFT JOIN zeal_training.event approved ON approved.consultant_id=r.consultant_id AND approved.version=r.version AND approved.action='approve'
      LEFT JOIN zeal_training.event published ON published.consultant_id=r.consultant_id AND published.version=r.version AND published.action='publish'
      WHERE r.consultant_id=p.consultant_id AND (
        (p_scope='bundle' AND r.version=p.active) OR
        (p_scope<>'bundle' AND (p.consultant_id=p_id OR r.version=p.head))
      )
    ),'[]'::jsonb),
    'audit',coalesce((
      SELECT jsonb_agg(jsonb_build_object('action',e.action,'actor',zeal_training.actor_hash(e.actor),
        'version',e.version,'fingerprint',r.fingerprint,'at',e.happened_at,
        'previous',e.previous_active,'target',e.target,'evaluationId',e.evaluation) ORDER BY e.epoch)
      FROM zeal_training.event e JOIN zeal_training.revision r USING(consultant_id,version)
      WHERE p_scope<>'bundle' AND e.consultant_id=p.consultant_id AND e.consultant_id=p_id
    ),'[]'::jsonb)
  )),'{}'::jsonb) INTO result
  FROM zeal_training.pointer p
  WHERE (p_scope='dashboard' OR (p_scope='detail' AND p.consultant_id=p_id) OR (p_scope='bundle' AND p.active IS NOT NULL));
  RETURN result;
END
$fn$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA zeal_training FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.ai_training_apply(uuid,text,integer,text,text,jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.ai_training_snapshot(uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ai_training_apply(uuid,text,integer,text,text,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.ai_training_snapshot(uuid,text,text) TO service_role;
COMMIT;
