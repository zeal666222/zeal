// apps/web/app/api/upload/route.ts
// ═══════════════════════════════════════════════════════════════════════════════
// Accepts auth from either:
//   • Bearer token (admin proxy — enables admin chat image upload)
//   • Session cookie (direct web calls)
// ═══════════════════════════════════════════════════════════════════════════════

import { NextResponse } from "next/server";
import {requireUserAPI} from "@/lib/auth/api-guard";
import {withErrorHandler, AppError, ErrorCode} from "@/lib/errors";
import { UnconfirmedUploadError, UploadStorageError, uploadWithFallback } from "@/lib/storage";
import { registerPostDraftUpload } from "@/lib/storage/post-drafts";
import {randomUUID} from "crypto";

const ALLOWED_MIME = new Set([
  "application/pdf",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

function isAllowedMime(mime: string) {
  return mime.startsWith("image/") || ALLOWED_MIME.has(mime);
}

const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const STORAGE_ERRORS = {
  configuration: "Image storage is not configured correctly. Contact support if this continues.",
  write: "Storage could not save the file. Try again later.",
  delivery: "Storage could not make the image available. Try again later.",
};

function matchesAvatarFormat(mime: string, body: Buffer) {
  switch (mime) {
    case "image/jpeg":
      return body.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "image/png":
      return body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/webp":
      return body.toString("ascii", 0, 4) === "RIFF" &&
        body.toString("ascii", 8, 12) === "WEBP";
    default:
      return false;
  }
}

export const POST = withErrorHandler(async (req: Request) => {
  const guard = await requireUserAPI();
  if (!guard.ok) return guard.response;
  const { userId } = guard;

  const formData = await req.formData().catch(() => {
    throw new AppError("Invalid upload form", 400, ErrorCode.VALIDATION_INPUT);
  });
  const file = formData.get("file");
  const folder = formData.get("folder");
  const safeFolder = (typeof folder === "string"
    ? folder.replace(/[^a-zA-Z0-9_/-]/g, "").split("/").filter(Boolean).join("/")
    : "") || "uploads";
  const isAvatar = /^avatars(?:\/|$)/i.test(safeFolder);
  const isPost = safeFolder === "posts";
  if (/^posts\/drafts(?:\/|$)/i.test(safeFolder)) {
    throw new AppError("Invalid upload folder", 400, ErrorCode.VALIDATION_INPUT);
  }
  if (isAvatar && guard.apiKeyScopes) {
    throw new AppError("Sign in to upload an avatar", 403, ErrorCode.FORBIDDEN);
  }

  if (!file || !(file instanceof Blob)) {
    throw new AppError("No file provided", 400, ErrorCode.VALIDATION_INPUT);
  }

  const mime = file.type || "application/octet-stream";
  if (!isAllowedMime(mime)) {
    throw new AppError(`Unsupported file type: ${mime}`, 400, ErrorCode.VALIDATION_INPUT);
  }

  if (!file.size) {
    throw new AppError("File is empty", 400, ErrorCode.VALIDATION_INPUT);
  }
  if (file.size > MAX_SIZE_BYTES) {
    throw new AppError("File exceeds 5 MB limit", 413, ErrorCode.VALIDATION_INPUT);
  }

  const body = Buffer.from(await file.arrayBuffer());
  if (isAvatar && !matchesAvatarFormat(mime, body)) {
    throw new AppError("Avatars must be JPEG, PNG, or WebP images", 400, ErrorCode.VALIDATION_INPUT);
  }

  const extMap: Record<string, string> = {
    "application/pdf": "pdf",
    "text/plain": "txt",
    "application/msword": "doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  };
  const ext = extMap[mime] ?? (mime.split("/")[1] || "bin").replace(/[^a-z0-9]/g, "").slice(0, 8);
  const key = `${isAvatar ? "avatars" : isPost ? "posts/drafts" : safeFolder}/${userId}/${randomUUID()}.${ext}`;

  const result = await uploadWithFallback({
    key,
    body,
    contentType: mime,
    metadata: { uploadedBy: userId },
  }, isPost ? (provider, url) => registerPostDraftUpload(userId, key, provider, url) : undefined).catch((error) => {
    throw new AppError(
      error instanceof UnconfirmedUploadError
        ? "Storage could not confirm the upload. Please check before retrying."
        : error instanceof UploadStorageError
          ? STORAGE_ERRORS[error.reason]
          : "The upload could not be completed. Try again later.",
      503,
      ErrorCode.CONFIG_ERROR,
    );
  });

  return NextResponse.json({
    url: result.url,
    key: result.key,
    size: file.size,
    mime,
  });
});
