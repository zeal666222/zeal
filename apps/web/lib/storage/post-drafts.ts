import { createAdminClient } from "@zeal/database/server";
import { deleteTrackedUpload, type StorageProvider } from ".";

type DraftUpload = {
  id: string;
  owner_id: string;
  object_key: string;
  provider: StorageProvider;
  public_url: string;
  locked_until: string;
};

export async function registerPostDraftUpload(
  ownerId: string, key: string, provider: StorageProvider, publicUrl: string,
) {
  const db = createAdminClient();
  const { error } = await db.from("post_draft_uploads").insert({
    owner_id: ownerId, object_key: key, provider, public_url: publicUrl,
  });
  if (error) throw new Error("Could not track the post photo upload");
}

export async function cleanAbandonedPostUploads() {
  const db = createAdminClient();
  let removed = 0;
  let failed = 0;
  const deadline = Date.now() + 40_000;
  for (let batch = 0; batch < 10 && Date.now() < deadline; batch++) {
    const { data, error } = await db.rpc("claim_abandoned_post_uploads");
    if (error) throw new Error("Could not claim abandoned post uploads");
    const drafts = (data ?? []) as DraftUpload[];
    await Promise.all(drafts.map(async (draft) => {
      try {
        const [, owner] = /^posts\/drafts\/([a-f0-9-]{36})\/[a-f0-9-]{36}\.[a-z0-9]{1,8}$/.exec(draft.object_key) ?? [];
        if (!owner || owner !== draft.owner_id || !["r2", "supabase"].includes(draft.provider)) {
          throw new Error("Post draft storage ownership could not be verified");
        }
        await deleteTrackedUpload(draft.provider, draft.object_key, draft.public_url);
        const { error: deleteError } = await db.from("post_draft_uploads")
          .delete().eq("id", draft.id).eq("owner_id", owner)
          .eq("state", "deleting").eq("locked_until", draft.locked_until);
        if (deleteError) throw new Error("Could not clear the post draft upload record");
        removed++;
      } catch {
        // Leave the claim intact for the next scheduled run.
        failed++;
      }
    }));
    if (drafts.length < 10) break;
  }
  return { removed, failed };
}
