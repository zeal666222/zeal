// POC-1 · Workers AI REST transport. Loaded ONLY by `poc1.mjs --live` after the grant validates; a dry run never
// imports this file. Credentials come from the environment and are never logged, stored or written to results.
// Every call reaches this function only through guard.call (model pin, budget, egress scan).
const realFetch = globalThis.fetch; // captured before the worker fixture disables network for the offline baseline

// Either a POC token (CLOUDFLARE_*) or the existing isolated live-test credential (CF_ACCOUNT_ID / CF_AI_TOKEN in the
// gitignored .env.live-test, loaded with `node --env-file=.env.live-test`), never both mixed.
export const credentials = (env = process.env) => env.CLOUDFLARE_API_TOKEN
  ? { accountId: env.CLOUDFLARE_ACCOUNT_ID, token: env.CLOUDFLARE_API_TOKEN, source: "CLOUDFLARE_*" }
  : { accountId: env.CF_ACCOUNT_ID, token: env.CF_AI_TOKEN, source: env.CF_AI_TOKEN ? "CF_* (.env.live-test)" : "none" };

export function restTransport({ accountId, token } = credentials()) {
  if (!/^[a-f0-9]{32}$/u.test(accountId ?? "") || !token) throw new Error("Workers AI account id and token must be set (values are not printed)");
  return async (model, params) => {
    const start = performance.now();
    const res = await realFetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`, {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(params),
    });
    const firstByteMs = performance.now() - start;
    if (!res.ok) throw new Error(`Workers AI HTTP ${res.status}`); // body not echoed: it may quote the request
    if (!params.stream) {
      const json = await res.json();
      return { text: json.result?.response ?? "", usage: json.result?.usage ?? null, firstByteMs };
    }
    // Streaming (production arm): pass the SSE body through to the worker, reading usage from a copy if present.
    const [toWorker, toMeter] = res.body.tee();
    const meter = (async () => {
      const text = await new Response(toMeter).text();
      let usage = null;
      for (const line of text.split("\n")) {
        const data = line.startsWith("data: ") ? line.slice(6) : "";
        if (data && data !== "[DONE]") try { usage = JSON.parse(data).usage ?? usage; } catch { /* partial frame */ }
      }
      return usage;
    })();
    return { body: toWorker, usage: meter, firstByteMs };
  };
}
