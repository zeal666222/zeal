BEGIN;

CREATE TABLE public."ConversationArchive" (
  "conversationId" uuid NOT NULL,
  "userId" uuid NOT NULL DEFAULT auth.uid(),
  PRIMARY KEY ("userId", "conversationId"),
  FOREIGN KEY ("conversationId", "userId")
    REFERENCES public."ConversationParticipant" ("conversationId", "userId") ON DELETE CASCADE
);

ALTER TABLE public."ConversationArchive" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."ConversationArchive" FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public."ConversationArchive" TO authenticated;

CREATE POLICY archive_read ON public."ConversationArchive" FOR SELECT TO authenticated
  USING ("userId" = (SELECT auth.uid()));
CREATE POLICY archive_insert ON public."ConversationArchive" FOR INSERT TO authenticated
  WITH CHECK ("userId" = (SELECT auth.uid()) AND public.human_chat_room_access("conversationId"));
CREATE POLICY archive_delete ON public."ConversationArchive" FOR DELETE TO authenticated
  USING ("userId" = (SELECT auth.uid()));

NOTIFY pgrst, 'reload schema';
COMMIT;
