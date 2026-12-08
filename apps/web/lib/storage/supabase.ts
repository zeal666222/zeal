import { createAdminClient } from "@zeal/database/server";
import { parseStorageUrl, UnconfirmedUploadError, UploadStorageError, type StorageAdapter, type UploadParams, type UploadResult } from "./adapter";

export function createSupabaseStorageAdapter(): StorageAdapter | null {
  const url = parseStorageUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const local = url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!url || (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      url.username || url.password || url.search || url.hash || !key) {
    console.warn("[Storage] Check NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
    return null;
  }

  const bucketName = process.env.SUPABASE_STORAGE_BUCKET?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET?.trim() || "Zeal";
  const client = createAdminClient();
  const bucket = client.storage.from(bucketName);

  return {
    async upload({ key: objectKey, body, contentType }: UploadParams): Promise<UploadResult> {
      const { data, error: bucketError } = await client.storage.getBucket(bucketName);
      if (bucketError || !data?.public) {
        console.warn("[Storage] Supabase upload bucket check failed.", {
          status: Number(bucketError?.statusCode ?? bucketError?.status) || undefined,
          public: data?.public === true,
        });
        throw new UploadStorageError("configuration");
      }
      const { error } = await bucket.upload(objectKey, body, { contentType, upsert: false });
      if (error) {
        console.warn("[Storage] Supabase rejected the upload.", {
          status: Number(error.statusCode ?? error.status) || undefined,
        });
        throw new UploadStorageError("write");
      }
      const url = this.publicUrl(objectKey);
      if (objectKey.startsWith("avatars/")) {
        const response = await fetch(url, {
          method: "HEAD", redirect: "error", signal: AbortSignal.timeout(4000),
        }).catch(() => null);
        const publicType = response?.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
        if (!response?.ok || publicType !== contentType) {
          console.warn("[Storage] Supabase avatar URL failed verification.", { status: response?.status });
          const removed = await bucket.remove([objectKey]).catch(() => null);
          if (!removed || removed.error) {
            throw new UnconfirmedUploadError("Supabase could not confirm cleanup of the unreadable image");
          }
          throw new UploadStorageError("delivery");
        }
      }
      return { url, key: objectKey };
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
