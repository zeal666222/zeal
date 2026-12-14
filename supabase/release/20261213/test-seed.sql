INSERT INTO public."User" (id)
SELECT ('00000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid FROM generate_series(1, 6) i;

INSERT INTO public."BirthProfile" ("userId", "fullName", "dateOfBirth", "timeOfBirth", "placeOfBirth")
SELECT id, 'Synthetic', DATE '2000-02-16', TIME '11:29', 'Synthetic Town' FROM public."User";

INSERT INTO zeal_training.revision (consultant_id, version, ordinal, fingerprint, payload, author)
VALUES ('ai-astro-priya', '9h-00000000-0000-4000-8000-000000000001', 1, repeat('a', 64), '{}',
        '00000000-0000-4000-8000-000000000001');
INSERT INTO zeal_training.pointer (consultant_id, head, active, epoch)
SELECT consultant_id, version, version, 3 FROM zeal_training.revision;
INSERT INTO zeal_training.event (consultant_id, epoch, version, action, actor)
SELECT consultant_id, i, version, action, author FROM zeal_training.revision
CROSS JOIN (VALUES (1, 'save'), (2, 'validate'), (3, 'publish')) AS history(i, action);
