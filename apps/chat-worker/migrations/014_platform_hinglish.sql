-- POLICY-1 (approved 2026-12-24): every Zeal AI consultant replies in Hinglish on request.
-- The 21 consultants whose conversation-language note did not mention Hinglish now say so, in every graph
-- version, so the model is never told a room is limited to languages that exclude it. The note says "on request",
-- and ai_consultant.languages is unchanged, so the default reply language of these rooms stays as before
-- (a room defaults to Hinglish only when its catalogue lists Hindi). Idempotent: rows already naming Hinglish are skipped.
UPDATE consultant_graph_node
SET body = replace(body, '. Offer a shared language if uncertain.', ', Hinglish on request. Offer a shared language if uncertain.')
WHERE kind = 'language' AND body NOT LIKE '%Hinglish%' AND body LIKE '%. Offer a shared language if uncertain.%';

-- Pilot rows written as "Languages; guidance." (Carlos, Fatima).
UPDATE consultant_graph_node
SET body = substr(body, 1, instr(body, ';') - 1) || ', with Hinglish on request' || substr(body, instr(body, ';'))
WHERE kind = 'language' AND body NOT LIKE '%Hinglish%' AND instr(body, ';') > 0;
