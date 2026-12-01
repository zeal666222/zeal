-- Empty ledger only. Disable the application adapter and retain audit history
-- via a separately reviewed export before any rollback that affects real data.
BEGIN;
SET LOCAL lock_timeout = '3s';
LOCK TABLE zeal_training.consultant, zeal_training.revision, zeal_training.pointer, zeal_training.event IN ACCESS EXCLUSIVE MODE;
DO $guard$
BEGIN
  IF EXISTS (SELECT FROM zeal_training.event) OR EXISTS (SELECT FROM zeal_training.revision)
     OR EXISTS (SELECT FROM zeal_training.pointer) THEN
    RAISE EXCEPTION 'Nonempty AI Training ledger. Use a reviewed retention and rollback procedure.';
  END IF;
END
$guard$;
DROP FUNCTION public.ai_training_apply(uuid,text,integer,text,text,jsonb);
DROP FUNCTION public.ai_training_snapshot(uuid,text,text);
DROP FUNCTION zeal_training.actor_hash(uuid);
DROP FUNCTION zeal_training.canonical(jsonb);
DROP FUNCTION zeal_training.require_actor(uuid);
DROP TABLE zeal_training.event;
DROP TABLE zeal_training.pointer;
DROP TABLE zeal_training.revision;
DROP TABLE zeal_training.consultant;
DROP SCHEMA zeal_training;
COMMIT;
