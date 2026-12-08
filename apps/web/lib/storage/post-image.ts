export const POST_IMAGE_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_BYTES = 5 * 1024 * 1024;
// Leave room for multipart framing under the hosting platform's default cap.
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export async function preparePostImage(file: File): Promise<File> {
  if (!POST_IMAGE_TYPES.includes(file.type)) throw new Error("Choose a JPEG, PNG, or WebP photo.");
  if (!file.size) throw new Error("The selected photo is empty.");
  if (file.size > MAX_FILE_BYTES) throw new Error("Choose a photo under 5 MB.");
  if (file.size <= MAX_UPLOAD_BYTES) return file;

  const bitmap = typeof createImageBitmap === "function"
    ? await createImageBitmap(file).catch(() => null)
    : null;
  if (!bitmap) throw new Error("This photo could not be prepared. Choose a smaller photo.");
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (context) {
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
      if (blob?.type === "image/webp" && blob.size > 0 && blob.size <= MAX_UPLOAD_BYTES) {
        return new File([blob], "post.webp", { type: blob.type });
      }
    }
    throw new Error("The photo is too large to upload. Choose a smaller photo.");
  } finally {
    bitmap.close();
  }
}
