// ═══════════════════════════════════════════════════════════════════════════════
// Phase 4E (Option A): Multimodal Image Understanding via Workers AI Vision
//
// Supported formats: image/png, image/jpeg, image/webp (max 5 MB).
// Reads bytes exclusively from private R2; never exposes public URLs.
// ═══════════════════════════════════════════════════════════════════════════════

export const DEFAULT_VISION_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";
export const MAX_VISION_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const SUPPORTED_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);

export interface VisionEnv {
  AI?: { run: (model: string, input: Record<string, unknown>) => Promise<unknown> };
  CF_AI_VISION_MODEL?: string;
}

export type VisionAnalysisResult =
  | { ok: true; description: string; model: string }
  | { ok: false; reason: "unsupported_format" | "too_large" | "not_configured" | "provider_error"; error: string };

export async function describeImageWithVision(
  env: VisionEnv,
  params: {
    mimeType: string;
    bytes: ArrayBuffer;
    prompt?: string;
  },
): Promise<VisionAnalysisResult> {
  const normalized = params.mimeType.split(";")[0]!.trim().toLowerCase();
  if (!SUPPORTED_IMAGE_MIMES.has(normalized)) {
    return {
      ok: false,
      reason: "unsupported_format",
      error: `Unsupported image format: ${normalized || "unknown"}`,
    };
  }
  if (params.bytes.byteLength === 0 || params.bytes.byteLength > MAX_VISION_IMAGE_BYTES) {
    return {
      ok: false,
      reason: "too_large",
      error: "Image must be non-empty and at most 5 MB.",
    };
  }
  if (!env.AI) {
    return {
      ok: false,
      reason: "not_configured",
      error: "Workers AI vision binding is not configured.",
    };
  }

  const model = env.CF_AI_VISION_MODEL?.trim() || DEFAULT_VISION_MODEL;
  const prompt =
    params.prompt?.trim() ||
    "Describe this image objectively and extract any clearly visible text.";

  try {
    const result = (await env.AI.run(model, {
      image: [...new Uint8Array(params.bytes)],
      prompt,
    })) as { description?: unknown; response?: unknown } | string;

    const text =
      typeof result === "string"
        ? result
        : typeof result?.description === "string"
          ? result.description
          : typeof result?.response === "string"
            ? result.response
            : "";

    if (!text.trim()) {
      return {
        ok: false,
        reason: "provider_error",
        error: "Vision model returned an empty description.",
      };
    }

    return { ok: true, description: text.trim().slice(0, 2000), model };
  } catch {
    return {
      ok: false,
      reason: "provider_error",
      error: "Vision model failed to analyze the image.",
    };
  }
}
