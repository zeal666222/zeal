import { createHash } from "node:crypto";
import reviewedPlan from "./plan.json" with { type: "json" };

export const origin = "https://zeal-ai-evaluation-dev.zeal666-app.workers.dev";
export const bindingId = "zeal-ai-evaluation-dev";
export const provider = "cfBinding";
export const model = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
export const plan = reviewedPlan;
export const maxInputBytes = 8192;
export const maxOutputTokens = 1200;
export const maxBodyBytes = maxInputBytes + 512;
export const positive = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0;
export const hash = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{64}$/u.test(s);
const reference = (s: unknown): s is string => typeof s === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,95}$/u.test(s);

function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return "{" + Object.keys(object).sort().map((key) => JSON.stringify(key) + ":" + canonical(object[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}
export const fingerprint = (value: unknown) => createHash("sha256").update(canonical(value)).digest("hex");
export const byteLength = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).byteLength;

type Pricing = {
  provider: string; model: string; reference: string; verifiedAt: string; expiresAt: string;
  inputMicrousdPerMillion: number; outputMicrousdPerMillion: number;
};
type Grant = {
  provider: string; model: string; syntheticOnly: boolean; planFingerprint: string; expiresAt: string;
  isolationFingerprint: string; approvalReference: string; retentionReference: string; pricingReference: string;
  dataReference: string; costReference: string; maxCalls: number; maxConcurrency: number; maxRetries: number;
  maxInputBytes: number; maxOutputTokens: number; maxInputTokensPerCall: number; timeoutMs: number;
  maxChargeMicrousdPerCall: number; maxTotalMicrousd: number; pricing: Pricing;
};
export type Approval = {
  release: string;
  publicationEnabled: false;
  verifiedIsolation: { account: string; bindingId: string; tier: string; attestation: string };
  grant: Grant;
  inputTokenEvidence: { reference: string; planFingerprint: string; model: string; upperBound: number };
};

export function validApproval(value: unknown, now = Date.now()): value is Approval {
  const a = value as Partial<Approval> | null;
  const g = a?.grant;
  const i = a?.verifiedIsolation;
  const t = a?.inputTokenEvidence;
  const p = g?.pricing;
  if (!a || !g || !i || !t || !p || !hash(a.release) || a.publicationEnabled !== false
    || ![i.account, i.attestation, g.approvalReference, g.retentionReference, g.pricingReference,
      g.dataReference, g.costReference, t.reference].every(reference)
    || i.tier !== "isolated-evaluation" || i.bindingId !== bindingId || g.isolationFingerprint !== fingerprint(i)
    || g.provider !== provider || g.model !== model || g.syntheticOnly !== true
    || g.planFingerprint !== plan.planFingerprint || !(Date.parse(g.expiresAt) > now)
    || g.maxCalls !== plan.turns.length || g.maxConcurrency !== 1 || g.maxRetries !== 0
    || g.maxInputBytes !== maxInputBytes || g.maxOutputTokens !== maxOutputTokens
    || !positive(g.timeoutMs) || g.timeoutMs > 25_000 || !positive(g.maxInputTokensPerCall)
    || t.model !== model || t.planFingerprint !== plan.planFingerprint
    || !positive(t.upperBound) || t.upperBound > g.maxInputTokensPerCall
    || !positive(g.maxChargeMicrousdPerCall) || !positive(g.maxTotalMicrousd)
    || g.maxChargeMicrousdPerCall > Math.floor(g.maxTotalMicrousd / g.maxCalls)
    || p.provider !== provider || p.model !== model || p.reference !== g.pricingReference
    || !(Date.parse(p.verifiedAt) <= now) || !(Date.parse(p.expiresAt) >= Date.parse(g.expiresAt))
    || !positive(p.inputMicrousdPerMillion) || !positive(p.outputMicrousdPerMillion)) return false;
  const price = g.maxInputTokensPerCall * p.inputMicrousdPerMillion + maxOutputTokens * p.outputMicrousdPerMillion;
  return Number.isSafeInteger(price) && Math.ceil(price / 1_000_000) <= g.maxChargeMicrousdPerCall;
}

export type Message = { role: "system" | "user" | "assistant"; content: string };
export function validTurn(index: number, messages: unknown): messages is Message[] {
  return Number.isInteger(index) && index >= 0 && index < plan.turns.length
    && Array.isArray(messages) && messages.length > 0 && byteLength(messages) <= maxInputBytes
    && messages.every((m) => m && Object.keys(m).length === 2 && typeof m.content === "string"
      && ["system", "user", "assistant"].includes(m.role))
    && fingerprint(messages) === plan.turns[index];
}

export function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
    if (signal.aborted) stop();
    operation.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

// Normalize the provider wire format while preserving the original data frames.
export function checkedStream(body: ReadableStream<Uint8Array>, signal: AbortSignal, limits: Grant,
  finish: (complete: boolean) => Promise<void>, emitFailureFrame = false): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
  const encoder = new TextEncoder();
  let buffer = "";
  let received = 0;
  let terminal = false;
  let doneFrame = false;
  let content = false;
  let ended = false;
  let cancelled = false;
  const close = async (complete: boolean) => {
    if (ended) return;
    ended = true;
    await finish(complete);
    if (!complete) void reader.cancel().catch(() => {});
  };
  return new ReadableStream({
    async pull(sink) {
      try {
        signal.throwIfAborted();
        const chunk = await abortable(reader.read(), signal);
        if (cancelled) return;
        received += chunk.value?.byteLength ?? 0;
        if (received > 262_144) throw new Error();
        buffer += chunk.done ? decoder.decode() + "\n" : decoder.decode(chunk.value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        const checked = [];
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith(":")) continue;
          if (!trimmed.startsWith("data:") || doneFrame) throw new Error();
          let payload = trimmed.slice(5).trim();
          if (payload === "[DONE]") {
            terminal = true;
            doneFrame = true;
          } else {
            const frame = JSON.parse(payload);
            if (!frame || typeof frame !== "object" || Array.isArray(frame) || frame.error) throw new Error();
            const choice = frame.choices?.[0];
            const text = frame.response ?? choice?.delta?.content;
            if (typeof text === "string" && text.length) {
              if (terminal) throw new Error();
              content = true;
            }
            if (choice?.finish_reason != null) {
              if (choice.finish_reason !== "stop") throw new Error();
              terminal = true;
              // The chat reader stops at finish_reason. Normalize to a single
              // terminal sentinel after EOF so later usage and errors are checked.
              delete choice.finish_reason;
              payload = JSON.stringify(frame);
            }
            if (frame.usage != null) {
              const { prompt_tokens: input, completion_tokens: output, total_tokens: total } = frame.usage;
              if (!Number.isSafeInteger(input) || input < 0 || input > limits.maxInputTokensPerCall
                || !Number.isSafeInteger(output) || output < 0 || output > limits.maxOutputTokens
                || (total != null && (!Number.isSafeInteger(total) || total !== input + output))) throw new Error();
            } else if (text == null && !Array.isArray(frame.choices) && !Object.hasOwn(frame, "response")
              && !Object.hasOwn(frame, "p")) throw new Error();
          }
          // Only expose the terminal marker after the entire provider stream is validated.
          if (payload !== "[DONE]") checked.push("data: " + payload + "\n\n");
        }
        if (chunk.done) {
          if (!terminal || !content) throw new Error();
          signal.throwIfAborted();
          await close(true);
          checked.push("data: [DONE]\n\n");
        }
        if (cancelled) return;
        if (checked.length) sink.enqueue(encoder.encode(checked.join("")));
        if (chunk.done) sink.close();
      } catch {
        if (cancelled) return;
        await close(false).catch(() => {});
        if (cancelled) return;
        if (emitFailureFrame) {
          sink.enqueue(encoder.encode('data: {"error":"Evaluation response rejected"}\n\n'));
          sink.close();
        } else {
          sink.error(signal.aborted ? signal.reason : new Error("Evaluation response rejected"));
        }
      }
    },
    cancel() { cancelled = true; return close(false); },
  });
}
