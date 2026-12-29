// ═══════════════════════════════════════════════════════════════════════════════
// ZEAL — Local Document Extractor Service (Phase 4E.2)
// Matches apps/chat-worker/src/extractor-client.ts contract:
//   - GET  /health   -> { ok: true, service: "doc-extractor" }
//   - POST /extract  -> multipart/form-data (file, mimeType, maxChars)
//                    -> { text, truncated, pageCount? }
//
// Security:
//   - Optional Bearer token auth via DOCUMENT_EXTRACTOR_TOKEN
//   - 10 MB max upload size
//   - File-signature validation (%PDF- / PK\x03\x04)
//   - Never logs document contents or secrets
//
// Note: Uses zero external npm dependencies. For full production PDF/DOCX/XLSX
// layout fidelity and OCR, plug in pdf-parse/mammoth/xlsx behind this same API.
// ═══════════════════════════════════════════════════════════════════════════════

import http from "node:http";
import zlib from "node:zlib";

const PORT = Number(process.env.PORT || 8790);
const TOKEN = (process.env.DOCUMENT_EXTRACTOR_TOKEN || "").trim();
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const DEFAULT_MAX_CHARS = 4000;

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function isAuthorized(req) {
  if (!TOKEN) return true;
  const auth = req.headers.authorization || "";
  return auth === `Bearer ${TOKEN}`;
}

function readBody(req, limitBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > limitBytes) {
        req.destroy();
        reject(new Error("payload_too_large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/**
 * Minimal multipart/form-data parser for `file`, `mimeType`, and `maxChars`.
 */
function parseMultipart(body, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType || "");
  if (!match) return null;
  const boundary = `--${match[1] || match[2]}`;
  const raw = body.toString("latin1");
  const parts = raw.split(boundary).slice(1, -1);

  const fields = {};
  let fileBuffer = null;
  let filename = "";

  for (const part of parts) {
    const sep = part.indexOf("\r\n\r\n");
    if (sep < 0) continue;
    const header = part.slice(0, sep);
    const contentLatin1 = part.slice(sep + 4).replace(/\r\n$/, "");
    const nameMatch = /name="([^"]+)"/i.exec(header);
    if (!nameMatch) continue;
    const name = nameMatch[1];
    if (name === "file") {
      const fnMatch = /filename="([^"]*)"/i.exec(header);
      filename = fnMatch ? fnMatch[1] : "upload";
      fileBuffer = Buffer.from(contentLatin1, "latin1");
    } else {
      fields[name] = Buffer.from(contentLatin1, "latin1").toString("utf8").trim();
    }
  }
  return { fileBuffer, filename, fields };
}

function stripXmlTags(xml) {
  return xml
    .replace(/<\/(w:p|w:tr|row|si)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractZipTextEntries(buf, matcher) {
  // Scan local file headers (PK\x03\x04) with strict decompressed limit (2 MB total).
  const MAX_DECOMPRESSED = 2 * 1024 * 1024;
  let offset = 0;
  let totalOut = 0;
  const texts = [];

  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const method = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const dataStart = offset + 30 + nameLen + extraLen;
    if (dataStart + compSize > buf.length) break;

    const entryName = buf.toString("utf8", offset + 30, offset + 30 + nameLen);
    if (matcher(entryName) && compSize > 0) {
      const slice = buf.subarray(dataStart, dataStart + compSize);
      let decoded = null;
      if (method === 0) {
        decoded = slice;
      } else if (method === 8) {
        try {
          decoded = zlib.inflateRawSync(slice, { maxOutputLength: MAX_DECOMPRESSED - totalOut });
        } catch {
          return { ok: false, error: "ZIP entry could not be inflated or exceeded safety limit." };
        }
      }
      if (decoded) {
        totalOut += decoded.length;
        if (totalOut > MAX_DECOMPRESSED) {
          return { ok: false, error: "Archive decompressed size exceeded safety limit." };
        }
        texts.push(stripXmlTags(decoded.toString("utf8")));
      }
    }
    offset = dataStart + compSize;
  }
  return { ok: true, text: texts.filter(Boolean).join("\n\n") };
}

function extractPdfBasic(buf) {
  const head = buf.subarray(0, 8).toString("latin1");
  if (!head.startsWith("%PDF-")) {
    return { ok: false, error: "Invalid PDF file signature." };
  }
  const raw = buf.toString("latin1");
  if (/\/Encrypt\b/.test(raw)) {
    return { ok: false, error: "Encrypted PDFs are not supported." };
  }
  // Extract literal PDF text strings inside parentheses from uncompressed streams.
  const chunks = [];
  const re = /\(([^()\\]{2,400})\)\s*Tj/g;
  let m;
  while ((m = re.exec(raw)) !== null && chunks.length < 500) {
    chunks.push(m[1].replace(/[^\x20-\x7E\n]/g, " ").trim());
  }
  const text = chunks.filter(Boolean).join(" ").trim();
  if (!text) {
    return {
      ok: false,
      error: "No selectable text found (image-only/scanned PDFs require OCR).",
    };
  }
  return { ok: true, text };
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    return json(res, 200, { ok: true, service: "doc-extractor" });
  }

  if (req.method !== "POST" || req.url !== "/extract") {
    return json(res, 404, { error: "Not found" });
  }

  if (!isAuthorized(req)) {
    return json(res, 401, { error: "Unauthorized" });
  }

  let body;
  try {
    body = await readBody(req, MAX_UPLOAD_BYTES + 256 * 1024);
  } catch {
    return json(res, 413, { error: "Payload too large (max 10 MB)." });
  }

  const parsed = parseMultipart(body, req.headers["content-type"]);
  if (!parsed || !parsed.fileBuffer || parsed.fileBuffer.length === 0) {
    return json(res, 400, { error: "Missing file upload." });
  }

  const mimeType = (parsed.fields.mimeType || "").toLowerCase();
  const maxChars = Math.min(
    Math.max(100, Number(parsed.fields.maxChars || DEFAULT_MAX_CHARS) || DEFAULT_MAX_CHARS),
    20_000,
  );
  const buf = parsed.fileBuffer;

  let result;
  if (mimeType === "application/pdf") {
    result = extractPdfBasic(buf);
  } else if (
    mimeType ===
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) {
      return json(res, 400, { error: "Invalid DOCX archive signature." });
    }
    result = extractZipTextEntries(buf, (name) => name === "word/document.xml");
  } else if (
    mimeType ===
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  ) {
    if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) {
      return json(res, 400, { error: "Invalid XLSX archive signature." });
    }
    result = extractZipTextEntries(
      buf,
      (name) => name === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/i.test(name),
    );
  } else {
    return json(res, 415, { error: `Unsupported mimeType: ${mimeType || "unknown"}` });
  }

  if (!result.ok) {
    return json(res, 422, { error: result.error });
  }

  const trimmed = result.text.trim();
  const truncated = trimmed.length > maxChars;
  return json(res, 200, {
    text: truncated ? trimmed.slice(0, maxChars) : trimmed,
    truncated,
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[doc-extractor] listening on http://127.0.0.1:${PORT}`);
});
