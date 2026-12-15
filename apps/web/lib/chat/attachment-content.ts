import { createHash } from "node:crypto";
import sharp from "sharp";
import { ATTACHMENT_BYTES, ATTACHMENT_MIMES } from "./attachment-types";

const imageFormats = {
  "image/png": ["png", /\.png$/i],
  "image/jpeg": ["jpeg", /\.jpe?g$/i],
  "image/webp": ["webp", /\.webp$/i],
} as const;

export function attachmentDigest(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function verifyAttachment(file: File) {
  if (file.size < 1 || file.size > ATTACHMENT_BYTES) throw new Error("Choose a file up to 4 MB.");
  const mime = file.type;
  const name = file.name.normalize("NFKC").replace(/[\p{C}/\\<>:"|?*]/gu, "_").trim();
  if (!name || name.length > 180 || !ATTACHMENT_MIMES.some((allowed) => allowed === mime)) {
    throw new Error("Use a PNG, JPEG, WebP, or TXT file with a name up to 180 characters.");
  }
  let bytes: Buffer = Buffer.from(await file.arrayBuffer());
  if (mime === "text/plain") {
    const content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!/\.txt$/i.test(name) || !content.trim() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(content)) {
      throw new Error("Choose a UTF-8 TXT file.");
    }
  } else {
    const [format, extension] = imageFormats[mime as keyof typeof imageFormats];
    const image = sharp(bytes, { failOn: "warning", limitInputPixels: 12_000_000 });
    const metadata = await image.metadata();
    if (metadata.format !== format || !extension.test(name) || (metadata.pages ?? 1) !== 1) {
      throw new Error("Choose a static image with the matching file extension.");
    }
    bytes = await image.autoOrient().toFormat(format).toBuffer();
  }
  if (bytes.length > ATTACHMENT_BYTES) throw new Error("The processed file exceeds 4 MB.");
  return { bytes, mime, name, size: bytes.length, digest: attachmentDigest(bytes) };
}
