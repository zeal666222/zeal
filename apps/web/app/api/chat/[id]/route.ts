import { NextResponse } from "next/server";
import {createServerClientFromCookies} from "@zeal/database/server";
import {getUserId} from "@/lib/auth";
import {withErrorHandler, AppError, ErrorCode} from "@/lib/errors";
import {isAiConversationId} from "@/lib/chat/conversation-id";
import {resolveWorkerAuth} from "@/lib/auth/access-token";
import { fetchChatWorker } from "@/lib/chat/worker";
import { humanChatMaintenanceResponse } from "@/lib/chat/maintenance";

import { isChatRoomUuid, type ChatInboxRoom } from "@/lib/chat/read-rpc";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(
  async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
    const userId = await getUserId();
    if (!userId) throw new AppError("Unauthorized", 401, ErrorCode.AUTH_UNAUTHORIZED);
    const { id } = await params;

    const supabase = await createServerClientFromCookies();

    if (!isChatRoomUuid(id)) {
      throw new AppError("Conversation not found", 404, ErrorCode.NOT_FOUND);
    }

    const { data, error } = await supabase.rpc("chat_read_inbox", { p_conversation_id: id });
    if (error || !Array.isArray(data)) {
      throw new AppError("Failed to load conversation", 500, ErrorCode.INTERNAL_SERVER);
    }
    const room = (data as ChatInboxRoom[]).find((row) => row.id === id.toLowerCase());
    if (!room) throw new AppError("Conversation not found", 404, ErrorCode.NOT_FOUND);

    const partnerId = room.partners[0]?.userId;
    let otherUser = null;
    if (partnerId) {
      const { data: u } = await supabase
        .from("User")
        .select("id, name, username, avatar, role")
        .eq("id", partnerId)
        .maybeSingle();
      otherUser = u;
    }

    const { id: roomId, metadata, lastMessageAt, lastMessageText, isGroup, title, createdAt, updatedAt } = room;
    const aiConsultantId = metadata?.aiConsultantId;
    const conversation = {
      id: roomId, lastMessageAt, lastMessageText, isGroup, createdAt, updatedAt, title,
      metadata: typeof aiConsultantId === "string" && aiConsultantId ? { aiConsultantId } : null,
    };
    return NextResponse.json({ conversation, otherUser });
  },
);

export const DELETE = withErrorHandler(
  async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
    const userId = await getUserId();
    if (!userId) throw new AppError("Unauthorized", 401, ErrorCode.AUTH_UNAUTHORIZED);
    const { id } = await params;

    // AI conversations live on the Cloudflare worker
    if (isAiConversationId(id)) {
      const auth = await resolveWorkerAuth();
      if (!auth.accessToken) {
        throw new AppError("Worker auth failed", 503, ErrorCode.AI_SERVICE_UNAVAILABLE);
      }

      const workerRes = await fetchChatWorker(`/api/conversations/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${auth.accessToken}` },
      });

      if (!workerRes.ok) {
        const text = await workerRes.text().catch(() => "");
        throw new AppError(
          text || `Worker returned ${workerRes.status}`,
          workerRes.status,
          ErrorCode.INTERNAL_SERVER,
        );
      }

      return NextResponse.json({ success: true });
    }

    // Human conversations live on Supabase
    const supabase = await createServerClientFromCookies();

    // Verify the user is a participant
    const { data: participant } = await supabase
      .from("ConversationParticipant")
      .select("conversationId")
      .eq("conversationId", id)
      .eq("userId", userId)
      .maybeSingle();

    if (!participant) {
      throw new AppError("Conversation not found", 404, ErrorCode.NOT_FOUND);
    }

    const maintenance = humanChatMaintenanceResponse();
    if (maintenance) {
      // UUIDs can also name older AI rooms. Classify by stored metadata,
      // using only the existing schema after the participant check.
      const { data: room } = await supabase.from("Conversation").select("metadata").eq("id", id).maybeSingle();
      if (!room?.metadata?.aiConsultantId && room?.metadata?.type !== "ai") return maintenance;
    }

    // Delete messages
    await supabase.from("Message").delete().eq("conversationId", id);

    // Delete participants
    await supabase.from("ConversationParticipant").delete().eq("conversationId", id);

    // Delete the conversation
    await supabase.from("Conversation").delete().eq("id", id);

    return NextResponse.json({ success: true });
  },
);

export const PATCH = withErrorHandler(
  async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
    const userId = await getUserId();
    if (!userId) throw new AppError("Unauthorized", 401, ErrorCode.AUTH_UNAUTHORIZED);
    const { id } = await params;

    let body: { title?: unknown; isPinned?: unknown; isArchived?: unknown };
    try {
      body = await req.json();
    } catch {
      throw new AppError("Invalid JSON", 400, ErrorCode.VALIDATION_INPUT);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new AppError("Invalid payload", 400, ErrorCode.VALIDATION_INPUT);
    }

    if (!isAiConversationId(id)) {
      if (!isChatRoomUuid(id) || typeof body.isArchived !== "boolean"
        || body.title !== undefined || body.isPinned !== undefined) {
        throw new AppError("Invalid expert conversation archive request", 400, ErrorCode.VALIDATION_INPUT);
      }
      const supabase = await createServerClientFromCookies();
      const access = await supabase.rpc("human_chat_room_access", { p_room: id });
      if (access.error) throw new AppError("Could not verify conversation", 503, ErrorCode.INTERNAL_SERVER);
      if (access.data !== true) throw new AppError("Conversation not found", 404, ErrorCode.NOT_FOUND);

      const archive = supabase.from("ConversationArchive");
      const { error } = body.isArchived
        ? await archive.upsert({ conversationId: id, userId }, { ignoreDuplicates: true, onConflict: "userId,conversationId" })
        : await archive.delete().eq("conversationId", id).eq("userId", userId);
      if (error) throw new AppError("Could not update archive", 503, ErrorCode.INTERNAL_SERVER);
      return NextResponse.json({ success: true }, { headers: { "Cache-Control": "private, no-store" } });
    }

    const patch: { title?: string; isPinned?: boolean; isArchived?: boolean } = {};
    if (typeof body.title === "string") {
      const trimmed = body.title.trim();
      if (!trimmed || trimmed.length > 120) {
        throw new AppError("Title must be 1–120 characters", 422, ErrorCode.VALIDATION_INPUT);
      }
      patch.title = trimmed;
    }
    if (typeof body.isPinned === "boolean") patch.isPinned = body.isPinned;
    if (typeof body.isArchived === "boolean") patch.isArchived = body.isArchived;

    const auth = await resolveWorkerAuth();
    if (!auth.accessToken) {
      throw new AppError("Worker auth failed", 503, ErrorCode.AI_SERVICE_UNAVAILABLE);
    }

    const workerRes = await fetchChatWorker(`/api/conversations/${id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(patch),
    });

    if (!workerRes.ok) {
      const text = await workerRes.text().catch(() => "");
      throw new AppError(text || `Worker returned ${workerRes.status}`, workerRes.status, ErrorCode.INTERNAL_SERVER);
    }

    const data = await workerRes.json().catch(() => ({ success: true }));
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  },
);
