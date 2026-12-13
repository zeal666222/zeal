import type { Env } from "./env";

/**
 * Local-mock and live-test configs declare RESOURCE_SCOPE. Such a Worker serves only when
 *  - every request comes from a loopback host, and
 *  - its D1 database carries the matching isolation marker, which no production database has.
 * Anything else fails closed (503), so a mistaken `--remote`, deploy or shared database id
 * cannot read or write production data.
 */
export const RESOURCE_SCOPES = ["local-mock", "live-test"] as const;
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);
let verified: string | undefined;

export function scopedConfig(env: Env) {
  // `in` checks avoid reading settings that are absent (production and test envs declare neither).
  return ("RESOURCE_SCOPE" in env && env.RESOURCE_SCOPE !== undefined)
    || ("ENVIRONMENT" in env && env.ENVIRONMENT === "live-test");
}

export async function resourceScopeAllows(env: Env, url: URL) {
  if (!scopedConfig(env)) return true;
  const scope = env.RESOURCE_SCOPE;
  if (!scope || !(RESOURCE_SCOPES as readonly string[]).includes(scope)) return false;
  if (scope === "live-test" && env.ENVIRONMENT !== "live-test") return false;
  if (scope === "local-mock" && (env.ENVIRONMENT !== "development" || env.AI_PROVIDER_MODE !== "mock")) return false;
  if (!LOOPBACK.has(url.hostname)) return false;
  if (verified === scope) return true;
  try {
    const row = await env.DB.prepare("SELECT scope FROM zeal_resource_scope WHERE scope = ?").bind(scope).first<{ scope: string }>();
    if (row?.scope !== scope) return false;
    verified = scope;
    return true;
  } catch {
    return false;
  }
}
