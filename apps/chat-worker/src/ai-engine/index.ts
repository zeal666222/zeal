import type { Env } from "../env";
import { admitLiveTestCall, isLiveTest } from "./live-test-guard";
import { LOCAL_MOCK_MODEL, mockAI } from "../../../../packages/local-ai/mock";
import { getGate } from "./concurrency-gate";
import { getLimiter } from "./token-bucket";
import { getBreaker } from "./circuit-breaker";
import { getCFModel, workersAiChatUrl, workersAiKey } from "./cloudflare-workers-ai";
import { contentToText, hasStructuredContent } from "./types";
import type { AIMessage, CallAIOptions, EngineEvent, EngineEventHandler, ProviderDef, ProviderName } from "./types";

function buildProviders(env: Env): Record<ProviderName, ProviderDef> {
  const ZHIPU_MODEL = "glm-4v-flash";
  const map: Record<ProviderName, ProviderDef> = {
    groqPro: {
      name: "groqPro", label: "Groq 70B",
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: () => env.GROQ_API_KEY,
      model: "llama-3.3-70b-versatile",
      maxConcurrent: 50, rpm: 30, tpm: 14_000, weight: 85,
    },
    groqFast: {
      name: "groqFast", label: "Groq 8B",
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: () => env.GROQ_API_KEY,
      model: "llama-3.1-8b-instant",
      maxConcurrent: 60, rpm: 30, tpm: 6_000, weight: 65,
    },
    zhipu: {
      name: "zhipu", label: "Zhipu GLM",
      url: "https://open.bigmodel.cn/api/paas/v4/chat/completions",
      key: () => env.ZHIPU_API_KEY,
      model: ZHIPU_MODEL,
      maxConcurrent: 10, rpm: 30, tpm: 15_000, weight: 40,
      supportsVision: ZHIPU_MODEL.includes("4v"),
    },
    cloudflareAi: {
      name: "cloudflareAi", label: "CF Llama 3.3 70B",
      url: workersAiChatUrl(env),
      key: () => workersAiKey(env),
      model: getCFModel(env),
      maxConcurrent: 40, rpm: 30, tpm: 20_000, weight: 90,
      supportsVision: getCFModel(env).includes("vision"),
    },
    cfBinding: {
      name: "cfBinding", label: "CF Workers AI (binding)",
      url: "binding://cf-ai",
      key: () => null,
      model: getCFModel(env),
      maxConcurrent: 200, rpm: 1000, tpm: 100_000, weight: 95,
      keyless: true,
      supportsVision: getCFModel(env).includes("vision"),
      callFn: env.AI ? async (opts) => {
        const messages = opts.messages.map((m) => ({
          role: m.role,
          content: typeof m.content === "string" ? m.content : m.content.map((p) => p.type === "text" ? p.text : "").join(""),
        }));
        const result = await env.AI.run(getCFModel(env) as any, {
          messages,
          temperature: opts.temperature ?? 0.7,
          max_tokens: opts.maxTokens ?? 1200,
          stream: opts.stream ?? false,
        });
        if (opts.stream && result instanceof ReadableStream) {
          return new Response(result, { headers: { "Content-Type": "text/event-stream" } });
        }
        const json = result as { response?: string };
        return new Response(JSON.stringify({ choices: [{ message: { content: json.response ?? "" } }] }), {
          headers: { "Content-Type": "application/json" },
        });
      } : undefined,
    },
  };
  return map;
}

const FALLBACK_CHAIN: ProviderName[] = ["cfBinding", "cloudflareAi", "groqPro", "groqFast", "zhipu"];
const TOTAL_WALL_MS = 45_000;

const TRANSIENT_BINDING_ERROR = /^\s*(?:AiError:\s*)?(?:3040|3043)\b|\bcapacity temporarily exceeded\b|^\s*(?:AiError:\s*)?internal server error\b/iu;
export function approvedChatProviders(env: Env): Array<ProviderName | "mock"> {
  if (env.AI_PROVIDER_MODE === "mock") return ["mock"];
  return approvedChain(env, buildProviders(env));
}

function approvedChain(env: Env, providers: Record<ProviderName, ProviderDef>): ProviderName[] {
  const approved = new Set(env.AI_CHAT_APPROVED_PROVIDERS?.split(",").map((entry) => entry.trim()));
  return FALLBACK_CHAIN.filter((key) =>
    approved.has(key + ":" + providers[key].model) && (key !== "cfBinding" || Boolean(providers[key].callFn)),
  );
}

export class AIUnavailableError extends Error {
  constructor(public readonly attempts: CallAIResult["attempts"], public readonly policyRejected = false) {
    super("No approved AI provider returned a response");
    this.name = "AIUnavailableError";
  }
}

function healthWeightedChain(chain: ProviderName[], providers: Record<ProviderName, ProviderDef>): ProviderName[] {
  return chain.sort((a, b) => {
    const ha = getBreaker(a).health();
    const hb = getBreaker(b).health();
    const tA = ha.successCount + ha.failureCount;
    const tB = hb.successCount + hb.failureCount;
    const rA = tA > 0 ? ha.successCount / tA : 1;
    const rB = tB > 0 ? hb.successCount / tB : 1;
    return providers[b].weight * rB - providers[a].weight * rA;
  });
}

function sleep(ms: number, signal?: AbortSignal) {
  signal?.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", abort, { once: true });
  });
}

function backoffMs(attempt: number, base = 500, cap = 16_000): number {
  const exp = Math.min(base * Math.pow(2, attempt), cap);
  return Math.max(150, Math.round(exp + exp * 0.3 * (Math.random() * 2 - 1)));
}

async function callProviderOnce(
  provider: ProviderDef,
  opts: CallAIOptions,
): Promise<Response> {
  if (provider.callFn) return provider.callFn(opts);

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (!provider.keyless) {
    const apiKey = provider.key();
    if (!apiKey) throw new Error(`missing API key for ${provider.name}`);
    headers["Authorization"] = `Bearer ${apiKey}`;
  }
  if (provider.extraHeaders) Object.assign(headers, provider.extraHeaders());

  const messages: AIMessage[] =
    provider.supportsVision || !hasStructuredContent(opts.messages)
      ? opts.messages
      : opts.messages.map((m) =>
          typeof m.content === "string" ? m : { role: m.role, content: contentToText(m.content) } as AIMessage,
        );

  const body: Record<string, unknown> = {
    model: provider.model, messages,
    temperature: opts.temperature ?? 0.7,
    max_tokens: opts.maxTokens ?? 1200,
  };
  if (opts.stream) body.stream = true;

  const timeout = AbortSignal.timeout(40_000);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  // workerd rejects the "error" redirect mode. "manual" returns the 3xx unfollowed; callAI treats it as a failure.
  return fetch(provider.url, {
    method: "POST",
    redirect: "manual",
    signal,
    headers,
    body: JSON.stringify(body),
  });
}

export interface CallAIResult {
  response: Response;
  provider: ProviderName | "mock";
  attempts: Array<{ provider: ProviderName; reason: string }>;
}

export async function callAI(
  env: Env,
  opts: CallAIOptions & { onEvent?: EngineEventHandler },
): Promise<CallAIResult> {
  if (env.AI_PROVIDER_MODE === "mock") {
    if (opts.authorizeAttempt && !(await opts.authorizeAttempt("mock", LOCAL_MOCK_MODEL))) {
      throw new AIUnavailableError([], true);
    }
    return mockAI(opts, env.AI_MOCK_SCENARIO);
  }

  const emit = opts.onEvent ?? (() => {});
  const providers = buildProviders(env);
  let chain = healthWeightedChain(approvedChain(env, providers), providers);
  let maxRetries = opts.maxRetriesPerProvider ?? 3;
  if (isLiveTest(env)) {
    // Live testing: approved window, durable daily request/token budget, one provider, no retries.
    const admitted = await admitLiveTestCall(env, opts.messages, opts.maxTokens);
    if (!admitted) throw new AIUnavailableError([], true);
    opts = { ...opts, maxTokens: admitted.maxTokens };
    chain = chain.slice(0, 1);
    maxRetries = 0;
  }
  const attempts: Array<{ provider: ProviderName; reason: string }> = [];
  const start = Date.now();
  const totalWallMs = opts.totalWallMs ?? TOTAL_WALL_MS;

  for (const key of chain) {
    opts.signal?.throwIfAborted();
    if (Date.now() - start > totalWallMs) {
      attempts.push({ provider: key, reason: "budget-exceeded" });
      break;
    }
    const provider = providers[key];
    const breaker = getBreaker(key);
    const gate = getGate(key, provider.maxConcurrent);
    const limiter = getLimiter(key, provider.rpm, provider.tpm);

    if (!breaker.isAvailable()) {
      emit({ type: "provider:circuit-open", provider: key, cooldownMs: 30_000 });
      attempts.push({ provider: key, reason: "circuit-open" });
      continue;
    }

    const limit = limiter.check(opts.messages, opts.maxTokens ?? 1200);
    if (!limit.ok) {
      attempts.push({ provider: key, reason: `rate-limited:${limit.reason}` });
      continue;
    }

    if (!provider.keyless && !provider.key()) {
      emit({ type: "provider:skip", provider: key, reason: "missing-api-key" });
      attempts.push({ provider: key, reason: "missing-api-key" });
      continue;
    }

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      opts.signal?.throwIfAborted();
      if (Date.now() - start > totalWallMs) break;
      let release: (() => void) | null = null;
      try { release = await gate.acquire(); } catch {
        attempts.push({ provider: key, reason: "gate-timeout" });
        break;
      }
      const t0 = Date.now();
      const backoff = (delay: number) => {
        release?.();
        release = null;
        emit({ type: "provider:retry", provider: key, attempt: attempt + 1, delayMs: delay });
        return sleep(delay, opts.signal);
      };
      try {
        opts.signal?.throwIfAborted();
        if (opts.authorizeAttempt && !(await opts.authorizeAttempt(key, provider.model))) {
          attempts.push({ provider: key, reason: "egress-denied" });
          throw new AIUnavailableError(attempts, true);
        }
        opts.signal?.throwIfAborted();
        emit({ type: "provider:attempt", provider: key, attempt });
        const res = await callProviderOnce(provider, opts);
        if (opts.signal?.aborted) {
          void res.body?.cancel().catch(() => {});
          opts.signal.throwIfAborted();
        }
        const latency = Date.now() - t0;
        if (res.ok) {
          breaker.recordSuccess(latency);
          emit({ type: "provider:success", provider: key, latencyMs: latency });
          return { response: res, provider: key, attempts };
        }
        void res.body?.cancel().catch(() => {});
        // These statuses may be policy refusals. Keep the content off all
        // other providers instead of treating the rejection as a retry hint.
        if ([400, 403, 422, 451].includes(res.status)) {
          attempts.push({ provider: key, reason: "request-rejected" });
          throw new AIUnavailableError(attempts, true);
        }
        if (res.status === 429) {
          breaker.recordFailure();
          limiter.refund();
          if (attempt < maxRetries) {
            const delay = Math.min(2_000, Number(res.headers.get("retry-after") ?? "0") * 1000 || backoffMs(attempt));
            await backoff(delay);
            continue;
          }
          attempts.push({ provider: key, reason: "429-exhausted" });
          break;
        }
        if (res.status >= 500) {
          breaker.recordFailure();
          limiter.refund();
          if (attempt < maxRetries) {
            await backoff(backoffMs(attempt));
            continue;
          }
          attempts.push({ provider: key, reason: `http-${res.status}` });
          break;
        }
        breaker.recordFailure();
        limiter.refund();
        attempts.push({ provider: key, reason: `http-${res.status}` });
        break;
      } catch (e: unknown) {
        opts.signal?.throwIfAborted();
        limiter.refund();
        if (e instanceof AIUnavailableError) throw e;
        // A binding exception has no verified transport status. It may be an
        // upstream policy rejection, so do not forward the same text again.
        // Workers AI capacity and internal errors say so explicitly ("3040: Capacity temporarily exceeded",
        // "3043: Internal server error"): those are retried like a 5xx, never reported as a policy refusal.
        const transient = e instanceof Error && TRANSIENT_BINDING_ERROR.test(e.message);
        if (provider.callFn && !transient && !(e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError"))) {
          attempts.push({ provider: key, reason: "binding-rejected" });
          throw new AIUnavailableError(attempts, true);
        }
        breaker.recordFailure();
        if (attempt < maxRetries) {
          await backoff(backoffMs(attempt));
          continue;
        }
        attempts.push({ provider: key, reason: e instanceof Error && (e.name === "AbortError" || e.name === "TimeoutError") ? "timeout" : "network" });
      } finally {
        if (release) release();
      }
    }
  }

  throw new AIUnavailableError(attempts);
}

export { allGateStats } from "./concurrency-gate";
export { allLimiterSnapshots } from "./token-bucket";
export { allBreakerHealth, resetAllBreakers } from "./circuit-breaker";
export type { AIMessage, AIContentPart, CallAIOptions, EngineEvent, EngineEventHandler } from "./types";
export { contentToText, hasStructuredContent } from "./types";
