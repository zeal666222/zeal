-- Primary zeal-dev only. Catalog inspection and aggregate legacy inventory.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '15s';

SELECT current_database(), current_user, current_setting('transaction_read_only');
SELECT to_regprocedure('public.human_chat_store_message(uuid,uuid,uuid,text)') AS phase2_message_write,
  to_regprocedure('cron.schedule(text,text,text)') AS expiry_scheduler;

SELECT a.attrelid::regclass AS relation, a.attname, format_type(a.atttypid,a.atttypmod) AS storage_type,
  a.attnotnull, pg_get_expr(d.adbin,d.adrelid) AS column_default
FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
WHERE a.attrelid IN (to_regclass('public."Wallet"'),to_regclass('public."Transaction"'),to_regclass('public."CallSession"'),to_regclass('public."Consultant"'))
  AND a.attname IN ('id','userId','walletId','balance','escrow','version','type','amount','referenceId','chatRate','perMinuteRate','status','earnings','bookingId','conversationId','isAI')
  AND NOT a.attisdropped ORDER BY 1,2;
SELECT i.indrelid::regclass AS relation,i.indisunique,i.indisvalid,pg_get_indexdef(i.indexrelid)
FROM pg_index i WHERE i.indrelid IN (to_regclass('public."Wallet"'),to_regclass('public."Transaction"')) ORDER BY 1,4;

SELECT c.status::text, count(*) AS legacy_open_human_sessions,
  count(*) FILTER (WHERE c.amount > 0) AS sessions_with_nominal_amount
FROM public."CallSession" c JOIN public."Conversation" r ON r.id=c."conversationId"
WHERE c."bookingId" IS NULL AND c."isAI" IS FALSE AND c.status::text IN ('CONNECTED','INITIATED','ACTIVE')
  AND coalesce(r.metadata->>'aiConsultantId','')='' AND coalesce(r.metadata->>'type','')<>'ai'
GROUP BY c.status;
ROLLBACK;
