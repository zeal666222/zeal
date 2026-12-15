import { createAdminClient, type createServerClientFromCookies } from "@zeal/database/server";
import { attachmentDigest } from "./attachment-content";
import type { HumanAttachment } from "./attachment-types";

const bucketId = "human-chat-private";

function objectKey(room: string, id: string) {
  return room + "/" + id;
}

export function privateAttachmentBucket(admin: ReturnType<typeof createAdminClient>) {
  return admin.storage.from(bucketId);
}

export async function saveAttachment(room: string, actor: string, id: string,
  file: { name: string; mime: string; size: number; digest: string; bytes: Buffer }) {
  const admin = createAdminClient();
  const uploads = admin.from("HumanChatAttachment");
  const { bytes, ...metadata } = file;
  const { error: insertError } = await uploads.upsert({
    id, room_id: room, uploader_id: actor, ...metadata,
  }, { onConflict: "id", ignoreDuplicates: true });
  if (insertError) throw insertError;
  const { data: draft, error } = await uploads.select("state, name, mime, size, digest, cleanup_after, message_id")
    .eq("id", id).eq("room_id", room).eq("uploader_id", actor).maybeSingle();
  if (error) throw error;
  if (!draft || draft.name !== metadata.name || draft.mime !== metadata.mime ||
    draft.digest !== metadata.digest || draft.size !== metadata.size || draft.state === "deleting" ||
    (!draft.message_id && Date.parse(draft.cleanup_after) <= Date.now())) return null;

  if (draft.state !== "ready") {
    // A failed request can be retried near expiry. Refresh the cleanup window
    // before touching storage so the job cannot claim an in-flight upload.
    const { data: reserved, error: reserveError } = await uploads.update({
      cleanup_after: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    }).eq("id", id).in("state", ["pending", "ready"]).gt("cleanup_after", new Date().toISOString())
      .select("id").maybeSingle();
    if (reserveError) throw reserveError;
    if (!reserved) return null;
    const storage = privateAttachmentBucket(admin);
    const path = objectKey(room, id);
    const { error: writeError } = await storage.upload(path, bytes, { contentType: metadata.mime, upsert: false });
    if (writeError) {
      const { data: existing } = await storage.download(path);
      if (!existing || existing.size !== metadata.size ||
        attachmentDigest(Buffer.from(await existing.arrayBuffer())) !== metadata.digest) throw writeError;
    }
    const { data: ready, error: readyError } = await uploads.update({ state: "ready" })
      .eq("id", id).in("state", ["pending", "ready"]).gt("cleanup_after", new Date().toISOString())
      .select("id").maybeSingle();
    if (readyError) throw readyError;
    if (!ready) return null;
  }
  return { id, name: metadata.name, mime: metadata.mime, size: metadata.size };
}

export async function storedAttachment(room: string, id: string) {
  return privateAttachmentBucket(createAdminClient()).download(objectKey(room, id));
}

export async function withChatAttachments<T extends {id: string}>(
  supabase: Awaited<ReturnType<typeof createServerClientFromCookies>>, room: string, messages: T[],
) {
  if (!messages.length) return [];
  const { data, error } = await supabase.rpc("human_chat_attachment_list", { p_room: room, p_messages: messages.map(({ id }) => id) });
  if (error || !Array.isArray(data)) return null;
  const items = new Map<string, HumanAttachment[]>();
  for (const { message_id, id, name, mime, size } of data) {
    const group = items.get(message_id) ?? [];
    group.push({ id, name, mime, size });
    items.set(message_id, group);
  }
  return messages.map((message) => ({ ...message, attachments: items.get(message.id) ?? [] }));
}

export async function cleanAbandonedChatUploads() {
  const admin = createAdminClient();
  const storage = privateAttachmentBucket(admin);
  const deadline = Date.now() + 40_000;
  let removed = 0;
  let failed = 0;
  for (let batch = 0; batch < 10 && Date.now() < deadline; batch++) {
    const { data, error } = await admin.rpc("human_chat_claim_orphan_uploads");
    if (error || !Array.isArray(data)) return { removed, failed: failed + 1 };
    const claims = data as { id: string; room_id: string; cleanup_after: string }[];
    if (!claims.length) break;
    try {
      const result = await storage.remove(claims.map(({ id, room_id }) => objectKey(room_id, id)));
      if (result.error) throw result.error;
      // Every row in a claim batch has the same lease timestamp.
      const deletion = await admin.from("HumanChatAttachment").delete()
        .in("id", claims.map(({ id }) => id)).eq("state", "deleting")
        .eq("cleanup_after", claims[0]!.cleanup_after).is("message_id", null).select("id");
      if (deletion.error) throw deletion.error;
      removed += deletion.data.length;
    } catch {
      failed += claims.length;
    }
  }
  return { removed, failed };
}
