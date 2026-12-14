DO $$
BEGIN
  IF EXISTS (
    SELECT FROM release_birth_profiles old FULL JOIN public."BirthProfile" new USING ("userId")
    WHERE old.data IS DISTINCT FROM (to_jsonb(new) - 'd1Revision') OR new."d1Revision" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Birth profile data changed in the release batch';
  END IF;
  IF EXISTS (
    SELECT FROM release_avatars old FULL JOIN public."AIConsultant" new USING (id)
    WHERE old.avatar IS DISTINCT FROM new.avatar
  ) THEN
    RAISE EXCEPTION 'Consultant portraits changed in the release batch';
  END IF;
  IF EXISTS (
    WITH current_ledger AS (
      SELECT 'consultant' AS kind, to_jsonb(c) AS data FROM zeal_training.consultant c
      UNION ALL SELECT 'revision', to_jsonb(r) FROM zeal_training.revision r
      UNION ALL SELECT 'pointer', to_jsonb(p) FROM zeal_training.pointer p
      UNION ALL SELECT 'event', to_jsonb(e) FROM zeal_training.event e
    )
    (SELECT * FROM release_training_ledger EXCEPT ALL SELECT * FROM current_ledger)
    UNION ALL
    (SELECT * FROM current_ledger EXCEPT ALL SELECT * FROM release_training_ledger)
  ) THEN
    RAISE EXCEPTION 'Existing training ledger changed in the release batch';
  END IF;
END $$;
