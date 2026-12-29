import { createServerClientFromCookies } from "@zeal/database/server";
import { NextResponse } from "next/server";
import { attachmentDigest, verifyAttachment } from "@/lib/chat/attachment-content";
import { saveAttachment, storedAttachment } from "@/lib/chat/attachment-storage";
import { ATTACHMENT_BYTES, ATTACHMENT_MIMES } from "@/lib/chat/attachment-types";
import { isChatRoomUuid } from "@/lib/chat/read-rpc";

function isAiRoom(id: string) {
  return id.startsWith("ai-") || id.startsWith("ai_");
}
import { chatAttachmentLimiter, checkRateLimit } from "@/lib/rate-limit";
import { humanChatMaintenanceResponse } from "@/lib/chat/maintenance";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;
type Context = { params: Promise<{ id: string }> };
const cacheHeaders = { "Cache-Control": "private, no-store", Vary: "Cookie" };

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: cacheHeaders });
}

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;

  // AI conversations proxy to the Cloudflare Chat Worker (Phase 4D).
  if (isAiRoom(id)) {
    if (!isChatRoomUuid(id.slice(3))) return failure("Invalid conversation ID", 400);
    const [{ resolveWorkerAuth }, { fetchChatWorker }] = await Promise.all([
      import("@/lib/auth/access-token"),
      import("@/lib/chat/worker"),
    ]);
    const auth = await resolveWorkerAuth();
    if (!auth.userId) return failure("Unauthorized", 401);
    if (!auth.accessToken) return failure("Worker auth failed", 503);

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return failure("Expected multipart/form-data", 400);
    }
    const file = form.get("file");
    if (!(file instanceof File)) return failure("Missing file field", 400);

    const forward = new FormData();
    forward.set("file", file, file.name);
    const workerRes = await fetchChatWorker(`/api/conversations/${id}/attachments`, {
      method: "POST",
      headers: { Authorization: `Bearer ${auth.accessToken}` },
      body: forward,
    });
    const data = await workerRes.json().catch(() => ({ error: "Upload failed" }));
    return NextResponse.json(data, { status: workerRes.status, headers: cacheHeaders });
  }

  // Human conversations use Supabase private storage + maintenance checks.
  if (!isChatRoomUuid(id)) return failure("Invalid conversation.", 400);
  const room = id.toLowerCase();
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return failure("Sign in to upload an attachment.", 401);
  const maintenance = humanChatMaintenanceResponse();
  if (maintenance) return maintenance;
  const { data: member, error } = await supabase.rpc("human_chat_room_access", { p_room: room });
  if (error) return failure("Could not verify conversation access.", 503);
  if (member !== true) return failure("Conversation unavailable.", 404);
  if (request.headers.get("sec-fetch-site") === "cross-site") return failure("Upload from the chat page.", 403);
  const limit = await checkRateLimit(chatAttachmentLimiter, user.id);
  if (!limit.ok) return NextResponse.json({ error: "Upload limit reached. Try again in a moment." },
    { status: 429, headers: { ...cacheHeaders, ...limit.headers } });

  let form: FormData;
  let received = 0;
  try {
    if (!request.body || !request.headers.get("content-type")?.startsWith("multipart/form-data;")) {
      return failure("Choose an attachment.", 400);
    }
    const limited = request.body.pipeThrough(new TransformStream<Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > ATTACHMENT_BYTES + 64 * 1024) throw new Error("Upload too large");
        controller.enqueue(chunk);
      },
    }));
    form = await new Response(limited, { headers: { "Content-Type": request.headers.get("content-type")! } }).formData();
  } catch {
    return received > ATTACHMENT_BYTES + 64 * 1024
      ? failure("Choose a file up to 4 MB.", 413) : failure("Invalid upload.", 400);
  }
  const key = form.get("id");
  const file = form.get("file");
  if (typeof key !== "string" || !isChatRoomUuid(key) || !(file instanceof File)) return failure("Invalid attachment.", 400);
  let verified;
  try {
    verified = await verifyAttachment(file);
  } catch {
    return failure("Choose a valid static PNG, JPEG, WebP, or UTF-8 TXT file up to 4 MB.", 415);
  }
  try {
    const attachment = await saveAttachment(room, user.id, key.toLowerCase(), verified);
    return attachment ? NextResponse.json({ attachment }, { headers: cacheHeaders })
      : failure("This upload expired or is unavailable. Remove it and add the file again.", 409);
  } catch {
    return failure("Upload failed. Retry to keep your message and other files.", 503);
  }
}

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;

  // AI conversations proxy to the Cloudflare Chat Worker (Phase 4D).
  if (isAiRoom(id)) {
    if (!isChatRoomUuid(id.slice(3))) return failure("Invalid conversation ID", 400);
    const [{ resolveWorkerAuth }, { fetchChatWorker }] = await Promise.all([
      import("@/lib/auth/access-token"),
      import("@/lib/chat/worker"),
    ]);
    const auth = await resolveWorkerAuth();
    if (!auth.userId) return failure("Unauthorized", 401);
    if (!auth.accessToken) return failure("Worker auth failed", 503);

    const workerRes = await fetchChatWorker(`/api/conversations/${id}/attachments`, {
      method: "GET",
      headers: { Authorization: `Bearer ${auth.accessToken}` },
    });
    const data = await workerRes.json().catch(() => ({ attachments: [] }));
    return NextResponse.json(data, { status: workerRes.status, headers: cacheHeaders });
  }

  // Human conversations use Supabase private storage.
  const query = new URL(request.url).searchParams;
  const attachmentId = query.get("attachment");
  if (!isChatRoomUuid(id) || !attachmentId || !isChatRoomUuid(attachmentId)) return failure("Attachment unavailable.", 404);
  const supabase = await createServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return failure("Sign in to view this attachment.", 401);
  const room = id.toLowerCase();
  const attachment = attachmentId.toLowerCase();
  const { data, error } = await supabase.rpc("human_chat_attachment_access", { p_room: room, p_attachment: attachment });
  if (error) return failure("Could not verify attachment access.", 503);
  const file = Array.isArray(data) ? data[0] : undefined;
  if (!file || !ATTACHMENT_MIMES.some((mime) => mime === file.mime)) return failure("Attachment unavailable.", 404);
  try {
    const stored = await storedAttachment(room, attachment);
    if (!stored.data || stored.data.size !== file.size) return failure("Attachment unavailable.", 404);
    const bytes = await stored.data.arrayBuffer();
    if (attachmentDigest(Buffer.from(bytes)) !== file.digest) return failure("Attachment unavailable.", 404);
    const inline = file.mime.startsWith("image/") && query.get("download") !== "1";
    const filename = encodeURIComponent(file.name).replace(/['()*]/g, (char) => "%" + char.charCodeAt(0).toString(16));
    return new Response(bytes, { headers: {
      ...cacheHeaders,
      "Content-Type": file.mime,
      "Content-Length": String(file.size),
      "Content-Disposition": (inline ? "inline" : "attachment") + "; filename*=UTF-8''" + filename,
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    } });
  } catch {
    return failure("Could not load this attachment. Try again.", 503);
  }
}
