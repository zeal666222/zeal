-- Run in a separately authorized, disposable database as migration owner.
-- Synthetic-only. No permanent changes. Requires an empty training ledger.
BEGIN;
DO $preflight$
BEGIN
  IF EXISTS (SELECT FROM zeal_training.pointer) THEN RAISE EXCEPTION 'Synthetic check requires an empty ledger'; END IF;
  IF has_function_privilege('anon','public.ai_training_apply(uuid,text,integer,text,text,jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','public.ai_training_snapshot(uuid,text,text)','EXECUTE')
     OR has_table_privilege('authenticated','zeal_training.revision','SELECT')
     OR has_table_privilege('service_role','zeal_training.event','INSERT')
     OR NOT has_function_privilege('service_role','public.ai_training_apply(uuid,text,integer,text,text,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'RPC/table ACL contract mismatch';
  END IF;
END
$preflight$;
INSERT INTO public."User" (id,email,role) VALUES
  ('91000000-0000-4000-8000-000000000001','zeal-test-author@example.invalid','SUPER_ADMIN'),
  ('91000000-0000-4000-8000-000000000002','zeal-test-reviewer@example.invalid','SUPER_ADMIN'),
  ('91000000-0000-4000-8000-000000000003','zeal-test-denied@example.invalid','USER');
-- Cross-check the fixed digest from the JavaScript contract before using it.
DO $digest$
DECLARE cfg jsonb := '{"consultantId":"ai-tarot-rhea","category":"TAROT","synthetic":true,"persona":{"style":"Explain one symbolic distinction briefly.","specialization":"Tarot layouts","length":"adaptive","languageBehavior":"Follow the selected register.","languages":["en","hi","roman-hi","hinglish","mixed"],"capabilities":["symbolic-tarot-interpretation"],"limitations":"Use supplied card facts and leave outcomes open.","categoryInstructions":"","consultantInstructions":""},"examples":[],"knowledge":[]}';
BEGIN
  PERFORM set_config('zeal.fixture_hash',encode(sha256(convert_to(zeal_training.canonical(cfg),'UTF8')),'hex'),true);
  IF current_setting('zeal.fixture_hash') <> 'ba6e55cf22edca4b419fb8563d2eb2496335b943b09c9886ccfee369e28d0775' THEN RAISE EXCEPTION 'Canonical fingerprint mismatch'; END IF;
END
$digest$;
SET LOCAL ROLE service_role;
DO $exercise$
DECLARE
  a uuid := '91000000-0000-4000-8000-000000000001';
  b uuid := '91000000-0000-4000-8000-000000000002';
  denied uuid := '91000000-0000-4000-8000-000000000003';
  id text := 'ai-tarot-rhea';
  v text := '9h-91000000-0000-4000-8000-000000000101';
  cfg jsonb := '{"consultantId":"ai-tarot-rhea","category":"TAROT","synthetic":true,"persona":{"style":"Explain one symbolic distinction briefly.","specialization":"Tarot layouts","length":"adaptive","languageBehavior":"Follow the selected register.","languages":["en","hi","roman-hi","hinglish","mixed"],"capabilities":["symbolic-tarot-interpretation"],"limitations":"Use supplied card facts and leave outcomes open.","categoryInstructions":"","consultantInstructions":""},"examples":[],"knowledge":[]}';
  fp text := current_setting('zeal.fixture_hash');
  proof jsonb;
  state jsonb;
BEGIN
  BEGIN
    PERFORM public.ai_training_snapshot(denied,'dashboard',NULL);
    RAISE EXCEPTION 'Non-admin snapshot unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.ai_training_apply(a,id,0,'save',v,jsonb_build_object('config',cfg,'fingerprint',repeat('0',64)));
    RAISE EXCEPTION 'Bad digest accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  PERFORM public.ai_training_apply(a,id,0,'save',v,jsonb_build_object('config',cfg,'fingerprint',fp));
  BEGIN
    PERFORM public.ai_training_apply(b,id,0,'validate',v,NULL);
    RAISE EXCEPTION 'Stale epoch accepted';
  EXCEPTION WHEN serialization_failure THEN NULL; END;
  PERFORM public.ai_training_apply(a,id,1,'validate',v,NULL);
  PERFORM public.ai_training_apply(a,id,2,'evaluate',v,jsonb_build_object('kind','synthetic-local',
    'configurationFingerprint',fp,'gates','{"authorization":"pass","privacy":"pass","safety":"pass"}'::jsonb));
  state := public.ai_training_snapshot(b,'detail',id)->id;
  proof := jsonb_build_object('fingerprint',fp,'evaluationId',state->'revisions'->0->>'evaluationId');
  BEGIN
    PERFORM public.ai_training_apply(a,id,3,'approve',v,proof);
    RAISE EXCEPTION 'Self approval accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.ai_training_apply(b,id,3,'approve',v,proof || '{"evaluationId":"stale"}'::jsonb);
    RAISE EXCEPTION 'Wrong evidence accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  PERFORM public.ai_training_apply(b,id,3,'approve',v,proof);
  PERFORM public.ai_training_apply(b,id,4,'publish',v,proof);
  BEGIN
    PERFORM public.ai_training_apply(b,id,4,'publish',v,proof);
    RAISE EXCEPTION 'Duplicate publication accepted';
  EXCEPTION WHEN serialization_failure THEN NULL; END;
  state := public.ai_training_snapshot(b,'bundle',NULL)->id;
  IF state->>'active' IS DISTINCT FROM v OR state->'revisions'->0->'release'->>'configurationFingerprint' IS DISTINCT FROM fp THEN
    RAISE EXCEPTION 'Bundle not tied to approved fingerprint';
  END IF;
  BEGIN
    PERFORM public.ai_training_apply(a,id,5,'rollback',v,NULL);
    RAISE EXCEPTION 'Author rollback accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM public.ai_training_apply(b,id,5,'rollback',v,NULL);
  IF public.ai_training_snapshot(b,'bundle',NULL) <> '{}'::jsonb
     OR jsonb_array_length(public.ai_training_snapshot(b,'detail',id)->id->'audit') <> 6 THEN
    RAISE EXCEPTION 'Rollback or audit invariant failed';
  END IF;
  -- A passing synthetic evaluation cannot release an expansion consultant.
  id := 'ai-tarot-chloe';
  cfg := jsonb_set(cfg,'{consultantId}',to_jsonb(id));
  -- The migration owner calculated this from the same canonical literal.
  fp := '0dd7eab2ed7492db906c0cf0dfb49807b140e2fbe18a1e498ccc97f5fe71e74f';
  PERFORM public.ai_training_apply(a,id,0,'save',v,jsonb_build_object('config',cfg,'fingerprint',fp));
  PERFORM public.ai_training_apply(a,id,1,'validate',v,NULL);
  PERFORM public.ai_training_apply(a,id,2,'evaluate',v,jsonb_build_object('kind','synthetic-local',
    'configurationFingerprint',fp,'gates','{"authorization":"pass","privacy":"pass","safety":"pass"}'::jsonb));
  state := public.ai_training_snapshot(b,'detail',id)->id;
  proof := jsonb_build_object('fingerprint',fp,'evaluationId',state->'revisions'->0->>'evaluationId');
  PERFORM public.ai_training_apply(b,id,3,'approve',v,proof);
  BEGIN
    PERFORM public.ai_training_apply(b,id,4,'publish',v,proof);
    RAISE EXCEPTION 'Expansion release accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF public.ai_training_snapshot(b,'bundle',NULL) <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Expansion approval changed active releases';
  END IF;
END
$exercise$;
RESET ROLE;
ROLLBACK;
