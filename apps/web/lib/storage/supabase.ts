import { createAdminClient } from "@zeal/database/server";
import { parseStorageUrl, type StorageAdapter, type UploadParams, type UploadResult } from "./adapter";

const BUCKET =
  process.env.SUPABASE_STORAGE_BUCKET ||
  process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ||
  // The approved Supabase project uses the case-sensitive `Zeal` bucket.
  // Deployments can still override this with SUPABASE_STORAGE_BUCKET or
  // NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET.
  "Zeal";

export function createSupabaseStorageAdapter(): StorageAdapter | null {
  const url = parseStorageUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const local = url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!url || (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      url.username || url.password || url.search || url.hash || !key) return null;

  const client = createAdminClient();
  const bucket = client.storage.from(BUCKET);

  return {
    async upload({ key: objectKey, body, contentType }: UploadParams): Promise<UploadResult> {
      const { data, error: bucketError } = await client.storage.getBucket(BUCKET);
      if (bucketError || !data?.public) {
        console.warn("[Storage] Supabase upload requires an accessible public bucket");
        throw new Error("Supabase upload bucket is unavailable");
      }
      const { error } = await bucket.upload(objectKey, body, { contentType, upsert: false });
      if (error) {
        console.warn("[Storage] Supabase rejected the upload");
        throw new Error("Supabase rejected the upload");
      }
      return { url: this.publicUrl(objectKey), key: objectKey };
    },

    async delete(objectKey: string): Promise<void> {
      const { error } = await bucket.remove([objectKey]);
      if (error) throw new Error(`Storage delete failed: ${error.message}`);
    },

    async getSignedUrl(objectKey: string, expiresIn = 3600): Promise<string> {
      const { data, error } = await bucket.createSignedUrl(objectKey, expiresIn);
      if (error || !data) throw new Error(`Signed URL failed: ${error?.message ?? "no data"}`);
      return data.signedUrl;
    },

    publicUrl(objectKey: string): string {
      return bucket.getPublicUrl(objectKey).data.publicUrl;
    },
  };
}
