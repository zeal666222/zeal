-- Apply only after Human Chat Phase 2, on primary zeal-dev.
BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '5s';

DO $preflight$
BEGIN
  IF to_regprocedure('public.human_chat_store_message(uuid,uuid,uuid,text)') IS NULL
    OR to_regprocedure('public.human_chat_member(uuid,uuid)') IS NULL
    OR NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public."Wallet"'::regclass
      AND attname='version' AND atttypid IN ('integer'::regtype,'bigint'::regtype) AND attnotnull AND NOT attisdropped)
    OR NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid
      WHERE i.indrelid = 'public."Wallet"'::regclass AND i.indisunique AND i.indisvalid
        AND i.indpred IS NULL AND i.indnkeyatts = 1 AND i.indkey[0] = a.attnum AND a.attname = 'userId')
    OR NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid
      WHERE i.indrelid = 'public."Consultant"'::regclass AND i.indisunique AND i.indisvalid
        AND i.indpred IS NULL AND i.indnkeyatts = 1 AND i.indkey[0] = a.attnum AND a.attname = 'userId')
    OR NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid
      WHERE i.indrelid = 'public."Transaction"'::regclass AND i.indisunique AND i.indisvalid
        AND i.indnkeyatts = 1 AND i.indkey[0] = a.attnum AND a.attname = 'referenceId'
        AND (i.indpred IS NULL OR pg_get_expr(i.indpred, i.indrelid) = '("referenceId" IS NOT NULL)')) THEN
    RAISE EXCEPTION 'Human Chat Phase 2, wallet versioning and unique consultant/wallet/ledger keys are required';
  END IF;
END;
$preflight$;

-- Deliberately empty. The release owner must approve and provision every value.
CREATE TABLE public."HumanChatBillingPolicy" (
  singleton boolean PRIMARY KEY CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  model text NOT NULL CHECK (model = 'postpaid_completed_minutes'),
  fee_bps integer NOT NULL CHECK (fee_bps BETWEEN 0 AND 10000),
  fee_rounding text NOT NULL CHECK (fee_rounding = 'nearest_paise_per_minute'),
  minimum_minutes integer NOT NULL CHECK (minimum_minutes BETWEEN 1 AND 60),
  gap_seconds integer NOT NULL CHECK (gap_seconds BETWEEN 20 AND 120),
  idle_seconds integer NOT NULL CHECK (idle_seconds > gap_seconds AND idle_seconds <= 3600),
  max_minutes integer NOT NULL CHECK (max_minutes BETWEEN 1 AND 480),
  last_sweep_at timestamptz,
  CHECK (minimum_minutes <= max_minutes)
);

CREATE TABLE public."HumanChatPaidSession" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public."Conversation"(id),
  payer_id uuid NOT NULL REFERENCES public."User"(id),
  consultant_id uuid NOT NULL REFERENCES public."Consultant"(id),
  consultant_user_id uuid NOT NULL REFERENCES public."User"(id),
  payer_wallet_id uuid NOT NULL REFERENCES public."Wallet"(id),
  consultant_wallet_id uuid NOT NULL REFERENCES public."Wallet"(id),
  rate_paise integer NOT NULL CHECK (rate_paise > 0),
  fee_paise integer NOT NULL CHECK (fee_paise BETWEEN 0 AND rate_paise),
  gap_seconds integer NOT NULL, idle_seconds integer NOT NULL, max_minutes integer NOT NULL,
  state text NOT NULL CHECK (state IN ('running', 'paused', 'settlement_pending', 'ended')),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  active_ms bigint NOT NULL DEFAULT 0 CHECK (active_ms >= 0),
  charged_minutes integer NOT NULL DEFAULT 0 CHECK (charged_minutes >= 0),
  settled_paise bigint, settled_at timestamptz, stop_reason text,
  CHECK (payer_id <> consultant_user_id AND payer_wallet_id <> consultant_wallet_id),
  CHECK ((state = 'ended') = (settled_at IS NOT NULL AND settled_paise IS NOT NULL))
);
CREATE UNIQUE INDEX zeal_human_chat_one_open_payer ON public."HumanChatPaidSession"(payer_id) WHERE settled_at IS NULL;
CREATE INDEX zeal_human_chat_due ON public."HumanChatPaidSession"(last_seen_at) WHERE settled_at IS NULL;

CREATE TABLE public."HumanChatChargedMinute" (
  session_id uuid NOT NULL REFERENCES public."HumanChatPaidSession"(id),
  minute integer NOT NULL CHECK (minute > 0),
  debit_reference text NOT NULL UNIQUE,
  earning_reference text NOT NULL UNIQUE,
  charge_paise integer NOT NULL CHECK (charge_paise > 0),
  fee_paise integer NOT NULL CHECK (fee_paise BETWEEN 0 AND charge_paise),
  PRIMARY KEY (session_id, minute)
);

ALTER TABLE public."HumanChatBillingPolicy" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."HumanChatPaidSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."HumanChatChargedMinute" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."HumanChatBillingPolicy", public."HumanChatPaidSession", public."HumanChatChargedMinute"
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.human_chat_paid_snapshot(s public."HumanChatPaidSession")
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $sql$
  SELECT jsonb_build_object('success', true, 'sessionId', s.id, 'state', s.state, 'rate', s.rate_paise::numeric / 100,
    'cost', coalesce(s.settled_paise, s.charged_minutes::bigint * s.rate_paise)::numeric / 100,
    'minutesBilled', s.charged_minutes, 'elapsedSeconds', s.active_ms / 1000, 'reason', s.stop_reason);
$sql$;

-- This takes the same payer lock for every message ID and room. The message,
-- realtime publication and session insert share a transaction.
CREATE FUNCTION public.human_chat_send_customer(p_room uuid, p_actor uuid, p_message uuid, p_content text, p_accepted_rate_paise integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $sql$
DECLARE
  s public."HumanChatPaidSession"%ROWTYPE;
  policy public."HumanChatBillingPolicy"%ROWTYPE;
  partner public."Consultant"%ROWTYPE;
  buyer_wallet public."Wallet"%ROWTYPE;
  guide_wallet public."Wallet"%ROWTYPE;
  partner_count int; rate numeric; pennies int; message jsonb;
BEGIN
  IF NOT public.human_chat_member(p_room, p_actor) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('human-chat-payer:' || p_actor::text, 0));
  SELECT * INTO s FROM public."HumanChatPaidSession" WHERE payer_id = p_actor AND settled_at IS NULL FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public."Message" WHERE id = p_message) THEN
    -- A replay acknowledges the old message and cannot open a new session.
    message := public.human_chat_store_message(p_room,p_actor,p_message,p_content);
    IF message IS NULL THEN RETURN jsonb_build_object('error','message_conflict'); END IF;
    RETURN jsonb_build_object('message',message,'billing',CASE WHEN s.room_id = p_room THEN public.human_chat_paid_snapshot(s) END);
  END IF;

  SELECT count(*) INTO partner_count FROM public."ConversationParticipant" WHERE "conversationId" = p_room;
  SELECT c.* INTO partner FROM public."ConversationParticipant" cp JOIN public."Consultant" c ON c."userId" = cp."userId"
    WHERE cp."conversationId" = p_room AND cp."userId" <> p_actor ORDER BY c.id LIMIT 1;
  IF NOT FOUND THEN
    message := public.human_chat_store_message(p_room,p_actor,p_message,p_content);
    IF message IS NULL THEN RETURN jsonb_build_object('error','message_conflict'); END IF;
    RETURN jsonb_build_object('message',message,'billing',jsonb_build_object('success',true,'free',true,'rate',0));
  END IF;
  IF partner_count <> 2 OR partner.status::text IS DISTINCT FROM 'VERIFIED' OR partner."isActive" IS DISTINCT FROM true
    OR EXISTS (SELECT 1 FROM public."Consultant" WHERE "userId" = p_actor) THEN
    RETURN jsonb_build_object('error','paid_room_unavailable');
  END IF;
  IF s.id IS NOT NULL AND s.room_id = p_room AND s.consultant_id = partner.id THEN
    pennies := s.rate_paise;
  ELSE
    rate := coalesce(partner."chatRate", partner."perMinuteRate")::numeric * 100;
    IF rate IS NULL OR NOT (rate BETWEEN 0 AND 2147483647) OR rate <> trunc(rate) THEN RETURN jsonb_build_object('error','rate_unavailable'); END IF;
    pennies := rate::int;
  END IF;
  IF pennies = 0 THEN
    message := public.human_chat_store_message(p_room,p_actor,p_message,p_content);
    IF message IS NULL THEN RETURN jsonb_build_object('error','message_conflict'); END IF;
    RETURN jsonb_build_object('message',message,'billing',jsonb_build_object('success',true,'free',true,'rate',0));
  END IF;
  IF s.id IS NOT NULL THEN
    IF s.room_id <> p_room OR s.consultant_id <> partner.id THEN RETURN jsonb_build_object('error','active_session_exists'); END IF;
    IF NOT EXISTS (SELECT 1 FROM public."HumanChatBillingPolicy" WHERE singleton AND enabled AND last_sweep_at > clock_timestamp()-interval '2 minutes') THEN
      RETURN jsonb_build_object('error','paid_chat_disabled');
    END IF;
    IF s.state <> 'running' OR s.last_seen_at + make_interval(secs => s.gap_seconds) < clock_timestamp() THEN
      RETURN jsonb_build_object('error','resume_required','billing',public.human_chat_paid_snapshot(s));
    END IF;
    message := public.human_chat_store_message(p_room,p_actor,p_message,p_content);
    IF message IS NULL THEN RETURN jsonb_build_object('error','message_conflict'); END IF;
    RETURN jsonb_build_object('message',message,'billing',public.human_chat_paid_snapshot(s));
  END IF;

  SELECT * INTO policy FROM public."HumanChatBillingPolicy" WHERE singleton AND enabled AND last_sweep_at > clock_timestamp()-interval '2 minutes';
  IF NOT FOUND THEN RETURN jsonb_build_object('error','paid_chat_disabled'); END IF;
  IF p_accepted_rate_paise IS DISTINCT FROM pennies THEN
    RETURN jsonb_build_object('error','rate_confirmation_required','rate',pennies::numeric / 100);
  END IF;
  IF EXISTS (SELECT 1 FROM public."CallSession" c JOIN public."Conversation" r ON r.id=c."conversationId" WHERE c."userId" = p_actor
    AND c."bookingId" IS NULL AND c."isAI" IS FALSE AND c.status::text IN ('CONNECTED','INITIATED','ACTIVE')
    AND coalesce(r.metadata->>'aiConsultantId','')='' AND coalesce(r.metadata->>'type','')<>'ai') THEN
    RETURN jsonb_build_object('error','legacy_session_requires_review');
  END IF;
  SELECT * INTO buyer_wallet FROM public."Wallet" WHERE "userId" = p_actor FOR UPDATE;
  IF NOT FOUND OR NOT (buyer_wallet.balance::numeric BETWEEN 0 AND 1000000000000) THEN RETURN jsonb_build_object('error','wallet_unavailable'); END IF;
  SELECT * INTO guide_wallet FROM public."Wallet" WHERE "userId" = partner."userId";
  IF NOT FOUND OR NOT (guide_wallet.balance::numeric BETWEEN 0 AND 1000000000000) THEN RETURN jsonb_build_object('error','wallet_unavailable'); END IF;
  IF buyer_wallet.balance::numeric * 100 < pennies::bigint * policy.minimum_minutes THEN
    RETURN jsonb_build_object('error','insufficient_balance','available',buyer_wallet.balance,'required',pennies::numeric * policy.minimum_minutes / 100,'rate',pennies::numeric/100);
  END IF;
  message := public.human_chat_store_message(p_room,p_actor,p_message,p_content);
  IF message IS NULL THEN RETURN jsonb_build_object('error','message_conflict'); END IF;
  INSERT INTO public."HumanChatPaidSession" (room_id,payer_id,consultant_id,consultant_user_id,payer_wallet_id,consultant_wallet_id,
    rate_paise,fee_paise,gap_seconds,idle_seconds,max_minutes,state)
    VALUES (p_room,p_actor,partner.id,partner."userId",buyer_wallet.id,guide_wallet.id,pennies,
      round(pennies::numeric * policy.fee_bps / 10000)::int,policy.gap_seconds,policy.idle_seconds,policy.max_minutes,'running')
    RETURNING * INTO s;
  RETURN jsonb_build_object('message',message,'billing',public.human_chat_paid_snapshot(s));
END;
$sql$;

-- Private helpers. Only the session controller and expiry worker call these.
CREATE FUNCTION public.human_chat_paid_charge(s public."HumanChatPaidSession", p_minute integer)
RETURNS boolean LANGUAGE plpgsql SET search_path = '' AS $sql$
DECLARE
  ref text := 'human-chat:' || s.id::text || ':' || p_minute::text;
  buyer numeric; guide numeric;
  gross numeric := s.rate_paise::numeric / 100;
  earning numeric := (s.rate_paise - s.fee_paise)::numeric / 100;
BEGIN
  IF EXISTS (SELECT 1 FROM public."HumanChatChargedMinute" WHERE session_id = s.id AND minute = p_minute) THEN
    RAISE EXCEPTION 'Meter watermark does not match the minute journal';
  END IF;
  PERFORM id FROM public."Wallet" WHERE id IN (s.payer_wallet_id,s.consultant_wallet_id) ORDER BY id FOR UPDATE;
  SELECT balance INTO buyer FROM public."Wallet" WHERE id = s.payer_wallet_id AND "userId" = s.payer_id;
  SELECT balance INTO guide FROM public."Wallet" WHERE id = s.consultant_wallet_id AND "userId" = s.consultant_user_id;
  IF NOT (buyer BETWEEN 0 AND 1000000000000 AND guide BETWEEN 0 AND 1000000000000) OR buyer IS NULL OR guide IS NULL THEN
    RAISE EXCEPTION 'Billing wallet integrity check failed';
  END IF;
  IF buyer < gross THEN RETURN false; END IF;
  UPDATE public."Wallet" SET balance=buyer-gross, version=version+1, "updatedAt"=now() WHERE id=s.payer_wallet_id;
  UPDATE public."Wallet" SET balance=guide+earning, version=version+1, "updatedAt"=now() WHERE id=s.consultant_wallet_id;
  UPDATE public."Consultant" SET earnings=coalesce(earnings,0)+earning, "updatedAt"=now()
    WHERE id=s.consultant_id AND "userId"=s.consultant_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Billing consultant identity changed'; END IF;

  INSERT INTO public."Transaction" (id,"walletId",type,amount,balance,description,"referenceId") VALUES
    (gen_random_uuid(),s.payer_wallet_id,'PAYMENT',-gross,buyer-gross,'Human chat minute',ref),
    (gen_random_uuid(),s.consultant_wallet_id,'COMMISSION',earning,guide+earning,'Human chat earning',ref || ':earning');
  INSERT INTO public."HumanChatChargedMinute" VALUES(s.id,p_minute,ref,ref || ':earning',s.rate_paise,s.fee_paise);
  RETURN true;
END;
$sql$;

CREATE FUNCTION public.human_chat_paid_settle(s public."HumanChatPaidSession", p_reason text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $sql$
DECLARE entries bigint; committed bigint; mismatch boolean;
BEGIN
  SELECT count(*), coalesce(sum(m.charge_paise),0), coalesce(bool_or(
    debit.id IS NULL OR earning.id IS NULL OR debit."walletId" <> s.payer_wallet_id OR earning."walletId" <> s.consultant_wallet_id
    OR debit.type::text <> 'PAYMENT' OR earning.type::text <> 'COMMISSION'
    OR debit.amount::numeric <> -m.charge_paise::numeric/100 OR earning.amount::numeric <> (m.charge_paise-m.fee_paise)::numeric/100
    OR m.charge_paise <> s.rate_paise OR m.fee_paise <> s.fee_paise OR m.minute > s.charged_minutes),false)
  INTO entries,committed,mismatch
  FROM public."HumanChatChargedMinute" m
  LEFT JOIN public."Transaction" debit ON debit."referenceId"=m.debit_reference
  LEFT JOIN public."Transaction" earning ON earning."referenceId"=m.earning_reference
  WHERE m.session_id=s.id;
  IF mismatch OR entries <> s.charged_minutes THEN
    UPDATE public."HumanChatPaidSession" SET state='settlement_pending',stop_reason=p_reason,last_seen_at=clock_timestamp()
      WHERE id=s.id RETURNING * INTO s;
    RETURN public.human_chat_paid_snapshot(s) || jsonb_build_object('error','settlement_pending','success',false);
  END IF;
  UPDATE public."HumanChatPaidSession" SET state='ended',settled_at=clock_timestamp(),settled_paise=committed,stop_reason=p_reason
    WHERE id=s.id RETURNING * INTO s;
  RETURN public.human_chat_paid_snapshot(s);
END;
$sql$;

CREATE FUNCTION public.human_chat_paid_control(p_room uuid, p_actor uuid, p_session uuid, p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $sql$
DECLARE s public."HumanChatPaidSession"%ROWTYPE; stamp timestamptz; gap_ms bigint; target_ms bigint;
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('heartbeat','pause','resume','end')
    OR NOT public.human_chat_member(p_room,p_actor) THEN RETURN jsonb_build_object('error','forbidden'); END IF;
  SELECT * INTO s FROM public."HumanChatPaidSession" WHERE id=p_session AND room_id=p_room
    AND (payer_id=p_actor OR (p_action='end' AND consultant_user_id=p_actor)) FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','forbidden'); END IF;
  IF s.state='ended' THEN RETURN public.human_chat_paid_snapshot(s); END IF;
  IF s.state='settlement_pending' THEN RETURN public.human_chat_paid_settle(s,s.stop_reason); END IF;
  IF p_action='end' THEN RETURN public.human_chat_paid_settle(s,
    CASE WHEN p_actor=s.payer_id THEN 'ended_by_customer' ELSE 'ended_by_consultant' END); END IF;

  stamp := clock_timestamp();
  IF stamp >= s.last_seen_at + make_interval(secs => s.idle_seconds) THEN RETURN public.human_chat_paid_settle(s,'idle_timeout'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public."Consultant" c WHERE c.id=s.consultant_id AND c."userId"=s.consultant_user_id
    AND c.status::text='VERIFIED' AND c."isActive" IS TRUE)
    OR NOT public.human_chat_member(p_room,s.consultant_user_id) THEN RETURN public.human_chat_paid_settle(s,'consultant_unavailable'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public."HumanChatBillingPolicy" WHERE singleton AND enabled AND last_sweep_at > stamp-interval '2 minutes') THEN
    RETURN public.human_chat_paid_settle(s,'billing_disabled');
  END IF;
  IF s.state='paused' AND p_action IN ('heartbeat','pause') THEN RETURN public.human_chat_paid_snapshot(s); END IF;
  IF p_action='pause' OR (p_action='resume' AND s.state='paused') THEN
    UPDATE public."HumanChatPaidSession" SET state=CASE WHEN p_action='pause' THEN 'paused' ELSE 'running' END,
      last_seen_at=stamp WHERE id=s.id RETURNING * INTO s;
    RETURN public.human_chat_paid_snapshot(s);
  END IF;
  IF p_action='resume' THEN RETURN public.human_chat_paid_snapshot(s); END IF;

  IF s.state='running' THEN
    gap_ms := greatest(0,floor(extract(epoch FROM stamp-s.last_seen_at)*1000)::bigint);
    IF gap_ms <= s.gap_seconds::bigint*1000 THEN
      target_ms := least(s.active_ms+gap_ms,s.max_minutes::bigint*60000);
      WHILE s.charged_minutes < target_ms / 60000 LOOP
        IF NOT public.human_chat_paid_charge(s,s.charged_minutes+1) THEN
          UPDATE public."HumanChatPaidSession" SET charged_minutes=s.charged_minutes,active_ms=s.charged_minutes::bigint*60000
            WHERE id=s.id RETURNING * INTO s;
          RETURN public.human_chat_paid_settle(s,'insufficient_balance');
        END IF;
        s.charged_minutes := s.charged_minutes+1;
      END LOOP;
      s.active_ms := target_ms;
    ELSE
      s.state := 'paused';
    END IF;
  END IF;
  UPDATE public."HumanChatPaidSession" SET state=s.state,last_seen_at=stamp,active_ms=s.active_ms,charged_minutes=s.charged_minutes
    WHERE id=s.id RETURNING * INTO s;
  IF s.active_ms >= s.max_minutes::bigint*60000 THEN RETURN public.human_chat_paid_settle(s,'max_duration'); END IF;
  RETURN public.human_chat_paid_snapshot(s);
END;
$sql$;

CREATE FUNCTION public.human_chat_paid_current(p_room uuid,p_actor uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $sql$
  SELECT public.human_chat_paid_snapshot(s) FROM public."HumanChatPaidSession" s
  WHERE s.room_id=p_room AND s.payer_id=p_actor AND s.settled_at IS NULL AND public.human_chat_member(p_room,p_actor);
$sql$;

CREATE FUNCTION public.human_chat_paid_expire()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $sql$
DECLARE s public."HumanChatPaidSession"%ROWTYPE; processed int := 0;
BEGIN
  FOR s IN SELECT * FROM public."HumanChatPaidSession" WHERE settled_at IS NULL
    AND ((state='settlement_pending' AND last_seen_at <= clock_timestamp()-interval '1 minute')
         OR last_seen_at + make_interval(secs => idle_seconds) <= clock_timestamp())
    ORDER BY last_seen_at LIMIT 100 FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      PERFORM public.human_chat_paid_settle(s,coalesce(s.stop_reason,'idle_timeout'));
    EXCEPTION WHEN OTHERS THEN
      UPDATE public."HumanChatPaidSession" SET state='settlement_pending',last_seen_at=clock_timestamp(),
        stop_reason=coalesce(s.stop_reason,'idle_timeout') WHERE id=s.id;
      RAISE WARNING 'Human Chat expiry settlement requires retry (SQLSTATE %)',SQLSTATE;
    END;
    processed := processed + 1;
  END LOOP;
  UPDATE public."HumanChatBillingPolicy" SET last_sweep_at=clock_timestamp() WHERE singleton;
  RETURN processed;
END;
$sql$;

-- Keep the old ledgers, AI paths and booking sessions intact. Legacy generic
-- handlers may not create a competing metered session attached to a human room.
CREATE FUNCTION public.human_chat_block_legacy_start()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $sql$
BEGIN
  IF NEW."bookingId" IS NULL AND NEW."isAI" IS FALSE AND EXISTS (
    SELECT 1 FROM public."Conversation" c WHERE c.id=NEW."conversationId"
      AND coalesce(c.metadata->>'aiConsultantId','')='' AND coalesce(c.metadata->>'type','')<>'ai') THEN
    RAISE EXCEPTION 'Human chat starts through its first-message transaction' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$sql$;
CREATE TRIGGER zeal_human_chat_block_legacy_start BEFORE INSERT ON public."CallSession"
  FOR EACH ROW EXECUTE FUNCTION public.human_chat_block_legacy_start();

REVOKE ALL ON FUNCTION public.human_chat_paid_snapshot(public."HumanChatPaidSession"),
  public.human_chat_send_customer(uuid,uuid,uuid,text,integer), public.human_chat_paid_charge(public."HumanChatPaidSession",integer),
  public.human_chat_paid_settle(public."HumanChatPaidSession",text), public.human_chat_paid_control(uuid,uuid,uuid,text),
  public.human_chat_paid_current(uuid,uuid), public.human_chat_paid_expire(),public.human_chat_block_legacy_start()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.human_chat_send_customer(uuid,uuid,uuid,text,integer),
  public.human_chat_paid_control(uuid,uuid,uuid,text), public.human_chat_paid_current(uuid,uuid),public.human_chat_paid_expire() TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
