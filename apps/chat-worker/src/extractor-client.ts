// ═══════════════════════════════════════════════════════════════════════════════
// Phase 4E (Option A): External Document Extractor Client (PDF / DOCX / XLSX)
//
// Keeps heavy binary/ZIP parsing out of the Cloudflare Worker runtime.
// Requires optional env vars:
//   - DOCUMENT_EXTRACTOR_URL   (e.g., https://extractor.internal/extract)
//   - DOCUMENT_EXTRACTOR_TOKEN (optional Bearer secret)
// ═══════════════════════════════════════════════════════════════════════════════

import { MAX_EXTRACTED_CHARS_PER_FILE } from "./document-extraction";

export interface ExtractorEnv {
  DOCUMENT_EXTRACTOR_URL?: string;
  DOCUMENT_EXTRACTOR_TOKEN?: string;
}

export type ExternalExtractionResult =
  | { ok: true; text: string; truncated: boolean; pageCount?: number }
  | { ok: false; reason: "not_configured" | "timeout" | "upstream_error" | "malformed"; error: string };

export async function extractViaExternalService(
  env: ExtractorEnv,
  params: {
    mimeType: string;
    filename: string;
    bytes: ArrayBuffer;
    maxChars?: number;
  },
): Promise<ExternalExtractionResult> {
  const endpoint = env.DOCUMENT_EXTRACTOR_URL?.trim();
  if (!endpoint) {
    return {
      ok: false,
      reason: "not_configured",
      error: "External document extractor service is not configured (DOCUMENT_EXTRACTOR_URL).",
    };
  }

  const maxChars = params.maxChars ?? MAX_EXTRACTED_CHARS_PER_FILE;
  const form = new FormData();
  form.set(
    "file",
    new Blob([params.bytes], { type: params.mimeType }),
    params.filename,
  );
  form.set("mimeType", params.mimeType);
  form.set("maxChars", String(maxChars));

  const headers: Record<string, string> = {};
  if (env.DOCUMENT_EXTRACTOR_TOKEN) {
    headers.Authorization = `Bearer ${env.DOCUMENT_EXTRACTOR_TOKEN}`;
  }

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "TimeoutError";
    return {
      ok: false,
      reason: isTimeout ? "timeout" : "upstream_error",
      error: isTimeout
        ? "Document extraction timed out."
        : "Document extraction service is unreachable.",
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      reason: "upstream_error",
      error: `Document extraction failed (HTTP ${res.status}).`,
    };
  }

  let payload: { text?: unknown; truncated?: unknown; pageCount?: unknown } = {};
  try {
    payload = await res.json();
  } catch {
    return {
      ok: false,
      reason: "malformed",
      error: "Invalid response from document extraction service.",
    };
  }

  if (typeof payload.text !== "string") {
    return {
      ok: false,
      reason: "malformed",
      error: "Document extraction service returned no text.",
    };
  }

  const raw = payload.text.trim();
  const truncated = Boolean(payload.truncated) || raw.length > maxChars;
  return {
    ok: true,
    text: truncated ? `${raw.slice(0, maxChars)}\n[...truncated]` : raw,
    truncated,
    ...(typeof payload.pageCount === "number" ? { pageCount: payload.pageCount } : {}),
  };
}
