import { createServerClientFromCookies, createAdminClient } from "@zeal/database/server";
import { redirect, notFound } from "next/navigation";
import { ChatInterface } from "@/components/session/ChatInterface";
import { resolveWorkerAuth } from "@/lib/auth/access-token";
import { getConversation, isAiConversationId, WorkerError } from "@/lib/chat/worker";
import { HumanChatMaintenance } from "@/components/chat/HumanChatMaintenance";
import { isHumanChatMaintenanceEnabled } from "@/lib/chat/maintenance";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function ChatRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: conversationId } = await params;

  // ─── AI rooms: the worker owns membership, consultant and transcript ──────
  // Zero Supabase reads — the participant table can't describe an `ai-` room
  // and the consultant join compares a uuid to a TEXT slug.
  if (isAiConversationId(conversationId)) {
    const auth = await resolveWorkerAuth();
    if (!auth.userId || !auth.accessToken) {
      redirect(`/login?redirectedFrom=/chat/${conversationId}`);
    }
    let room;
    try {
      room = await getConversation(auth.accessToken, conversationId);
    } catch (err) {
      if (err instanceof WorkerError && err.status === 404) notFound();
      throw err;
    }
    let consultant = room.consultant;
    if (!consultant && room.consultantId) {
      const admin = createAdminClient();
      const { data: supConsultant } = await admin
        .from("AIConsultant")
        .select("id, name, avatar, category, perMinuteRate, isPaid")
        .eq("id", room.consultantId)
        .maybeSingle();
      if (supConsultant) {
        consultant = {
          id: supConsultant.id,
          name: supConsultant.name,
          avatar: supConsultant.avatar ?? null,
          category: supConsultant.category,
          rate: Number(supConsultant.perMinuteRate ?? 0),
          isPaid: Boolean(supConsultant.isPaid),
        };
      }
    }
    return (
      <ChatInterface
        key={conversationId}
        conversationId={conversationId}
        currentUserId={auth.userId}
        partnerId={consultant?.id ?? room.consultantId ?? ""}
        partnerName={consultant?.name ?? "AI Consultant"}
        consultantCategory={consultant?.category}
        partnerAvatar={consultant?.avatar ?? null}
        isAI
        privateKundali={room.privateKundali}
        sharedProfile={room.sharedProfile}
        profileSyncEnabled={room.profileSyncEnabled}
        rate={consultant?.isPaid ? consultant.rate : 0}
      />
    );
  }

  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?redirectedFrom=/chat/${conversationId}`);

  const admin = createAdminClient();

  const { data: participant } = await admin
    .from("ConversationParticipant")
    .select("conversationId")
    .eq("conversationId", conversationId)
    .eq("userId", user.id)
    .maybeSingle();
  if (!participant) notFound();

  const { data: convRow } = await admin
    .from("Conversation")
    .select("id, metadata")
    .eq("id", conversationId)
    .maybeSingle();

  const metadata = (convRow as { metadata?: Record<string, unknown> } | null)?.metadata ?? {};
  const aiConsultantId = typeof metadata.aiConsultantId === "string" ? metadata.aiConsultantId : null;
  if (!aiConsultantId && metadata.type !== "ai" && isHumanChatMaintenanceEnabled()) return <HumanChatMaintenance />;

  let partnerId = "";
  let partnerName = "Chat";
  let partnerAvatar: string | null = null;
  let partnerIsOnline: boolean | null = null;
  let isAI = false;
  let rate = 0;
  let sessionId: string | null = null;
  let activeSessionRate: number | undefined;

  if (aiConsultantId) {
    const { data: legacySession } = await admin.from("CallSession").select("id")
      .eq("conversationId", conversationId).eq("userId", user.id).in("status", ["CONNECTED", "ACTIVE"])
      .order("startTime", { ascending: false }).limit(1).maybeSingle();
    sessionId = legacySession?.id ?? null;
    const { data: aiRow } = await admin
      .from("AIConsultant")
      .select("id, name, username, avatar, isPaid, perMinuteRate")
      .eq("id", aiConsultantId)
      .maybeSingle();
    if (aiRow) {
      const a = aiRow as { id: string; name: string; username: string | null; avatar: string | null; isPaid: boolean | null; perMinuteRate: number | null };
      partnerId = a.id;
      partnerName = a.name;
      partnerAvatar = a.avatar;
      isAI = true;
      rate = a.isPaid ? Number(a.perMinuteRate ?? 0) : 0;
    }
  } else {
    const { data: paidSession } = await admin.rpc("human_chat_paid_current", { p_room: conversationId, p_actor: user.id });
    if (paidSession?.sessionId) {
      sessionId = paidSession.sessionId;
      activeSessionRate = Number(paidSession.rate);
    }
    const { data: others } = await admin
      .from("ConversationParticipant")
      .select("userId")
      .eq("conversationId", conversationId)
      .neq("userId", user.id)
      .limit(1);
    const partnerUserId = (others as { userId: string }[] | null)?.[0]?.userId;

    if (partnerUserId) {
      const { data: uRow } = await admin
        .from("User")
          .select("id, name, full_name, username, avatar, avatar_url, role, is_online")
        .eq("id", partnerUserId)
        .maybeSingle();
      const u = uRow as {
        id: string;
        name: string | null;
        full_name: string | null;
        username: string | null;
        avatar: string | null;
        avatar_url: string | null;
        role: string;
          is_online: boolean | null;
      } | null;

      if (u) {
        partnerId = u.id;
        partnerName = u.name ?? u.full_name ?? u.username ?? "Zeal Member";
        partnerAvatar = u.avatar ?? u.avatar_url;
        partnerIsOnline = u.is_online;

        const { data: cRow } = await admin
          .from("Consultant")
          .select("chatRate, perMinuteRate")
          .eq("userId", u.id)
          .maybeSingle();
        const c = cRow as { chatRate: number | null; perMinuteRate: number | null } | null;
        rate = Number(c?.chatRate ?? c?.perMinuteRate ?? 0);
      }
    }
  }

  return (
    <ChatInterface
      key={isAI ? undefined : conversationId}
      conversationId={conversationId}
      currentUserId={user.id}
      partnerId={partnerId}
      partnerName={partnerName}
      partnerAvatar={partnerAvatar}
      partnerIsOnline={partnerIsOnline}
      isAI={isAI}
      rate={rate}
      activeSessionId={sessionId}
      activeSessionRate={activeSessionRate}
    />
  );
}
