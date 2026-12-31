import { isLegacyProfileReply, ownerProfileMessage, PROFILE_REPLY } from "./kundali/profile-reply";
import { isPrivateChartReply } from "./kundali/private-interpretation";
import { chartConsentWithdrawnNotice } from "./kundali/turn-intent";
import { calendarDate } from "./domain/result";
import { isSavedProfileReply, canUsePrivateChart, privateKundaliEnabled, privateToolkitEnabled, resolveIntakePlace, roomChartConsent, roomChartConsentState, sharedAstrologyProfile } from "./kundali/private-intake";
import { buildPrivateKundali } from "./kundali/private-chart";
import { hasDualTraditionChart } from "./kundali/chart-tradition";
import type { Env } from "./env";
import { validateJWT, extractBearer, authSnapshot, mintRoomTicket } from "./auth";
import { loadPersona } from "./persona-loader";
import { tryAcquire, release, stats as gateStats } from "./chat-concurrency";
import { handleAIChat } from "./ai-chat-handler";
import { ChatTurnConflict, claimChatTurn, CLIENT_TURN_ID, releaseChatTurn, replayChatTurn, type ChatTurn } from "./chat-turn";
import { snapshot as snapshotAiMetrics } from "./ai-metrics";
import { approvedChatProviders, callAI } from "./ai-engine";
import { uploadToR2, deleteFromR2, listR2 } from "./storage";
import { ChatGate } from "./chat-gate";
import { ChatRoom } from "./chat-room";
import {
  getOrCreateConversation,
  isAiConversationId,
  listConversations,
  loadConversation,
  readMessages,
  requireParticipant,
  isoOf,
} from "./conversation-store";
import { chartProvenanceOf, describeProfile, profileRevision, readProfileRevision, readSeekerProfile, saveSeekerProfile, type SeekerPatch } from "./seeker-profile";
import { afterProfileWrite, loadCanonicalProfile, retryPendingProfiles } from "./profile-sync";
import { ensureChart } from "./kundali/service";
import { needsPlaceRepair, resolveProfileTimezone, resolveSavedPlace } from "./kundali/profile-timezone";

export { ChatGate, ChatRoom };
import { resourceScopeAllows, scopedConfig } from "./resource-scope";

export default {
  scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    // Isolated configs never run background sync against external services.
    if (scopedConfig(env)) return;
    ctx.waitUntil(retryPendingProfiles(env));
  },
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (!(await resourceScopeAllows(env, url))) {
      return new Response(JSON.stringify({ error: "Isolated configuration refused: loopback host and isolated database required" }),
        { status: 503, headers: { "Content-Type": "application/json" } });
    }
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, GET, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    };

    if (req.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    // Health check — includes D1 + R2 connectivity
    if (url.pathname === "/api/health" && req.method === "GET") {
      return handleHealth(req, env, corsHeaders);
    }

    // Consultant diagnostic — verifies PersonaEngine loads for every consultant
    if (url.pathname === "/api/consultants/diagnostic" && req.method === "GET") {
      return handleConsultantsDiagnostic(env, corsHeaders);
    }

    // Provider chain probe (requires service-role key header, gated)
    if (url.pathname === "/api/providers/probe" && req.method === "POST") {
      return handleProvidersProbe(req, env, corsHeaders);
    }

    // File upload → R2
    if (url.pathname === "/api/upload" && req.method === "POST") {
      return handleUpload(req, env, corsHeaders);
    }

    // List user uploads
    if (url.pathname === "/api/uploads" && req.method === "GET") {
      return handleListUploads(req, env, corsHeaders);
    }

    // Delete upload
    const deleteMatch = url.pathname.match(/^\/api\/uploads\/(.+)$/);
    if (deleteMatch && req.method === "DELETE") {
      return handleDeleteUpload(req, env, decodeURIComponent(deleteMatch[1]), corsHeaders);
    }

    // AI Chat SSE endpoint
    const chatMatch = url.pathname.match(/^\/api\/chat\/ai\/([a-z0-9-]+)$/);
    if (chatMatch && req.method === "POST") {
      return handleChatRequest(req, env, ctx, chatMatch[1], corsHeaders);
    }

    // ── Personal Instructions (Phase 4B: user-scoped, separate from memories) ──
    if (url.pathname === "/api/personal-instructions/settings" && req.method === "PATCH") {
      const userId = await requireUserId(req, env);
      if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      let body: { enabled?: unknown } = {};
      try { body = await req.json(); } catch {
        return Response.json({ error: "Invalid JSON" }, { status: 400, headers: corsHeaders });
      }
      if (typeof body.enabled !== "boolean") {
        return Response.json({ error: "enabled must be a boolean" }, { status: 422, headers: corsHeaders });
      }
      const { setPersonalInstructionsEnabled } = await import("./personal-instructions");
      const settings = await setPersonalInstructionsEnabled(env, userId, body.enabled);
      return Response.json(settings, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
    }
    if (url.pathname === "/api/personal-instructions" && req.method === "GET") {
      const userId = await requireUserId(req, env);
      if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      const { getPersonalInstructions } = await import("./personal-instructions");
      const instructions = await getPersonalInstructions(env, userId);
      return Response.json({ instructions }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
    }
    if (url.pathname === "/api/personal-instructions" && req.method === "PUT") {
      const userId = await requireUserId(req, env);
      if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      let body: Record<string, unknown> = {};
      try { body = await req.json(); } catch {
        return Response.json({ error: "Invalid JSON" }, { status: 400, headers: corsHeaders });
      }
      const { upsertPersonalInstructions } = await import("./personal-instructions");
      const instructions = await upsertPersonalInstructions(env, userId, body);
      return Response.json({ instructions }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
    }

    // ── Saved Memories (Phase 4A: user-scoped, separate from consultant memory) ──
    if (url.pathname === "/api/memories/settings" && req.method === "PATCH") {
      const userId = await requireUserId(req, env);
      if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      let body: { enabled?: unknown } = {};
      try { body = await req.json(); } catch {
        return Response.json({ error: "Invalid JSON" }, { status: 400, headers: corsHeaders });
      }
      if (typeof body.enabled !== "boolean") {
        return Response.json({ error: "enabled must be a boolean" }, { status: 422, headers: corsHeaders });
      }
      const { setMemorySettings } = await import("./saved-memories");
      const settings = await setMemorySettings(env, userId, body.enabled);
      return Response.json(settings, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
    }
    if (url.pathname === "/api/memories" && req.method === "GET") {
      const userId = await requireUserId(req, env);
      if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      const { listSavedMemories, getMemorySettings } = await import("./saved-memories");
      const [memories, settings] = await Promise.all([
        listSavedMemories(env, userId),
        getMemorySettings(env, userId),
      ]);
      return Response.json({ memories, enabled: settings.enabled }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
    }
    if (url.pathname === "/api/memories" && req.method === "POST") {
      const userId = await requireUserId(req, env);
      if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      let body: { content?: unknown } = {};
      try { body = await req.json(); } catch {
        return Response.json({ error: "Invalid JSON" }, { status: 400, headers: corsHeaders });
      }
      if (typeof body.content !== "string") {
        return Response.json({ error: "content is required" }, { status: 422, headers: corsHeaders });
      }
      const { createSavedMemory } = await import("./saved-memories");
      const result = await createSavedMemory(env, userId, body.content);
      if (!result.ok) {
        const status = result.code === "duplicate" ? 409 : 422;
        return Response.json({ error: result.code }, { status, headers: corsHeaders });
      }
      return Response.json({ memory: result.memory }, { status: 201, headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
    }
    const memoryMatch = url.pathname.match(/^\/api\/memories\/([A-Za-z0-9_-]+)$/);
    if (memoryMatch && req.method === "PATCH") {
      const userId = await requireUserId(req, env);
      if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      let body: { content?: unknown } = {};
      try { body = await req.json(); } catch {
        return Response.json({ error: "Invalid JSON" }, { status: 400, headers: corsHeaders });
      }
      if (typeof body.content !== "string") {
        return Response.json({ error: "content is required" }, { status: 422, headers: corsHeaders });
      }
      const { updateSavedMemory } = await import("./saved-memories");
      const result = await updateSavedMemory(env, userId, memoryMatch[1], body.content);
      if (!result.ok) {
        return Response.json({ error: result.code }, { status: result.code === "not_found" ? 404 : 422, headers: corsHeaders });
      }
      return Response.json({ success: true }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
    }
    if (memoryMatch && req.method === "DELETE") {
      const userId = await requireUserId(req, env);
      if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      const { deleteSavedMemory } = await import("./saved-memories");
      const deleted = await deleteSavedMemory(env, userId, memoryMatch[1]);
      if (!deleted) return Response.json({ error: "not_found" }, { status: 404, headers: corsHeaders });
      return Response.json({ success: true }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
    }

    // ── Conversations (D1 owns AI rooms end to end) ──
    if (url.pathname === "/api/conversations" && req.method === "POST") {
      return handleCreateConversation(req, env, corsHeaders);
    }
    if (url.pathname === "/api/conversations" && req.method === "GET") {
      return handleListConversations(req, env, corsHeaders);
    }

    // ── Seeker birth profile (the intake form's answers) ──
    if (url.pathname === "/api/profile/birth" && (req.method === "GET" || req.method === "PUT")) {
      return handleBirthProfile(req, env, ctx, corsHeaders);
    }

    if (url.pathname === "/api/conversations/search" && req.method === "GET") {
      const userId = await requireUserId(req, env);
      if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      const q = (url.searchParams.get("q") ?? "").trim();
      const archived = url.searchParams.get("archived") === "1" || url.searchParams.get("archived") === "true";
      const limit = Number(url.searchParams.get("limit") ?? 20);
      const offset = Number(url.searchParams.get("offset") ?? 0);
      const { searchConversations } = await import("./conversation-store");
      const results = await searchConversations(env, userId, {
        q,
        archived,
        limit: Number.isFinite(limit) ? limit : 20,
        offset: Number.isFinite(offset) ? offset : 0,
      });
      return Response.json({ conversations: results }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
    }

    const messageRestoreMatch = url.pathname.match(/^\/api\/conversations\/([A-Za-z0-9_-]+)\/messages\/([A-Za-z0-9_-]+)\/restore$/);
    if (messageRestoreMatch && req.method === "POST") {
      const conversationId = messageRestoreMatch[1];
      const messageId = messageRestoreMatch[2];
      if (!isAiConversationId(conversationId)) {
        return Response.json({ error: "Not an AI conversation" }, { status: 404, headers: corsHeaders });
      }
      const userId = await requireUserId(req, env);
      if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      let windowMs = 30_000;
      try {
        const text = await req.text();
        if (text.trim()) {
          const body = JSON.parse(text) as { reason?: unknown };
          if (body.reason === "regeneration") windowMs = Infinity;
        }
      } catch {
        // Non-fatal: keep default 30s undo window.
      }
      const { restoreConversationMessage } = await import("./conversation-store");
      const res = await restoreConversationMessage(env, conversationId, messageId, userId, windowMs);
      if (!res.found) return Response.json({ error: "Conversation not found" }, { status: 404, headers: corsHeaders });
      if (res.expired) return Response.json({ error: "Undo window expired", expired: true }, { status: 410, headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
      return Response.json({ success: true, restored: res.restored }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
    }

    const messageDeleteMatch = url.pathname.match(/^\/api\/conversations\/([A-Za-z0-9_-]+)\/messages\/([A-Za-z0-9_-]+)$/);
    if (messageDeleteMatch && req.method === "PATCH") {
      const conversationId = messageDeleteMatch[1];
      const messageId = messageDeleteMatch[2];
      if (!isAiConversationId(conversationId)) {
        return Response.json({ error: "Not an AI conversation" }, { status: 404, headers: corsHeaders });
      }
      const userId = await requireUserId(req, env);
      if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      let body: { content?: unknown } = {};
      try { body = await req.json(); } catch {
        return Response.json({ error: "Invalid JSON" }, { status: 400, headers: corsHeaders });
      }
      if (typeof body.content !== "string" || !body.content.trim() || body.content.trim().length > 8000) {
        return Response.json({ error: "Content must be 1–8000 characters" }, { status: 422, headers: corsHeaders });
      }
      const { editConversationMessage } = await import("./conversation-store");
      const res = await editConversationMessage(env, conversationId, messageId, userId, body.content);
      if (!res.found) return Response.json({ error: "Conversation not found" }, { status: 404, headers: corsHeaders });
      if (!res.updated) return Response.json({ error: "Message not found or cannot be edited" }, { status: 404, headers: corsHeaders });
      return Response.json({ success: true, updated: true }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
    }
    if (messageDeleteMatch && req.method === "DELETE") {
      const conversationId = messageDeleteMatch[1];
      const messageId = messageDeleteMatch[2];
      if (!isAiConversationId(conversationId)) {
        return Response.json({ error: "Not an AI conversation" }, { status: 404, headers: corsHeaders });
      }
      const userId = await requireUserId(req, env);
      if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      const { deleteConversationMessage } = await import("./conversation-store");
      const res = await deleteConversationMessage(env, conversationId, messageId, userId);
      if (!res.found) return Response.json({ error: "Conversation not found" }, { status: 404, headers: corsHeaders });
      return Response.json({ success: true, deleted: res.deleted }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
    }

    const messagesClearMatch = url.pathname.match(/^\/api\/conversations\/([A-Za-z0-9_-]+)\/messages$/);
    if (messagesClearMatch && req.method === "DELETE") {
      const conversationId = messagesClearMatch[1];
      if (!isAiConversationId(conversationId)) {
        return Response.json({ error: "Not an AI conversation" }, { status: 404, headers: corsHeaders });
      }
      const userId = await requireUserId(req, env);
      if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
      const { clearConversationMessages } = await import("./conversation-store");
      const res = await clearConversationMessages(env, conversationId, userId);
      if (!res.found) return Response.json({ error: "Conversation not found" }, { status: 404, headers: corsHeaders });
      return Response.json({ success: true, clearedCount: res.clearedCount }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
    }

    const conversationMatch = url.pathname.match(/^\/api\/conversations\/([A-Za-z0-9_-]+)(\/[a-z-]+)?$/);
    if (conversationMatch) {
      const conversationId = conversationMatch[1];
      const sub = conversationMatch[2];
      if (!isAiConversationId(conversationId)) {
        return Response.json({ error: "Not an AI conversation" }, { status: 404, headers: corsHeaders });
      }
      if (!sub && req.method === "GET") {
        return handleGetConversation(req, env, conversationId, corsHeaders);
      }
      if (!sub && req.method === "DELETE") {
        return handleDeleteConversation(req, env, conversationId, corsHeaders);
      }
      if (sub === "/summary" && req.method === "GET") {
        const userId = await requireUserId(req, env);
        if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
        const { getConversationSummary } = await import("./conversation-summaries");
        const summary = await getConversationSummary(env, conversationId, userId);
        return Response.json({ summary }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
      }
      if (sub === "/summary" && req.method === "POST") {
        const userId = await requireUserId(req, env);
        if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
        const { generateConversationSummary } = await import("./conversation-summaries");
        const result = await generateConversationSummary(env, conversationId, userId);
        if (!result.ok) {
          return Response.json(
            { error: result.code },
            { status: result.code === "not_found" ? 404 : 422, headers: corsHeaders },
          );
        }
        return Response.json({ summary: result.summary }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
      }
      if (sub === "/attachments" && req.method === "GET") {
        const userId = await requireUserId(req, env);
        if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
        const { listAttachments } = await import("./attachments");
        const result = await listAttachments(env, conversationId, userId);
        if (!result.ok) {
          return Response.json({ error: result.error }, { status: result.status, headers: corsHeaders });
        }
        return Response.json(
          { attachments: result.attachments },
          { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } },
        );
      }
      if (sub === "/attachments" && req.method === "POST") {
        const userId = await requireUserId(req, env);
        if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
        let form: FormData;
        try {
          form = await req.formData();
        } catch {
          return Response.json({ error: "Expected multipart/form-data" }, { status: 400, headers: corsHeaders });
        }
        const file = form.get("file") as File | string | null;
        if (!file || typeof file === "string") {
          return Response.json({ error: "Missing file field" }, { status: 400, headers: corsHeaders });
        }
        const body = await file.arrayBuffer();
        const { createAttachment } = await import("./attachments");
        const result = await createAttachment(env, {
          conversationId,
          userId,
          filename: file.name,
          mimeType: file.type,
          body,
        });
        if (!result.ok) {
          return Response.json({ error: result.error }, { status: result.status, headers: corsHeaders });
        }
        return Response.json(
          { attachment: result.attachment },
          { status: 201, headers: { ...corsHeaders, "Cache-Control": "private, no-store" } },
        );
      }
      const attachmentMatch = sub.match(/^\/attachments\/([^/]+)$/);
      if (attachmentMatch && req.method === "GET") {
        const userId = await requireUserId(req, env);
        if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
        const attachmentId = decodeURIComponent(attachmentMatch[1]!);
        const { getAttachmentForUser } = await import("./attachments");
        const record = await getAttachmentForUser(env, attachmentId, userId);
        if (!record || record.conversation_id !== conversationId) {
          return Response.json({ error: "Attachment not found" }, { status: 404, headers: corsHeaders });
        }
        const obj = await env.BUCKET.get(record.storage_key);
        if (!obj) {
          return Response.json({ error: "File not found in storage" }, { status: 404, headers: corsHeaders });
        }
        return new Response(obj.body, {
          headers: {
            ...corsHeaders,
            "Content-Type": record.mime_type,
            "Content-Disposition": `attachment; filename="${record.original_filename.replace(/"/g, "_")}"`,
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
      if (attachmentMatch && req.method === "DELETE") {
        const userId = await requireUserId(req, env);
        if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
        const attachmentId = decodeURIComponent(attachmentMatch[1]!);
        const { getAttachmentForUser, deleteAttachment } = await import("./attachments");
        const record = await getAttachmentForUser(env, attachmentId, userId);
        if (!record || record.conversation_id !== conversationId) {
          return Response.json({ error: "Attachment not found" }, { status: 404, headers: corsHeaders });
        }
        const result = await deleteAttachment(env, attachmentId, userId);
        if (!result.ok) {
          return Response.json({ error: result.error }, { status: result.status, headers: corsHeaders });
        }
        return Response.json({ ok: true }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
      }
      if (!sub && req.method === "PATCH") {
        const userId = await requireUserId(req, env);
        if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
        let body: { title?: unknown; isPinned?: unknown; isArchived?: unknown } = {};
        try { body = await req.json(); } catch {
          return Response.json({ error: "Invalid JSON" }, { status: 400, headers: corsHeaders });
        }
        const patch: { title?: string; isPinned?: boolean; isArchived?: boolean } = {};
        if (typeof body.title === "string") {
          const trimmed = body.title.trim();
          if (!trimmed || trimmed.length > 120) {
            return Response.json({ error: "Title must be 1–120 characters" }, { status: 422, headers: corsHeaders });
          }
          patch.title = trimmed;
        }
        if (typeof body.isPinned === "boolean") patch.isPinned = body.isPinned;
        if (typeof body.isArchived === "boolean") patch.isArchived = body.isArchived;
        const { updateConversationMeta } = await import("./conversation-store");
        const res = await updateConversationMeta(env, conversationId, userId, patch);
        if (!res.found) return Response.json({ error: "Conversation not found" }, { status: 404, headers: corsHeaders });
        return Response.json({ success: true, updated: res.updated }, { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
      }
      // The room's chart consent for the seeker's own client (BUG-001), whatever the chart feature flags: the panel and
      // the older in-browser chart both show a chart only when this says the room is not refused. Only the decision
      // and its version are returned. `verified: false` (the room could not be read) means: show no private chart.
      if (sub === "/chart-consent" && req.method === "GET") {
        const userId = await requireUserId(req, env);
        if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
        if (!(await requireParticipant(env, conversationId, userId))) {
          return Response.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders });
        }
        const consent = await roomChartConsentState(env, conversationId, userId);
        return Response.json({ refused: consent.refused, verified: consent.saved, ...(consent.saved ? { version: consent.version } : {}) },
          { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
      }
      if (sub === "/kundali" && (req.method === "GET" || req.method === "PUT")) {
        const userId = await requireUserId(req, env);
        if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
        if (!(await requireParticipant(env, conversationId, userId))) {
          return Response.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders });
        }
        const room = await loadConversation(env, conversationId);
        const consultantId = room?.ai_consultant_id;
        if (!consultantId || room?.user_id !== userId) {
          return Response.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders });
        }
        const persona = env.AI_CHAT_SHARED_PROFILE === "v1" ? await loadPersona(env, consultantId) : null;
        if (!privateKundaliEnabled(env, consultantId) && !sharedAstrologyProfile(env, persona?.category)) {
          return Response.json({ error: "Private Kundali unavailable" }, { status: 404, headers: corsHeaders });
        }
        if (req.method === "PUT") return handleBirthProfile(req, env, ctx, corsHeaders, userId);
        try {
          // A room whose seeker refused consent (BUG-001) shows no chart and never reads the saved profile's values.
          // Only the revision counter is read (the panel needs it to replace an older snapshot).
          const refusedPanel = async (consentVersion: number) => Response.json({ chart: null,
            revision: await readProfileRevision(env, userId), consentRefused: true,
            ...(consentVersion >= 0 ? { consentVersion } : {}) },
          { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
          const consent = await roomChartConsentState(env, conversationId, userId);
          if (consent.refused) return refusedPanel(consent.version);
          let profile = await loadCanonicalProfile(env, userId, (job) => ctx.waitUntil(job));
          // Opening the panel before a sharing choice must not advance the profile revision.
          if (needsPlaceRepair(profile) && canUsePrivateChart(env, consultantId, persona?.category, profile)) {
            profile = await repairProfilePlace(env, profile, (job) => ctx.waitUntil(job));
          }
          // A dual-tradition room's panel shows one tradition at a time, calculated only when that view is opened.
          const dual = hasDualTraditionChart(consultantId) && privateToolkitEnabled(env);
          const tradition = dual && url.searchParams.get("tradition") === "vedic" ? "vedic" as const : dual ? "western" as const : undefined;
          for (let attempt = 0; attempt < 2; attempt++) {
            const revision = profileRevision(profile);
            const chart = canUsePrivateChart(env, consultantId, persona?.category, profile)
              ? await buildPrivateKundali(env, userId, profile, consultantId, undefined, [], tradition) : null;
            const current = await readSeekerProfile(env, userId);
            if (revision === profileRevision(current)) {
              // A withdrawal recorded while the chart was being calculated wins.
              const after = chart ? await roomChartConsentState(env, conversationId, userId) : consent;
              if (after.refused) return refusedPanel(after.version);
              // The consent version travels with a chart, so a client can tell a chart read before a change it has seen.
              return Response.json({ chart, revision, ...(chart ? { consentVersion: after.version } : {}),
                ...(dual ? { traditions: ["western", "vedic"], tradition } : {}) },
              { headers: { ...corsHeaders, "Cache-Control": "private, no-store" } });
            }
            profile = current;
          }
          return Response.json({ error: "Birth profile changed during calculation" }, { status: 409, headers: corsHeaders });
        } catch {
          return Response.json({ error: "Private Kundali unavailable" }, { status: 503, headers: corsHeaders });
        }
      }
      if (sub === "/messages" && req.method === "GET") {
        return handleGetMessages(req, env, conversationId, corsHeaders);
      }
      if (sub === "/ws-ticket" && req.method === "GET") {
        return handleWsTicket(req, env, conversationId, corsHeaders);
      }
      if (sub === "/ws") {
        // The socket lives on the Durable Object; hand the request straight to
        // it. The ticket in the query string is what authenticates the upgrade.
        return forwardToRoom(env, conversationId, req);
      }
    }

    return Response.json({ error: "Not found" }, { status: 404, headers: corsHeaders });
  },
};

async function requireUserId(req: Request, env: Env): Promise<string | null> {
  const token = extractBearer(req);
  if (!token) return null;
  const jwt = await validateJWT(env, token);
  return jwt?.sub ?? null;
}

async function handleChatRequest(
  req: Request,
  env: Env,
  ctx: ExecutionContext,
  consultantId: string,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  // 1. Auth — the token's `sub` is the only identity a turn can speak for.
  const requestStarted = performance.now();
  const userId = await requireUserId(req, env);
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
  }

  // 2. Parse body. Birth details are deliberately NOT accepted here: an
  //    `astro` object in the request used to be injected into the system
  //    prompt verbatim, which is how one seeker's chart reached another's.
  let body: { conversationId?: string; content?: string; opener?: boolean; turnId?: string; consentVersion?: unknown; attachmentIds?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400, headers: corsHeaders });
  }

  if (!body || typeof body !== "object" || (body.content !== undefined && typeof body.content !== "string")) {
    return Response.json({ error: "Invalid chat request" }, { status: 400, headers: corsHeaders });
  }
  const { content, opener, turnId, consentVersion } = body;
  if (turnId !== undefined && (typeof turnId !== "string" || !CLIENT_TURN_ID.test(turnId))) {
    return Response.json({ error: "Invalid turn ID" }, { status: 400, headers: corsHeaders });
  }
  // The room chart-consent version the client last saw (BUG-001): a grant from a client that had not seen a later
  // withdrawal is stale and is not applied.
  if (consentVersion !== undefined && !(Number.isSafeInteger(consentVersion) && (consentVersion as number) >= 0)) {
    return Response.json({ error: "Invalid consent version" }, { status: 400, headers: corsHeaders });
  }
  // A normal turn needs user content; an opener turn is generated proactively.
  if (opener !== true && !content?.trim()) {
    return Response.json({ error: "content required" }, { status: 400, headers: corsHeaders });
  }
  if (content && content.length > 4000) {
    return Response.json({ error: "Message too long (max 4000 chars)" }, { status: 400, headers: corsHeaders });
  }
  let attachmentIds: string[] | undefined;
  if (body.attachmentIds !== undefined) {
    if (!Array.isArray(body.attachmentIds)) {
      return Response.json({ error: "attachmentIds must be an array" }, { status: 400, headers: corsHeaders });
    }
    if (body.attachmentIds.length > 5) {
      return Response.json({ error: "Maximum 5 attachments per message" }, { status: 400, headers: corsHeaders });
    }
    const cleaned: string[] = [];
    for (const rawId of body.attachmentIds) {
      if (typeof rawId !== "string" || !rawId.trim() || rawId.length > 128) {
        return Response.json({ error: "Invalid attachmentId" }, { status: 400, headers: corsHeaders });
      }
      if (!cleaned.includes(rawId.trim())) cleaned.push(rawId.trim());
    }
    if (cleaned.length > 0) attachmentIds = cleaned;
  }

  // 3. Room: the caller's id if it is genuinely theirs, else this seeker's
  //    standing room with this consultant, created on first use.
  let conversationId = typeof body.conversationId === "string" ? body.conversationId : "";
  if (conversationId && !isAiConversationId(conversationId)) {
    return Response.json({ error: "Not an AI conversation" }, { status: 404, headers: corsHeaders });
  }
  if (conversationId && !(await requireParticipant(env, conversationId, userId))) {
    return Response.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders });
  }
  if (conversationId && (await loadConversation(env, conversationId))?.ai_consultant_id !== consultantId) {
    return Response.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders });
  }
  if (!conversationId) {
    conversationId = (await getOrCreateConversation(env, userId, consultantId)).conversationId;
  }

  // 4. Concurrency
  const acquire = await tryAcquire(env, userId);
  if (!acquire.allowed) {
    return Response.json({ error: acquire.error ?? "Too many concurrent chats" }, { status: 429, headers: corsHeaders });
  }
  const leaseId = acquire.leaseId;
  let streamOwnsLease = false;
  let turn: ChatTurn | undefined;
  const streamingResponse = (stream: ReadableStream<Uint8Array>) => new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
      "Connection": "keep-alive",
      ...(turnId ? { "X-Zeal-Turn-Idempotency": "1" } : {}),
      ...corsHeaders,
    },
  });

  const releaseLeases = async () => {
    await Promise.allSettled([
      ...(turn ? [releaseChatTurn(env, turn)] : []),
      ...(leaseId ? [release(env, leaseId)] : []),
    ]);
  };

  try {
    const persona = await loadPersona(env, consultantId);
    if (!persona) {
      return Response.json({ error: "Consultant not found" }, { status: 404, headers: corsHeaders });
    }

    // 6. Paid AI consultants are refused rather than billed. Money lives in
    //    Supabase's ledger and its billing RPC takes a Supabase conversation
    //    uuid; an AI room has no such row by design, so there is nothing safe
    //    to debit against. Refusing loudly beats charging the wrong thing —
    //    and every AI consultant is free today.
    if (persona.isPaid || persona.perMinuteRate > 0) {
      return Response.json(
        { error: "This AI consultant is paid and is not available on the free chat path yet." },
        { status: 409, headers: corsHeaders },
      );
    }

    if (turnId) {
      const claim = await claimChatTurn(env, conversationId, userId, turnId, opener === true);
      if (claim.status === "busy") {
        return Response.json({ error: "This message is still being processed.", code: "turn_in_progress" },
          { status: 409, headers: { ...corsHeaders, "Retry-After": "1" } });
      }
      if (claim.status === "conflict") throw new ChatTurnConflict();
      if (claim.status === "complete") {
        return streamingResponse(await replayChatTurn(env, userId, conversationId, claim.turn, claim.completion, opener === true));
      }
      turn = claim.turn;
    }

    // The saved profile is read inside the handler, after the room's chart consent is known (BUG-001): an astrologer
    // room whose seeker refused consent never reads it. Its values are added to the redaction list when it is read.
    const privateValues = [userId, conversationId];
    const { stream, finished } = await handleAIChat({
      env,
      conversationId,
      userId,
      content: content ?? "",
      attachmentIds,
      persona,
      callAI: (options) => callAI(env, options),
      privateValues,
      readProfile: () => readSeekerProfile(env, userId),
      repairChartProfile: (profile) => needsPlaceRepair(profile)
        && canUsePrivateChart(env, persona.id, persona.category, profile)
        ? repairProfilePlace(env, profile, (job) => ctx.waitUntil(job)) : Promise.resolve(profile),
      loadProfile: () => loadCanonicalProfile(env, userId, (job) => ctx.waitUntil(job)),
      waitUntil: (job) => ctx.waitUntil(job),
      opener: opener === true,
      turn,
      requestStarted,
      consentVersion: consentVersion as number | undefined,
    });
    ctx.waitUntil(finished.finally(releaseLeases));
    streamOwnsLease = true;

    return streamingResponse(stream);
  } catch (error) {
    if (error instanceof ChatTurnConflict) {
      return Response.json({ error: "Turn ID already used for another message.", code: "turn_conflict" }, { status: 409, headers: corsHeaders });
    }
    console.error("[chat-worker] Chat request failed");
    return Response.json(
      { error: "AI chat is momentarily unavailable — please try again." },
      { status: 500, headers: corsHeaders },
    );
  } finally {
    if (!streamOwnsLease) ctx.waitUntil(releaseLeases());
  }
}

// ─── Health (D1 + R2 + Supabase connectivity) ────────────────────────────────

let healthCache: { at: number; body: unknown; status: number } | null = null;
const HEALTH_TTL_MS = 5_000;

async function handleHealth(
  _req: Request,
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  if (healthCache && Date.now() - healthCache.at < HEALTH_TTL_MS) {
    return Response.json(healthCache.body, {
      status: healthCache.status,
      headers: { ...corsHeaders, "X-Health-Cache": "hit" },
    });
  }
  const checks: Record<string, string> = {};

  try {
    await env.DB.prepare("SELECT 1").first();
    checks.d1 = "ok";
  } catch (e) {
    checks.d1 = `fail: ${e instanceof Error ? e.message : "unknown"}`;
  }

  // The isolated live-test config deliberately declares no R2 bucket and no Supabase URL.
  const liveTest = env.ENVIRONMENT === "live-test" && scopedConfig(env);
  if (liveTest && !env.BUCKET) {
    checks.r2 = "not-configured (isolated live-test)";
  } else try {
    await env.BUCKET.list({ limit: 1 });
    checks.r2 = "ok";
  } catch (e) {
    checks.r2 = `fail: ${e instanceof Error ? e.message : "unknown"}`;
  }

  if (liveTest && !env.SUPABASE_SERVICE_ROLE_KEY) {
    checks.supabase = "not-configured (isolated live-test)";
  } else try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/`, {
      ...(env.AI_PROVIDER_MODE === "mock" ? { redirect: "manual" } : {}),
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      },
    });
    checks.supabase = res.ok ? "ok" : `fail: ${res.status}`;
  } catch (e) {
    checks.supabase = `fail: ${e instanceof Error ? e.message : "unknown"}`;
  }

  // AI chat reads, writes and streams entirely from D1/R2/Workers AI, so only
  // those decide `ok`. Supabase still gates paid-consultant billing and login,
  // but an outage there must not make the free AI chat look broken.
  const critical = liveTest && !env.BUCKET ? ["d1"] : ["d1", "r2"];
  // Live-test reaches Workers AI over REST (cloudflareAi) instead of the [ai] binding.
  const aiReady = Boolean(env.AI) || (liveTest && Boolean(env.CF_ACCOUNT_ID?.trim() && env.CF_AI_TOKEN?.trim()));
  const allOk = critical.every((k) => checks[k] === "ok")
    && (env.AI_PROVIDER_MODE === "mock" ? checks.supabase === "ok" : aiReady);
  const body = {
    status: allOk ? "ok" : "degraded",
    service: "zeal-chat",
    ts: new Date().toISOString(),
    checks,
    advisory: { supabase: checks.supabase },
    providers: {
      approved: approvedChatProviders(env),
      lastResort: "local-safe-response",
    },
    realtime: env.CHAT_ROOM ? "configured" : "missing-binding",
    auth: authSnapshot(),
    ai: snapshotAiMetrics(),
    gate: await gateStats(env),
  };
  const status = allOk ? 200 : 503;
  healthCache = { at: Date.now(), body, status };
  return Response.json(body, {
    status,
    headers: { ...corsHeaders, "X-Health-Cache": "miss" },
  });
}

// ─── Upload → R2 ─────────────────────────────────────────────────────────────

async function handleUpload(
  req: Request,
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const token = extractBearer(req);
  if (!token) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
  }
  const jwt = await validateJWT(env, token);
  if (!jwt?.sub) {
    return Response.json({ error: "Invalid token" }, { status: 401, headers: corsHeaders });
  }

  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType || contentType === "application/json") {
    return Response.json({ error: "Send file as binary body with correct Content-Type" }, { status: 400, headers: corsHeaders });
  }

  const prefix = new URL(req.url).searchParams.get("prefix") ?? "uploads";

  try {
    const body = await req.arrayBuffer();
    const result = await uploadToR2(env, body, contentType, jwt.sub, prefix);
    return Response.json(result, { headers: corsHeaders });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Upload failed";
    return Response.json({ error: msg }, { status: 400, headers: corsHeaders });
  }
}

// ─── List uploads ────────────────────────────────────────────────────────────

async function handleListUploads(
  req: Request,
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const token = extractBearer(req);
  if (!token) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
  }
  const jwt = await validateJWT(env, token);
  if (!jwt?.sub) {
    return Response.json({ error: "Invalid token" }, { status: 401, headers: corsHeaders });
  }

  const prefix = new URL(req.url).searchParams.get("prefix") ?? `uploads/`;
  const limit = parseInt(new URL(req.url).searchParams.get("limit") ?? "50", 10);

  const objects = await listR2(env, prefix, Math.min(limit, 200));
  return Response.json({ objects }, { headers: corsHeaders });
}

// ─── Delete upload ───────────────────────────────────────────────────────────

async function handleDeleteUpload(
  req: Request,
  env: Env,
  key: string,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const token = extractBearer(req);
  if (!token) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
  }
  const jwt = await validateJWT(env, token);
  if (!jwt?.sub) {
    return Response.json({ error: "Invalid token" }, { status: 401, headers: corsHeaders });
  }

  if (!key || key.includes("..")) {
    return Response.json({ error: "Invalid key" }, { status: 400, headers: corsHeaders });
  }

  await deleteFromR2(env, key);
  return Response.json({ deleted: key }, { headers: corsHeaders });
}

// ─── Consultant diagnostic (public, metadata only) ──────────────────────────
// Memoized for 60s per isolate. Without this, 200+ concurrent VUs turn into
// 200 × 37 sequential D1 reads and saturate the free-tier DB — the single
// biggest p95 driver on the load harness.
let diagCache: { at: number; body: unknown } | null = null;
const DIAG_TTL_MS = 60_000;

async function handleConsultantsDiagnostic(
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  if (diagCache && Date.now() - diagCache.at < DIAG_TTL_MS) {
    return Response.json(diagCache.body, {
      headers: { ...corsHeaders, "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120", "X-Diag-Cache": "hit" },
    });
  }
  const { results } = await env.DB.prepare(
    `SELECT id FROM ai_consultant WHERE is_active = 1 ORDER BY id`
  ).all<{ id: string }>();

  const rows = results ?? [];
  const out: Array<Record<string, unknown>> = [];
  const failures: Array<{ id: string; error: string }> = [];

  // Parallelise persona loads — 37 sequential round-trips is the whole cost.
  await Promise.all(rows.map(async (r) => {
    try {
      const p = await loadPersona(env, r.id);
      if (!p) { failures.push({ id: r.id, error: "loader returned null" }); return; }
      out.push({
        id: p.id,
        name: p.name,
        category: p.category,
        prompt_length: p.systemPrompt.length,
        fewshot_count: 0,
        has_specialties: p.specialties.length > 0,
        has_languages: p.languages.length > 0,
        is_paid: p.isPaid,
      });
    } catch (e) {
      failures.push({ id: r.id, error: e instanceof Error ? e.message : "unknown" });
    }
  }));

  const short = out.filter((c) => (c.prompt_length as number) < 800).map((c) => c.id);

  const body = {
    total: rows.length,
    loaded: out.length,
    failed: failures.length,
    failures,
    prompts_under_800_chars: short,
    avg_prompt_length: out.length ? Math.round(out.reduce((s, c) => s + (c.prompt_length as number), 0) / out.length) : 0,
    avg_fewshots: out.length ? Math.round(out.reduce((s, c) => s + (c.fewshot_count as number), 0) / out.length) : 0,
    sample: out.slice(0, 3),
  };
  diagCache = { at: Date.now(), body };
  return Response.json(body, {
    headers: { ...corsHeaders, "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120", "X-Diag-Cache": "miss" },
  });
}

// ─── Provider chain probe (service-role gated) ───────────────────────────────

async function handleProvidersProbe(
  req: Request,
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const key = req.headers.get("x-service-key");
  if (!key || key !== env.SUPABASE_SERVICE_ROLE_KEY) {
    return Response.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders });
  }

  let body: { consultantId?: string } = {};
  try { body = await req.json(); } catch { /* ok */ }

  const consultantId = body.consultantId ?? "ai-astro-priya";
  const message = "Briefly introduce yourself as a Zeal AI consultant.";

  const started = Date.now();
  try {
    const persona = await loadPersona(env, consultantId);
    if (!persona) {
      return Response.json({ error: `Consultant ${consultantId} not found` }, { status: 404, headers: corsHeaders });
    }
    const messages = [
      { role: "system" as const, content: persona.systemPrompt },
      { role: "user" as const, content: message },
    ];

    const result = await callAI(env, {
      messages,
      stream: true,
      temperature: 0.7,
      maxTokens: 200,
    });

    // Report transport activity only. The probe never returns model output.
    let hasOutput = false;
    if (result.response.body) {
      const reader = result.response.body.getReader();
      const { value } = await reader.read();
      hasOutput = Boolean(value?.byteLength);
      void reader.cancel().catch(() => {});
    }

    return Response.json(
      {
        ok: true,
        consultantId: persona.id,
        persona_name: persona.name,
        prompt_chars: persona.systemPrompt.length,
        fewshots: 0,
        provider: result.provider,
        attempts: result.attempts,
        duration_ms: Date.now() - started,
        has_output: hasOutput,
      },
      { headers: corsHeaders },
    );
  } catch (e) {
    return Response.json(
      {
        ok: false,
        consultantId,
        duration_ms: Date.now() - started,
        error: "Approved provider probe unavailable",
      },
      { status: 502, headers: corsHeaders },
    );
  }
}

// ─── AI conversations ────────────────────────────────────────────────────────
//
// Everything an AI room needs — minting it, listing it, reading its transcript,
// the seeker's intake, and the realtime socket — is served from this worker and
// backed by D1. Supabase is not on any of these paths.

const CONSULTANT_ID_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

async function handleCreateConversation(
  req: Request,
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const userId = await requireUserId(req, env);
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });

  let body: { consultantId?: unknown } | null = null;
  try { body = await req.json(); } catch { /* falls through to validation */ }
  const consultantId = typeof body?.consultantId === "string" ? body.consultantId : "";
  if (!CONSULTANT_ID_RE.test(consultantId)) {
    return Response.json({ error: "consultantId required" }, { status: 400, headers: corsHeaders });
  }

  let operation = "consultant lookup";
  try {
    const live = await loadPersona(env, consultantId);
    if (!live) return Response.json({ error: "Consultant not found" }, { status: 404, headers: corsHeaders });

    operation = "room transaction";
    const { conversationId, reused } = await getOrCreateConversation(env, userId, consultantId);
    return Response.json({ conversationId, isAI: true, reused }, { headers: corsHeaders });
  } catch (error) {
    console.error("[conversation/create] D1 failed", operation, error instanceof Error ? error.name : "unknown");
    return Response.json(
      { error: "Chat is temporarily unavailable. Please try again." },
      { status: 503, headers: corsHeaders },
    );
  }
}

async function handleListConversations(
  req: Request,
  env: Env,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const userId = await requireUserId(req, env);
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });

  const rows = await listConversations(env, userId);
  return Response.json(
    {
      conversations: rows.map((r) => ({
        conversationId: r.id,
        consultantId: r.ai_consultant_id,
        createdAt: r.created_at ? isoOf(r.created_at) : null,
        lastMessageAt: r.last_message_at ? isoOf(r.last_message_at) : null,
        lastMessageText: r.last_message_text && isSavedProfileReply(r.last_message_text)
          ? "Saved details shared privately" : r.last_message_text,
        consultantName: r.consultant_name,
        consultantAvatar: r.consultant_avatar,
        consultantCategory: r.consultant_category,
        title: r.title,
        isPinned: Boolean(r.is_pinned),
        isArchived: Boolean(r.is_archived),
      })),
    },
    { headers: corsHeaders },
  );
}

/** Room metadata the chat page needs: who the consultant is and what intake is missing. */
async function handleGetConversation(
  req: Request,
  env: Env,
  conversationId: string,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const userId = await requireUserId(req, env);
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });

  const room = await loadConversation(env, conversationId);
  if (!room || room.user_id !== userId) {
    return Response.json({ error: "Not found" }, { status: 404, headers: corsHeaders });
  }

  const consultant = room.ai_consultant_id
    ? await env.DB.prepare(
        `SELECT id, name, avatar, category, per_minute_rate, is_paid FROM ai_consultant WHERE id = ?`,
      ).bind(room.ai_consultant_id).first<{
        id: string; name: string; avatar: string | null; category: string;
        per_minute_rate: number; is_paid: number;
      }>()
    : null;
  const fallbackPersona = !consultant && room.ai_consultant_id
    ? await loadPersona(env, room.ai_consultant_id)
    : null;
  const resolvedConsultant = consultant ?? (fallbackPersona
    ? {
        id: fallbackPersona.id,
        name: fallbackPersona.name,
        avatar: null,
        category: fallbackPersona.category,
        per_minute_rate: fallbackPersona.perMinuteRate,
        is_paid: fallbackPersona.isPaid ? 1 : 0,
      }
    : null);

  const state = describeProfile(await readSeekerProfile(env, userId));
  return Response.json(
    {
      conversationId: room.id,
      isAI: true,
      consultantId: resolvedConsultant?.id ?? room.ai_consultant_id,
      privateKundali: privateKundaliEnabled(env, resolvedConsultant?.id ?? room.ai_consultant_id),
      sharedProfile: sharedAstrologyProfile(env, resolvedConsultant?.category),
      profileSyncEnabled: env.AI_CHAT_SHARED_PROFILE === "v1",
      consultant: resolvedConsultant
        ? {
            id: resolvedConsultant.id,
            name: resolvedConsultant.name,
            avatar: resolvedConsultant.avatar,
            category: resolvedConsultant.category,
            rate: resolvedConsultant.per_minute_rate ?? 0,
            isPaid: resolvedConsultant.is_paid === 1,
          }
        : null,
      intake: {
        chartStale: state.chartStale,
        hasBirthData: state.hasBirthData,
        missing: state.missing,
      },
    },
    { headers: corsHeaders },
  );
}

/** Delete a conversation and all its messages. */
async function handleDeleteConversation(
  req: Request,
  env: Env,
  conversationId: string,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const userId = await requireUserId(req, env);
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });

  const { deleteConversation } = await import("./conversation-store");
  const deleted = await deleteConversation(env, conversationId, userId);

  if (!deleted) {
    return Response.json({ error: "Not found or not owned by user" }, { status: 404, headers: corsHeaders });
  }

  return Response.json({ success: true }, { headers: corsHeaders });
}

async function handleGetMessages(
  req: Request,
  env: Env,
  conversationId: string,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const userId = await requireUserId(req, env);
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
  if (!(await requireParticipant(env, conversationId, userId))) {
    return Response.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders });
  }

  const raw = Number(new URL(req.url).searchParams.get("limit") ?? "50");
  const limit = Math.min(Math.max(Number.isFinite(raw) ? raw : 50, 1), 200);
  const rows = await readMessages(env, conversationId, limit);
  // BUG-001: in a room whose seeker refused consent, earlier chart replies and saved-details recalls are not served
  // again (a refresh must not restore a withdrawn chart); they return if consent is given again.
  const privateRow = (m: (typeof rows)[number]) => m.sender_id !== userId
    && (m.type === PROFILE_REPLY || isPrivateChartReply(m.content) || isLegacyProfileReply(m.content));
  const withdrawn = rows.some(privateRow) && await roomChartConsent(env, conversationId, userId);
  const profile = !withdrawn && rows.some(({ type }) => type === PROFILE_REPLY) ? await readSeekerProfile(env, userId) : null;

  return Response.json(
    {
      messages: rows.map((m) => ({
        id: m.id,
        conversationId: m.conversation_id,
        senderId: m.sender_id,
        ...(withdrawn && privateRow(m) ? { type: "text", content: chartConsentWithdrawnNotice }
          : ownerProfileMessage(m.type, m.content, profile)),
        createdAt: isoOf(m.created_at),
      })),
    },
    { headers: corsHeaders },
  );
}

// ─── Seeker birth profile ────────────────────────────────────────────────────

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
const PROFILE_TEXT = { name: 160, dob: 10, tob: 8, pob: 160, timezone: 80, gender: 20, concern: 500 } as const;

function readPatch(body: Record<string, unknown>): SeekerPatch | { error: string } {
  const patch: SeekerPatch = {};
  for (const key of Object.keys(PROFILE_TEXT) as (keyof typeof PROFILE_TEXT)[]) {
    const value = body[key];
    if (value === undefined) continue;
    if (value !== null && (typeof value !== "string" || value.trim().length > PROFILE_TEXT[key])) return { error: "Invalid birth profile field" };
    patch[key] = typeof value === "string" ? value.trim() || null : null;
  }
  if (patch.dob && (!calendarDate(patch.dob) || +patch.dob.slice(0, 4) < 1900 || +patch.dob.slice(0, 4) > 2100)) {
    return { error: "Enter a valid birth date" };
  }
  if (patch.tob && !TIME_RE.test(patch.tob)) return { error: "Enter a valid local birth time" };
  if (patch.gender && !["male", "female", "non-binary", "other", "prefer-not"].includes(patch.gender)) return { error: "Invalid gender" };
  for (const [key, limit] of [["latitude", 90], ["longitude", 180]] as const) {
    const value = body[key];
    if (value === undefined) continue;
    if (value !== null && (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > limit)) {
      return { error: "Invalid location coordinates" };
    }
    patch[key] = value;
  }
  if (patch.timezone) {
    if (!/^(?:UTC|[A-Za-z_+-]+(?:\/[A-Za-z0-9_+.-]+)+)$/u.test(patch.timezone)) return { error: "Timezone must be a valid IANA zone" };
    try { Intl.DateTimeFormat(undefined, { timeZone: patch.timezone }); }
    catch { return { error: "Timezone must be a valid IANA zone" }; }
  }
  if (body.shareWithConsultants !== undefined) {
    if (typeof body.shareWithConsultants !== "boolean") return { error: "Invalid consent value" };
    patch.consultant_consent = body.shareWithConsultants ? 1 : 0;
  }
  if (body.pob !== undefined && patch.pob === null) Object.assign(patch, { latitude: null, longitude: null, timezone: null });
  return patch;
}

async function handleBirthProfile(
  req: Request, env: Env, ctx: ExecutionContext, corsHeaders: Record<string, string>, privateUserId?: string,
): Promise<Response> {
  const userId = privateUserId ?? await requireUserId(req, env);
  const headers = { ...corsHeaders, "Cache-Control": "private, no-store" };
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  let current: Awaited<ReturnType<typeof loadCanonicalProfile>>;
  try { current = await loadCanonicalProfile(env, userId, (job) => ctx.waitUntil(job)); }
  catch { return Response.json({ error: "Birth profile is temporarily unavailable" }, { status: 503, headers }); }

  if (req.method === "GET") return Response.json(profilePayload(describeProfile(current)), { headers });
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ error: "Invalid JSON" }, { status: 400, headers });
  const patch = readPatch(body);
  if ("error" in patch) return Response.json({ error: patch.error }, { status: 400, headers });
  const expected = body.expectedRevision;
  if (expected !== undefined && (typeof expected !== "number" || !Number.isSafeInteger(expected) || expected < -1)) {
    return Response.json({ error: "Invalid profile revision" }, { status: 400, headers });
  }
  const conflict = () => Response.json({ error: "Birth details changed. Reopen the form and try again." }, { status: 409, headers });
  if (env.AI_CHAT_SHARED_PROFILE === "v1" && expected === undefined) {
    return Response.json({ error: "Reload the profile before saving changes." }, { status: 428, headers });
  }
  if (expected !== undefined && expected !== profileRevision(current)) return conflict();
  if (body.seedIfMissing === true && current) return Response.json(profilePayload(describeProfile(current)), { headers });

  const selectedLocation = patch.latitude != null && patch.longitude != null && Boolean(patch.timezone);
  if (privateUserId && patch.pob && patch.pob !== current?.pob && !resolveIntakePlace(patch.pob)) {
    return Response.json({ error: "Choose a supported birthplace from the private form." }, { status: 400, headers });
  }
  if (patch.pob && !selectedLocation && (patch.pob !== current?.pob || current.latitude == null
    || current.longitude == null || !current.timezone || patch.latitude != null || patch.longitude != null)) {
    const place = resolveIntakePlace(patch.pob);
    if (place && patch.latitude == null && patch.longitude == null) Object.assign(patch, place);
    else if (place && patch.latitude != null && patch.longitude != null) {
      const nearby = Math.abs(patch.latitude - place.latitude) < 0.25 && Math.abs(patch.longitude - place.longitude) < 0.25;
      patch.timezone = nearby ? place.timezone : null;
    }
    else if (patch.pob !== current?.pob || patch.latitude != null || patch.longitude != null) {
      Object.assign(patch, { latitude: patch.latitude ?? null, longitude: patch.longitude ?? null, timezone: patch.timezone ?? null });
    }
  }
  if (current && patch.pob === current.pob && !selectedLocation && patch.latitude == null && patch.longitude == null
    && patch.pob && patch.timezone === null) {
    // A selected location must be saved or cleared as a unit.
    Object.assign(patch, { latitude: current.latitude, longitude: current.longitude, timezone: current.timezone });
  }
  const placeTouched = ["pob", "latitude", "longitude", "timezone"].some((key) => key in patch);
  const effective = <K extends "pob" | "latitude" | "longitude" | "timezone">(key: K) => key in patch ? patch[key] : current?.[key];
  const pob = effective("pob");
  if (placeTouched && pob && !effective("timezone")) {
    const lat = effective("latitude");
    const lng = effective("longitude");
    if (lat == null || lng == null) {
      // The saved text stays as the seeker wrote it; only the coordinates and zone are completed.
      const geo = await resolveSavedPlace(env, pob);
      if (geo.kind === "found") Object.assign(patch, { latitude: geo.place.latitude, longitude: geo.place.longitude, timezone: geo.place.timezone });
    } else {
      const timezone = await resolveProfileTimezone(env, pob, lat, lng);
      if (timezone) patch.timezone = timezone;
    }
  }
  if (!Object.keys(patch).length) return Response.json(profilePayload(describeProfile(current)), { headers });

  const row = await saveSeekerProfile(env, userId, patch, current);
  if (!row) return conflict();
  afterProfileWrite(env, row, (job) => ctx.waitUntil(job));
  if (env.AI_CHAT_SHARED_PROFILE !== "v1") {
    await ensureChart(env, userId, row);
    const settled = await readSeekerProfile(env, userId);
    return Response.json(profilePayload(describeProfile(settled)), { headers });
  }
  return Response.json(profilePayload(describeProfile(row)), { headers });
}

function profilePayload(state: ReturnType<typeof describeProfile>) {
  const p = state.profile;
  return {
    profile: p
      ? {
          name: p.name,
          shareWithConsultants: p.consultant_consent == null ? null : p.consultant_consent === 1,
          dob: p.dob,
          tob: p.tob,
          pob: p.pob,
          latitude: p.latitude,
          longitude: p.longitude,
          timezone: p.timezone,
          gender: p.gender,
          concern: p.concern,
          hasChart: Boolean(chartProvenanceOf(p)),
          chartProvenance: chartProvenanceOf(p),
          updatedAt: p.updated_at ? isoOf(p.updated_at) : null,
        }
      : null,
    revision: profileRevision(p),
    chartStale: state.chartStale,
    hasBirthData: state.hasBirthData,
    missing: state.missing,
  };
}

// ─── Realtime room ───────────────────────────────────────────────────────────
// A browser WebSocket cannot send an Authorization header, so the client asks
// for a short-lived ticket here and puts it in the upgrade URL's query string.

async function handleWsTicket(
  req: Request,
  env: Env,
  conversationId: string,
  corsHeaders: Record<string, string>,
): Promise<Response> {
  const userId = await requireUserId(req, env);
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
  if (!(await requireParticipant(env, conversationId, userId))) {
    return Response.json({ error: "Forbidden" }, { status: 403, headers: corsHeaders });
  }
  const ticket = await mintRoomTicket(env, userId, conversationId);
  if (!ticket) {
    return Response.json({ error: "Realtime unavailable" }, { status: 503, headers: corsHeaders });
  }
  return Response.json({ ticket, expiresInSeconds: 30 }, { headers: corsHeaders });
}

async function forwardToRoom(env: Env, conversationId: string, req: Request): Promise<Response> {
  if (!env.CHAT_ROOM) {
    return Response.json({ error: "Realtime unavailable" }, { status: 503 });
  }
  const stub = env.CHAT_ROOM.get(env.CHAT_ROOM.idFromName(conversationId));
  const search = new URL(req.url).search;
  return stub.fetch(new Request(`https://room/ws${search}`, {
    method: "GET",
    headers: req.headers,
  }));
}

/**
 * Repairs a saved birthplace that cannot yield a chart: coordinates without a zone (web place picker), or text
 * only (registration form). Only an unambiguous match is saved; the birthplace text, date and time are kept, and
 * the write is revision-checked against the row that was read. Ambiguous or unknown places are left for chat to clarify.
 */
async function repairProfilePlace(env: Env, profile: NonNullable<Awaited<ReturnType<typeof readSeekerProfile>>>,
  waitUntil: (job: Promise<unknown>) => void) {
  let patch: { latitude?: number; longitude?: number; timezone: string } | null = null;
  if (profile.latitude == null || profile.longitude == null) {
    const geo = await resolveSavedPlace(env, profile.pob!);
    if (geo.kind === "found") patch = { latitude: geo.place.latitude, longitude: geo.place.longitude, timezone: geo.place.timezone };
  } else {
    const timezone = await resolveProfileTimezone(env, profile.pob!, profile.latitude, profile.longitude);
    if (timezone) patch = { timezone };
  }
  if (!patch) return profile;
  const row = await saveSeekerProfile(env, profile.user_id, patch, profile);
  if (!row) return (await readSeekerProfile(env, profile.user_id)) ?? profile;
  afterProfileWrite(env, row, waitUntil);
  return row;
}
