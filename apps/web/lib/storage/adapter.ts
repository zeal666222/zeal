// Storage service abstraction
export interface UploadParams {
  key: string;
  body: Buffer | Uint8Array | Blob | ReadableStream | string;
  contentType: string;
  metadata?: Record<string, string>;
}

export interface UploadResult {
  url: string;
  key: string;
}

export class UnconfirmedUploadError extends Error {}

export class UploadStorageError extends Error {
  constructor(readonly reason: "configuration" | "write" | "delivery") {
    super(`Upload storage failure: ${reason}`);
  }
}

export function parseStorageUrl(value: string | undefined): URL | null {
  try {
    return value ? new URL(value.trim()) : null;
  } catch {
    return null;
  }
}

export interface StorageAdapter {
  upload(params: UploadParams): Promise<UploadResult>;
  delete(key: string): Promise<void>;
  getSignedUrl(key: string, expiresIn?: number): Promise<string>;
  publicUrl(key: string): string;
}

// BATCH1_APPLIED
