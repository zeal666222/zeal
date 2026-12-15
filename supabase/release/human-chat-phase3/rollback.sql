-- Financial rollback is a stop-and-drain, never a deletion of committed history.
BEGIN;
UPDATE public."HumanChatBillingPolicy" SET enabled=false WHERE singleton;
COMMIT;

BEGIN READ ONLY;
SELECT state,count(*) FROM public."HumanChatPaidSession" WHERE settled_at IS NULL GROUP BY state;
ROLLBACK;
