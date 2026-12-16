BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '5s';
CREATE FUNCTION public.studio_owner(c uuid, a uuid) RETURNS boolean LANGUAGE sql SET search_path='' AS $$
SELECT EXISTS(SELECT 1 FROM public."Consultant" x JOIN public."User" u ON u.id=x."userId" JOIN auth.users z ON z.id=u.id
WHERE x.id=c AND u.id=a AND x.status='VERIFIED' AND x."isActive" AND u.role='CLIENT_ADMIN')
$$;
CREATE FUNCTION public.studio_staff(a uuid, super_only boolean) RETURNS boolean LANGUAGE sql SET search_path='' AS $$
SELECT EXISTS(SELECT 1 FROM public."User" u JOIN auth.users z ON z.id=u.id WHERE u.id=a AND
(u.role='SUPER_ADMIN' OR (NOT super_only AND u.role='ADMIN')) AND z.raw_app_meta_data->>'role'=u.role::text)
$$;
CREATE FUNCTION public.studio_rates(r jsonb) RETURNS boolean LANGUAGE sql SET search_path='' AS $$
SELECT CASE WHEN jsonb_typeof(r) IS DISTINCT FROM 'object' OR r='{}' THEN false ELSE NOT EXISTS(
SELECT 1 FROM jsonb_each(r) e WHERE e.key NOT IN ('perMinuteRate','chatRate','audioRate','videoRate','physicalRate')
OR CASE WHEN jsonb_typeof(e.value)='number' THEN NOT ((e.value::text)::numeric BETWEEN 10 AND 5000
AND round((e.value::text)::numeric,2)=(e.value::text)::numeric) ELSE true END) END
$$;
CREATE UNIQUE INDEX studio_one_pending_price ON public."PricingChangeRequest" ("consultantId") WHERE status='PENDING';
CREATE FUNCTION public.request_pricing_change(p_consultant_id uuid,p_requested jsonb,p_reason text,p_actor_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public."Consultant"%ROWTYPE; req uuid;
BEGIN
SELECT * INTO c FROM public."Consultant" WHERE id=p_consultant_id FOR UPDATE;
IF NOT public.studio_owner(c.id,p_actor_id) THEN RETURN '{"error":"forbidden"}'; END IF;
IF NOT public.studio_rates(p_requested) OR length(trim(coalesce(p_reason,''))) NOT BETWEEN 30 AND 1000 THEN
RETURN '{"error":"invalid_rates_or_reason"}'; END IF;
IF EXISTS (SELECT 1 FROM public."PricingChangeRequest" WHERE "consultantId"=c.id AND status='PENDING') THEN
 RETURN '{"error":"already_pending"}';
END IF;
INSERT INTO public."PricingChangeRequest" ("consultantId","requestedBy","currentRates","requestedRates",reason)
VALUES(c.id,p_actor_id,jsonb_build_object('perMinuteRate',c."perMinuteRate",'chatRate',c."chatRate",'audioRate',c."audioRate",'videoRate',c."videoRate",'physicalRate',c."physicalRate"),p_requested,trim(p_reason))
ON CONFLICT ("consultantId") WHERE status='PENDING' DO NOTHING RETURNING id INTO req;
IF req IS NULL THEN RETURN '{"error":"already_pending"}'; END IF;
RETURN jsonb_build_object('success',true,'requestId',req);
END $$;
CREATE FUNCTION public.studio_price_decision(p uuid,n text,a uuid,approve boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $$
DECLARE r public."PricingChangeRequest"%ROWTYPE; c uuid; f text; old_rate numeric; new_rate numeric;
BEGIN
IF NOT public.studio_staff(a,true) THEN RETURN '{"error":"forbidden"}'; END IF;
-- Request creation and both decisions lock the consultant before the request.
SELECT x.id INTO c FROM public."Consultant" x
 WHERE x.id=(SELECT "consultantId" FROM public."PricingChangeRequest" WHERE id=p) FOR UPDATE;
IF NOT FOUND THEN RETURN '{"error":"not_pending"}'; END IF;
SELECT * INTO r FROM public."PricingChangeRequest" WHERE id=p AND "consultantId"=c FOR UPDATE;
IF NOT FOUND OR r.status<>'PENDING' THEN RETURN '{"error":"not_pending"}'; END IF;
IF length(coalesce(n,''))>1000 OR (NOT approve AND length(trim(coalesce(n,'')))<10) THEN RETURN '{"error":"invalid_reason"}'; END IF;
IF approve THEN
IF NOT public.studio_owner(r."consultantId",r."requestedBy") OR NOT public.studio_rates(r."requestedRates") THEN RETURN '{"error":"invalid_request"}'; END IF;
FOR f IN SELECT jsonb_object_keys(r."requestedRates") LOOP
 new_rate := (r."requestedRates"->>f)::numeric;
 EXECUTE format('SELECT %I FROM public."Consultant" WHERE id=$1',f) INTO old_rate USING r."consultantId";
 EXECUTE format('UPDATE public."Consultant" SET %I=$1 WHERE id=$2',f) USING new_rate,r."consultantId";
 INSERT INTO public."RateChangeLog" ("targetType","targetId",field,"oldValue","newValue","changedBy",reason,"requestId")
 VALUES ('CONSULTANT',r."consultantId",f,coalesce(old_rate,0),new_rate,a,coalesce(n,'Approved'),p);
END LOOP;
END IF;
UPDATE public."PricingChangeRequest" SET status=CASE WHEN approve THEN 'APPROVED' ELSE 'REJECTED' END,
 "reviewedBy"=a,"reviewedAt"=now(),"updatedAt"=now(),"rejectionReason"=CASE WHEN NOT approve THEN trim(n) END WHERE id=p;
INSERT INTO public."Notification" ("userId",type,message,"redirectUrl","actorId") VALUES
(r."requestedBy",'system',CASE WHEN approve THEN 'Pricing request approved.' ELSE 'Pricing request rejected.' END,'/admin/consultant/pricing',a::text);
RETURN jsonb_build_object('success',true,'userId',r."requestedBy");
END $$;
CREATE FUNCTION public.approve_pricing_change(p_request_id uuid,p_note text,p_actor_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$ SELECT public.studio_price_decision(p_request_id,p_note,p_actor_id,true) $$;
CREATE FUNCTION public.reject_pricing_change(p_request_id uuid,p_reason text,p_actor_id uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$ SELECT public.studio_price_decision(p_request_id,p_reason,p_actor_id,false) $$;
CREATE FUNCTION public.update_consultant_bank(p_actor uuid,p_account_number text,p_ifsc text,p_account_holder text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c uuid;
BEGIN
IF coalesce(p_account_number,'') !~ '^[0-9]{9,30}$' OR coalesce(p_ifsc,'') !~ '^[A-Z]{4}0[A-Z0-9]{6}$'
 OR length(trim(coalesce(p_account_holder,''))) NOT BETWEEN 2 AND 100 THEN RETURN '{"error":"invalid_bank"}'; END IF;
SELECT id INTO c FROM public."Consultant" WHERE "userId"=p_actor FOR UPDATE;
IF NOT public.studio_owner(c,p_actor) THEN RETURN '{"error":"forbidden"}'; END IF;
UPDATE public."Consultant" SET "bankAccountNumber"=p_account_number,"bankIfsc"=p_ifsc,"bankAccountHolder"=trim(p_account_holder) WHERE id=c;
RETURN '{"success":true}';
END $$;
CREATE FUNCTION public.get_consultant_bank(p_actor uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
SELECT coalesce((SELECT jsonb_build_object('success',true,'accountNumber',CASE WHEN "bankAccountNumber" IS NOT NULL THEN 'XXXX'||right("bankAccountNumber",4) END,
'ifsc',"bankIfsc",'accountHolder',"bankAccountHolder") FROM public."Consultant"
WHERE "userId"=p_actor AND public.studio_owner(id,p_actor)), '{"error":"forbidden"}'::jsonb)
$$;
CREATE FUNCTION public.upsert_consultant_page(p_actor uuid,p_consultant_id uuid,p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE page public."ConsultantPage"%ROWTYPE;
BEGIN
PERFORM 1 FROM public."Consultant" WHERE id=p_consultant_id FOR UPDATE;
IF NOT public.studio_owner(p_consultant_id,p_actor) THEN RETURN '{"error":"forbidden"}'; END IF;
IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR octet_length(p_patch::text)>50000 OR
 EXISTS(SELECT 1 FROM jsonb_object_keys(p_patch) k WHERE k NOT IN ('heroTitle','heroSubtitle','heroImageUrl','coverImageUrl','aboutHeading','aboutBody','showServices','servicesHeading','showTestimonials','testimonialsHeading','showContact','contactWhatsapp','contactEmail','contactPhone','seoTitle','seoDescription','seoKeywords','themeConfig','customSections','isPublished')) THEN RETURN '{"error":"invalid_page"}'; END IF;
INSERT INTO public."ConsultantPage" ("consultantId") VALUES(p_consultant_id) ON CONFLICT ("consultantId") DO NOTHING;
SELECT * INTO page FROM public."ConsultantPage" WHERE "consultantId"=p_consultant_id FOR UPDATE;
page := jsonb_populate_record(page,p_patch);
UPDATE public."ConsultantPage" SET "heroTitle"=page."heroTitle",
 "heroSubtitle"=page."heroSubtitle",
 "heroImageUrl"=page."heroImageUrl",
 "coverImageUrl"=page."coverImageUrl",
 "aboutHeading"=page."aboutHeading",
 "aboutBody"=page."aboutBody",
 "showServices"=page."showServices",
 "servicesHeading"=page."servicesHeading",
 "showTestimonials"=page."showTestimonials",
 "testimonialsHeading"=page."testimonialsHeading",
 "showContact"=page."showContact",
 "contactWhatsapp"=page."contactWhatsapp",
 "contactEmail"=page."contactEmail",
 "contactPhone"=page."contactPhone",
 "seoTitle"=page."seoTitle",
 "seoDescription"=page."seoDescription",
 "seoKeywords"=page."seoKeywords",
 "themeConfig"=page."themeConfig",
 "customSections"=page."customSections",
 "isPublished"=page."isPublished",
 "publishedAt"=CASE WHEN page."isPublished" THEN coalesce(page."publishedAt",now()) END,"updatedAt"=now()
 WHERE "consultantId"=p_consultant_id;
RETURN '{"success":true}';
END $$;
CREATE FUNCTION public.get_consultant_page(p_consultant_id uuid,p_actor uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
SELECT CASE WHEN public.studio_owner(p_consultant_id,p_actor) THEN
jsonb_build_object('success',true,'page',(SELECT to_jsonb(p) FROM public."ConsultantPage" p WHERE p."consultantId"=p_consultant_id))
ELSE '{"error":"forbidden"}'::jsonb END
$$;

CREATE FUNCTION public.request_withdrawal(p_actor uuid,p_amount numeric,p_upi text,p_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE w public."Wallet"%ROWTYPE; t public."Transaction"%ROWTYPE; ref text;
BEGIN
IF p_key IS NULL OR NOT coalesce(p_amount BETWEEN 0.01 AND 100000 AND round(p_amount,2)=p_amount,false)
 OR coalesce(p_upi,'') !~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,32}$' THEN RETURN '{"error":"invalid_request"}'; END IF;
IF NOT EXISTS(SELECT 1 FROM public."Consultant" WHERE "userId"=p_actor AND public.studio_owner(id,p_actor))
THEN RETURN '{"error":"forbidden"}'; END IF;
ref := 'studio-withdraw:'||p_actor||':'||p_key;
SELECT * INTO w FROM public."Wallet" WHERE "userId"=p_actor FOR UPDATE;
IF NOT FOUND THEN RETURN '{"error":"wallet_not_found"}'; END IF;
SELECT * INTO t FROM public."Transaction" WHERE "referenceId"=ref;
IF FOUND THEN
 IF t."walletId"<>w.id OR t.type<>'WITHDRAWAL_REQUEST' OR t.amount::numeric<>-p_amount
 OR t.metadata->>'upiId' IS DISTINCT FROM p_upi THEN RETURN '{"error":"reference_conflict"}'; END IF;
 RETURN jsonb_build_object('success',true,'transactionId',t.id,'idempotent',true);
END IF;
IF NOT (w.balance::numeric BETWEEN p_amount AND 1e15 AND w."pendingOut"::numeric BETWEEN 0 AND 1e15)
THEN RETURN '{"error":"insufficient_balance_or_invalid_wallet"}'; END IF;
UPDATE public."Wallet" SET balance=w.balance::numeric-p_amount,"pendingOut"=w."pendingOut"::numeric+p_amount,
 version=w.version+1,"updatedAt"=now() WHERE id=w.id;
INSERT INTO public."Transaction" (id,"walletId",type,amount,balance,description,"referenceId",metadata)
VALUES(gen_random_uuid(),w.id,'WITHDRAWAL_REQUEST',-p_amount,w.balance::numeric-p_amount,'Withdrawal request',ref,
jsonb_build_object('pending',true,'status','PENDING','upiId',p_upi)) RETURNING * INTO t;
RETURN jsonb_build_object('success',true,'transactionId',t.id);
END $$;
CREATE FUNCTION public.process_withdrawal(p_txn_id uuid,p_action text,p_actor_id uuid,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public."Transaction"%ROWTYPE; w public."Wallet"%ROWTYPE; destination text; amount numeric;
BEGIN
IF NOT public.studio_staff(p_actor_id,false) THEN RETURN '{"error":"forbidden"}'; END IF;
destination:=CASE p_action WHEN 'APPROVE' THEN 'APPROVED_FOR_PAYOUT' WHEN 'REJECT' THEN 'REJECTED' END;
IF destination IS NULL OR length(coalesce(p_reason,''))>1000 THEN RETURN '{"error":"invalid_decision"}'; END IF;
SELECT * INTO w FROM public."Wallet" WHERE id=(SELECT "walletId" FROM public."Transaction" WHERE id=p_txn_id) FOR UPDATE;
SELECT * INTO t FROM public."Transaction" WHERE id=p_txn_id FOR UPDATE;
IF NOT FOUND OR w.id IS NULL OR t.type<>'WITHDRAWAL_REQUEST' OR t."walletId"<>w.id
 OR t."referenceId" IS NULL OR t."referenceId" NOT LIKE ('studio-withdraw:'||w."userId"||':%')
THEN RETURN '{"error":"manual_review_required"}'; END IF;
IF t.metadata->>'status'=destination THEN RETURN '{"success":true,"idempotent":true}'; END IF;
IF t.metadata->>'status' IS DISTINCT FROM 'PENDING' THEN RETURN '{"error":"not_pending"}'; END IF;
amount:=-t.amount::numeric;
IF NOT (amount BETWEEN 0.01 AND 100000 AND w."pendingOut"::numeric BETWEEN amount AND 1e15
  AND w.balance::numeric BETWEEN 0 AND 1e15) THEN RETURN '{"error":"hold_requires_review"}'; END IF;
IF p_action='REJECT' THEN
 UPDATE public."Wallet" SET balance=w.balance::numeric+amount,"pendingOut"=w."pendingOut"::numeric-amount,
 version=w.version+1,"updatedAt"=now() WHERE id=w.id;
 INSERT INTO public."Transaction" (id,"walletId",type,amount,balance,description,"referenceId")
 VALUES(gen_random_uuid(),w.id,'REFUND',amount,w.balance::numeric+amount,'Withdrawal hold released', 'studio-withdraw-refund:'||t.id);
END IF;
UPDATE public."Transaction" SET metadata=t.metadata||jsonb_build_object('pending',false,'status',destination,
 'reviewedBy',p_actor_id,'reviewedAt',now(),'reason',p_reason),"updatedAt"=now() WHERE id=t.id;
RETURN jsonb_build_object('success',true,'status',destination);
END $$;

-- Only the server may mutate these records. Public pages also require an active published row.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public."PricingChangeRequest", public."RateChangeLog", public."ConsultantPage"
FROM PUBLIC, anon, authenticated;
ALTER TABLE public."ConsultantPage" ENABLE ROW LEVEL SECURITY;
CREATE POLICY studio_published_only ON public."ConsultantPage" AS RESTRICTIVE FOR SELECT TO anon, authenticated
USING ("isPublished" IS TRUE);

CREATE FUNCTION public.studio_guard_consultant_sensitive() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND
 ROW(NEW."bankAccountNumber",NEW."bankIfsc",NEW."bankAccountHolder",NEW."perMinuteRate",NEW."chatRate",NEW."audioRate",NEW."videoRate",NEW."physicalRate")
 IS DISTINCT FROM ROW(OLD."bankAccountNumber",OLD."bankIfsc",OLD."bankAccountHolder",OLD."perMinuteRate",OLD."chatRate",OLD."audioRate",OLD."videoRate",OLD."physicalRate")
 THEN RAISE EXCEPTION 'Studio sensitive fields require server approval' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER studio_guard_consultant_sensitive BEFORE UPDATE ON public."Consultant"
FOR EACH ROW EXECUTE FUNCTION public.studio_guard_consultant_sensitive();
REVOKE INSERT ON public."Consultant" FROM PUBLIC, anon, authenticated;

DO $acl$
DECLARE f record; cols text;
BEGIN
-- Preserve existing public column reads while excluding raw bank data.
SELECT string_agg(quote_ident(attname), ',') INTO cols FROM pg_attribute
 WHERE attrelid='public."Consultant"'::regclass AND attnum>0 AND NOT attisdropped
 AND attname NOT IN ('bankAccountNumber','bankIfsc','bankAccountHolder');
FOR f IN SELECT unnest(ARRAY['anon','authenticated']) AS role_name LOOP
 IF has_table_privilege(f.role_name,'public."Consultant"','SELECT') THEN
   EXECUTE format('GRANT SELECT (%s) ON public."Consultant" TO %I',cols,f.role_name);
 END IF;
END LOOP;
REVOKE SELECT ON public."Consultant" FROM PUBLIC, anon, authenticated;
REVOKE SELECT ("bankAccountNumber","bankIfsc","bankAccountHolder") ON public."Consultant" FROM PUBLIC, anon, authenticated;
IF EXISTS (SELECT 1 FROM unnest(ARRAY['anon','authenticated']) AS r(role_name)
 CROSS JOIN unnest(ARRAY['bankAccountNumber','bankIfsc','bankAccountHolder']) AS c(field)
 WHERE has_column_privilege(r.role_name,'public."Consultant"',c.field,'SELECT'))
 THEN RAISE EXCEPTION 'Inherited bank read grant requires review'; END IF;
FOR f IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p
 JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN
 ('studio_guard_consultant_sensitive','studio_owner','studio_staff','studio_rates','studio_price_decision','request_pricing_change','approve_pricing_change',
 'reject_pricing_change','request_withdrawal','process_withdrawal','get_consultant_bank','update_consultant_bank',
 'upsert_consultant_page','get_consultant_page') LOOP
 EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role',f.sig);
 IF f.proname NOT LIKE 'studio_%' THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f.sig); END IF;
 IF has_function_privilege('anon',f.sig,'EXECUTE') OR has_function_privilege('authenticated',f.sig,'EXECUTE')
 THEN RAISE EXCEPTION 'Unexpected client grant on %',f.sig; END IF;
END LOOP;
END $acl$;
NOTIFY pgrst, 'reload schema';
ROLLBACK;
