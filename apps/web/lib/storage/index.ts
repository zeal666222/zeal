// Unified storage export
export * from "./adapter";
export { createR2Adapter } from "./r2";
export { createSupabaseStorageAdapter } from "./supabase";

import {createR2Adapter} from "./r2";
import {createSupabaseStorageAdapter} from "./supabase";
import { parseStorageUrl, UnconfirmedUploadError, UploadStorageError, type StorageAdapter, type UploadParams } from "./adapter";

let cachedR2: StorageAdapter | null | undefined;
let cachedSupabase: StorageAdapter | null | undefined;

function getSupabaseAdapter(): StorageAdapter | null {
  if (cachedSupabase === undefined) cachedSupabase = createSupabaseStorageAdapter();
  return cachedSupabase;
}

function getR2Adapter(): StorageAdapter | null {
  if (cachedR2 !== undefined) return cachedR2;

  const accountId = process.env.R2_ACCOUNT_ID?.trim() ?? "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  const bucket = process.env.R2_BUCKET_NAME?.trim() ?? "";
  const publicUrl = parseStorageUrl(process.env.R2_PUBLIC_URL);
  const checks = {
    R2_ACCOUNT_ID: /^[a-f0-9]{32}$/i.test(accountId),
    R2_ACCESS_KEY_ID: /^[a-f0-9]{32}$/i.test(accessKeyId),
    R2_SECRET_ACCESS_KEY: /^[a-f0-9]{64}$/i.test(secretAccessKey),
    R2_BUCKET_NAME: /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket),
    R2_PUBLIC_URL: publicUrl?.protocol === "https:" && !publicUrl.username &&
      !publicUrl.password && !publicUrl.search && !publicUrl.hash &&
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(publicUrl.hostname) &&
      !/\.r2(?:\.[a-z0-9-]+)?\.cloudflarestorage\.com$/i.test(publicUrl.hostname),
  };
  const invalid = Object.entries(checks).filter(([, valid]) => !valid).map(([name]) => name);

  if (invalid.length || !publicUrl) {
    console.warn("[Storage] R2 is unavailable. Check:", invalid.join(", "));
    cachedR2 = null;
    return cachedR2;
  }

  cachedR2 = createR2Adapter({
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    publicUrl: publicUrl.href.replace(/\/+$/, ""),
  });
  return cachedR2;
}

export function getStorageAdapter(): StorageAdapter | null {
  return getR2Adapter() ?? getSupabaseAdapter();
}

export type StorageProvider = "r2" | "supabase";

export async function uploadWithFallback(
  params: UploadParams,
  beforeWrite?: (provider: StorageProvider, url: string) => Promise<void>,
) {
  const r2 = getR2Adapter();
  if (r2) {
    await beforeWrite?.("r2", r2.publicUrl(params.key));
    try {
      return await r2.upload(params);
    } catch (error) {
      if (error instanceof UnconfirmedUploadError) throw error;
      console.warn("[Storage] R2 upload failed. Trying Supabase Storage.");
    }
  }

  const supabase = getSupabaseAdapter();
  if (!supabase) throw new UploadStorageError("configuration");
  await beforeWrite?.("supabase", supabase.publicUrl(params.key));
  return supabase.upload(params);
}

export async function deleteTrackedUpload(provider: StorageProvider, key: string, publicUrl: string) {
  const adapter = provider === "r2" ? getR2Adapter() : getSupabaseAdapter();
  if (!adapter || adapter.publicUrl(key) !== publicUrl) {
    throw new Error("Recorded storage destination is unavailable");
  }
  await adapter.delete(key);
}

export async function uploadFile(
  key: string,
  body: Buffer | Blob | string,
  contentType: string,
): Promise<string | null> {
  const adapter = getStorageAdapter();
  if (!adapter) return null;
  const result = await adapter.upload({ key, body, contentType });
  return result.url;
}

// Posts created before the upload flow stored bare object keys in mediaUrls;
// resolve them to the active backend's public URL so next/image can render them.
export function normalizeMediaUrl(value: string): string {
  if (/^https?:\/\//i.test(value)) return value;
  const adapter = getStorageAdapter();
  return adapter ? adapter.publicUrl(value) : value;
}

// BATCH1_APPLIED
