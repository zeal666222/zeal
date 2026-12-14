-- Read-only and free of user identifiers. Use before and after the batch.
SELECT name FROM d1_migrations ORDER BY id;

SELECT (SELECT count(*) FROM ai_consultant) AS consultants,
       (SELECT count(*) FROM ai_consultant WHERE is_active = 1) AS active_consultants,
       (SELECT count(*) FROM conversation) AS conversations,
       (SELECT count(*) FROM conversation_participant) AS participants,
       (SELECT count(*) FROM message) AS messages,
       count(*) AS profiles,
       count(dob) AS profiles_with_dob,
       count(pob) AS profiles_with_place,
       count(tob) AS profiles_with_time,
       count(timezone) AS profiles_with_timezone
FROM seeker_profile;
