// apps/web/lib/storage/r2.ts
// Cloudflare R2 storage adapter — SigV4 signed requests (Web Crypto)
import { UnconfirmedUploadError, type StorageAdapter, type UploadParams, type UploadResult } from "./adapter";

interface R2Options {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicUrl: string;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
const enc = new TextEncoder();

/**
 * TS 5.9 + @types/node ≥20 made Uint8Array generic. crypto.subtle expects
 * BufferSource = ArrayBufferView<ArrayBuffer> | ArrayBuffer, but plain
 * Uint8Array is ArrayBufferView<ArrayBufferLike>. Cast after guaranteeing
 * the underlying buffer is a real ArrayBuffer.
 */
function toBufferSource(bytes: Uint8Array): BufferSource {
  if (bytes.buffer instanceof ArrayBuffer) {
    return bytes as unknown as BufferSource;
  }
  // Defensive: SharedArrayBuffer path — copy into a fresh ArrayBuffer
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy as unknown as BufferSource;
}

async function importHmacKey(raw: ArrayBuffer | Uint8Array): Promise<CryptoKey> {
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  return crypto.subtle.importKey(
    "raw",
    toBufferSource(bytes),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const cryptoKey = await importHmacKey(key);
  return crypto.subtle.sign("HMAC", cryptoKey, toBufferSource(enc.encode(data)));
}

async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === "string" ? enc.encode(data) : data;
  const hash = await crypto.subtle.digest("SHA-256", toBufferSource(bytes));
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function signRequest(opts: {
  method: string;
  url: URL;
  body: Uint8Array | string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  service?: string;
  headers?: Record<string, string>;
}): Promise<Record<string, string>> {
  const region = opts.region ?? "auto";
  const service = opts.service ?? "s3";
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);

  const bodyBytes = typeof opts.body === "string" ? enc.encode(opts.body) : opts.body;
  const payloadHash = await sha256Hex(bodyBytes);

  const headers: Record<string, string> = {
    host: opts.url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    ...(opts.headers ?? {}),
  };

  const sortedHeaderKeys = Object.keys(headers)
    .map((k) => k.toLowerCase())
    .sort();

  const canonicalHeaders = sortedHeaderKeys
    .map((k) => `${k}:${(headers[k] ?? headers[k.toLowerCase()] ?? "").trim()}\n`)
    .join("");

  const signedHeaders = sortedHeaderKeys.join(";");

  const canonicalRequest = [
    opts.method,
    opts.url.pathname,
    opts.url.search.slice(1),
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join("\n");

  const kDate = await hmac(enc.encode(`AWS4${opts.secretAccessKey}`), dateStamp);
  const kRegion = await hmac(kDate, region);
  const kService = await hmac(kRegion, service);
  const kSigning = await hmac(kService, "aws4_request");
  const signatureBytes = await hmac(kSigning, stringToSign);
  const signature = Array.from(new Uint8Array(signatureBytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const authorization = `AWS4-HMAC-SHA256 Credential=${opts.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return { ...headers, Authorization: authorization };
}

export function createR2Adapter(options: R2Options): StorageAdapter {
  const endpoint = `https://${options.accountId}.r2.cloudflarestorage.com`;
  const definitelyRejected = new Set([400, 401, 403, 404, 405, 413, 415, 422, 429]);
  const connectionFailures = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "UND_ERR_CONNECT_TIMEOUT"]);

  async function putObject(
    key: string,
    body: Uint8Array | string,
    contentType?: string,
    metadata?: Record<string, string>,
  ): Promise<Response> {
    const url = new URL(`${endpoint}/${options.bucket}/${key}`);
    const extraHeaders: Record<string, string> = { "if-none-match": "*" };
    if (contentType) extraHeaders["content-type"] = contentType;
    if (metadata) {
      for (const [k, v] of Object.entries(metadata)) {
        extraHeaders[`x-amz-meta-${k.toLowerCase()}`] = v;
      }
    }
    const signed = await signRequest({
      method: "PUT",
      url,
      body,
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      headers: extraHeaders,
    });
    return fetch(url.toString(), {
      method: "PUT",
      headers: signed,
      body: body as BodyInit,
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  }

  async function confirmUpload(key: string, writeId: string) {
    const url = new URL(`${endpoint}/${options.bucket}/${key}`);
    try {
      const headers = await signRequest({
        method: "HEAD",
        url,
        body: "",
        accessKeyId: options.accessKeyId,
        secretAccessKey: options.secretAccessKey,
      });
      const response = await fetch(url, {
        method: "HEAD", headers, redirect: "error", signal: AbortSignal.timeout(4000),
      });
      if (response.ok && response.headers.get("x-amz-meta-write-id") === writeId) return;
    } catch {
      // The original PUT may still commit after the connection is lost.
    }
    throw new UnconfirmedUploadError("R2 could not confirm the upload");
  }

  return {
    async upload(params: UploadParams): Promise<UploadResult> {
      let body: Uint8Array | string;
      if (params.body instanceof Uint8Array) {
        body = params.body;
      } else if (typeof params.body === "string") {
        body = params.body;
      } else if (params.body instanceof Blob) {
        body = new Uint8Array(await params.body.arrayBuffer());
      } else {
        throw new Error("[R2] Unsupported body type");
      }

      const writeId = crypto.randomUUID();
      let response: Response | undefined;
      try {
        response = await putObject(params.key, body, params.contentType, {
          ...params.metadata,
          "write-id": writeId,
        });
      } catch (error) {
        const code = (error as { cause?: { code?: string } })?.cause?.code;
        if (code && connectionFailures.has(code)) {
          console.warn("[Storage] R2 connection failed.", { code });
          throw new Error("R2 is unreachable");
        }
      }
      if (!response?.ok) {
        if (response && definitelyRejected.has(response.status)) {
          console.warn("[Storage] R2 rejected the upload.", { status: response.status });
          throw new Error(`R2 rejected the upload (HTTP ${response.status})`);
        }
        await confirmUpload(params.key, writeId);
      }
      const url = this.publicUrl(params.key);
      if (params.key.startsWith("avatars/") || params.key.startsWith("posts/")) {
        const publicRead = await fetch(url, {
          method: "HEAD", redirect: "error", signal: AbortSignal.timeout(4000),
        }).catch(() => null);
        const publicType = publicRead?.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
        if (!publicRead?.ok || publicType !== params.contentType) {
          console.warn("[Storage] R2 image URL failed verification.", { status: publicRead?.status });
          // A successful write with an unusable public URL must be removed
          // before allowing the same upload to be written to the fallback.
          try {
            await this.delete(params.key);
          } catch {
            throw new UnconfirmedUploadError("R2 could not confirm cleanup of the unreadable image");
          }
          throw new Error("R2 image is not publicly readable");
        }
      }
      return { url, key: params.key };
    },

    async delete(key: string): Promise<void> {
      const url = new URL(`${endpoint}/${options.bucket}/${key}`);
      const signed = await signRequest({
        method: "DELETE",
        url,
        body: "",
        accessKeyId: options.accessKeyId,
        secretAccessKey: options.secretAccessKey,
      });
      const res = await fetch(url.toString(), {
        method: "DELETE", headers: signed, redirect: "error", signal: AbortSignal.timeout(4000),
      });
      if (!res.ok && res.status !== 404) {
        throw new Error(`R2 delete failed (HTTP ${res.status})`);
      }
    },

    async getSignedUrl(key: string, _expiresIn = 3600): Promise<string> {
      return `${options.publicUrl}/${key}`;
    },

    publicUrl(key: string): string {
      return `${options.publicUrl}/${key}`;
    },
  };
}

// ═══════════════════════════════════════════════════════════════════════════════
// Cloudflare image optimization URL builder
// ═══════════════════════════════════════════════════════════════════════════════
// Two opt-in strategies, both falling back to the raw R2 public URL:
//   1. NEXT_PUBLIC_CF_IMAGE_RESIZE=1 → Cloudflare Image Resizing (transform)
//      served from the R2 public zone via `/cdn-cgi/image/<opts>/<key>`.
//      Requires the R2 public hostname to be a Cloudflare zone with the
//      Image Resizing product enabled.
//   2. NEXT_PUBLIC_CF_IMAGES_ACCOUNT_HASH → Cloudflare Images delivery
//      (`imagedelivery.net/<hash>/<key>/<namedVariant>`), using pre-created
//      named variants in the Cloudflare dashboard.
// When neither is set, returns the raw R2 object URL (no regression).

export type ImageVariant =
  | "avatar-sm"
  | "avatar-md"
  | "grid"
  | "detail"
  | "detail-2x";

// Image Resizing transform options (`/cdn-cgi/image/` syntax).
const VARIANT_MAP: Record<ImageVariant, string> = {
  "avatar-sm": "width=200,height=200,fit=cover,quality=85,format=auto",
  "avatar-md": "width=400,height=400,fit=cover,quality=85,format=auto",
  "grid":      "width=400,height=400,fit=cover,quality=80,format=auto",
  "detail":    "width=1080,quality=90,format=auto",
  "detail-2x": "width=2160,quality=85,format=auto",
};

// Named Cloudflare Images variants (must exist in the dashboard).
const CF_NAMED_VARIANT: Record<ImageVariant, string> = {
  "avatar-sm": "avatarSm",
  "avatar-md": "avatarMd",
  "grid":      "grid",
  "detail":    "detail",
  "detail-2x": "detail2x",
};

export function getImageUrl(
  key: string | null | undefined,
  variant: ImageVariant = "grid",
): string {
  if (!key) return "";
  if (key.startsWith("http://") || key.startsWith("https://")) return key;

  const normalizedKey = key.replace(/^\/+/, "");

  // Bundled public assets (seeded consultant images, static SVGs, etc.)
  // live in /public and should always resolve as local paths.
  const BUNDLED_PREFIXES = ["consultants/", "images/", "icons/"];
  if (BUNDLED_PREFIXES.some((p) => normalizedKey.startsWith(p))) {
    return `/${normalizedKey}`;
  }

  const r2Base = (process.env.R2_PUBLIC_URL ?? "").replace(/\/$/, "");
  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  const supabaseBucket = process.env.NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET ?? "Zeal";

  if (process.env.NEXT_PUBLIC_CF_IMAGE_RESIZE === "1" && r2Base) {
    return `${r2Base}/cdn-cgi/image/${VARIANT_MAP[variant]}/${normalizedKey}`;
  }

  const hash = process.env.NEXT_PUBLIC_CF_IMAGES_ACCOUNT_HASH;
  if (hash) {
    return `https://imagedelivery.net/${hash}/${normalizedKey}/${CF_NAMED_VARIANT[variant]}`;
  }

  if (r2Base) return `${r2Base}/${normalizedKey}`;
  if (supabaseUrl) return `${supabaseUrl}/storage/v1/object/public/${supabaseBucket}/${normalizedKey}`;

  return `/${normalizedKey}`;
}
