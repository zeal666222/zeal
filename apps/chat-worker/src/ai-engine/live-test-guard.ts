import type { Env } from "../env";
import type { AIMessage } from "./types";

/** Hard ceilings: configuration can lower these, never raise them. */
export const LIVE_TEST_HARD_LIMITS = { requestsPerDay: 100, tokensPerDay: 100_000, outputTokens: 600, approvalDays: 7 } as const;
const DEFAULTS = { requestsPerDay: 25, tokensPerDay: 25_000, outputTokens: 400 } as const;

export const isLiveTest = (env: Pick<Env, "ENVIRONMENT">) => env.ENVIRONMENT === "live-test";

const bounded = (value: string | undefined, fallback: number, hard: number) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, hard) : Math.min(fallback, hard);
};

export function liveTestLimits(env: Env) {
  return {
    requestsPerDay: bounded(env.AI_LIVE_TEST_MAX_REQUESTS_PER_DAY, DEFAULTS.requestsPerDay, LIVE_TEST_HARD_LIMITS.requestsPerDay),
    tokensPerDay: bounded(env.AI_LIVE_TEST_MAX_TOKENS_PER_DAY, DEFAULTS.tokensPerDay, LIVE_TEST_HARD_LIMITS.tokensPerDay),
    outputTokens: bounded(env.AI_LIVE_TEST_MAX_OUTPUT_TOKENS, DEFAULTS.outputTokens, LIVE_TEST_HARD_LIMITS.outputTokens),
  };
}

/** An approval is an explicit ISO expiry no more than seven days ahead. Missing or stale means no calls. */
export function liveTestApproved(env: Env, now = Date.now()) {
  const until = Date.parse(env.AI_LIVE_TEST_APPROVED_UNTIL ?? "");
  return Number.isFinite(until) && until > now && until - now <= LIVE_TEST_HARD_LIMITS.approvalDays * 86_400_000;
}

const estimateTokens = (messages: AIMessage[]) => Math.ceil(messages.reduce((total, message) =>
  total + (typeof message.content === "string" ? message.content.length : JSON.stringify(message.content).length), 0) / 4);

/**
 * Reserve one request and its worst-case tokens against today's durable budget before any
 * provider attempt. Returns the output-token ceiling to use, or null to refuse the call.
 */
export async function admitLiveTestCall(env: Env, messages: AIMessage[], requestedMaxTokens: number | undefined, now = Date.now()) {
  if (!liveTestApproved(env, now)) return null;
  const limits = liveTestLimits(env);
  const maxTokens = Math.min(requestedMaxTokens ?? limits.outputTokens, limits.outputTokens);
  const reserve = estimateTokens(messages) + maxTokens;
  if (reserve > limits.tokensPerDay) return null;
  const day = new Date(now).toISOString().slice(0, 10);
  try {
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS live_test_usage (
      day TEXT PRIMARY KEY, requests INTEGER NOT NULL, tokens INTEGER NOT NULL)`).run();
    const row = await env.DB.prepare(`
      INSERT INTO live_test_usage (day, requests, tokens) VALUES (?1, 1, ?2)
      ON CONFLICT(day) DO UPDATE SET requests = requests + 1, tokens = tokens + excluded.tokens
        WHERE requests + 1 <= ?3 AND tokens + excluded.tokens <= ?4
      RETURNING requests`).bind(day, reserve, limits.requestsPerDay, limits.tokensPerDay).first<{ requests: number }>();
    return row ? { maxTokens } : null;
  } catch {
    return null;
  }
}
