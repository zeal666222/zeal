# ZEAL Document Extractor Service (`apps/doc-extractor`)

Standalone zero-dependency Node.js HTTP service matching `apps/chat-worker/src/extractor-client.ts`.

## Local Startup

```powershell
$env:PORT = "8790"
$env:DOCUMENT_EXTRACTOR_TOKEN = "change-me-local-token"
node apps/doc-extractor/server.mjs
```

## Endpoints

- `GET /health` → `{ "ok": true, "service": "doc-extractor" }`
- `POST /extract` (`multipart/form-data`: `file`, `mimeType`, `maxChars`) → `{ "text": "...", "truncated": false }`

## Worker Configuration

Set in `apps/chat-worker/.dev.vars` (local only, never commit):

```ini
DOCUMENT_EXTRACTOR_URL=http://127.0.0.1:8790/extract
DOCUMENT_EXTRACTOR_TOKEN=change-me-local-token
CF_AI_VISION_MODEL=@cf/meta/llama-3.2-11b-vision-instruct
```
