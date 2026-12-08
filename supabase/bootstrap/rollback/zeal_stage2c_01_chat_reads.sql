-- REVIEW ONLY. Coordinates with rolling back the callers. No CASCADE.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5s';
DROP POLICY zeal_chat_participant_read ON public."ConversationParticipant";
REVOKE SELECT ("conversationId", "userId", "lastReadAt")
  ON public."ConversationParticipant" FROM authenticated;
DROP FUNCTION public.chat_read_history(uuid, timestamptz, integer);
DROP FUNCTION public.chat_read_inbox(uuid);
DROP FUNCTION public.user_is_in_conversation(uuid);
NOTIFY pgrst, 'reload schema';
COMMIT;
