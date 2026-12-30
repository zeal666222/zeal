// Which deployment a command talks to. Commands that sign in or send chat turns must name their target explicitly,
// and production is refused unless --allow-production is passed (only with the owner's written approval).
import { join } from "node:path";

export const PRODUCTION_HOSTS = new Set(["zealer.co.in", "www.zealer.co.in"]);
const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])$/;

export function resolveTarget({ base, allowProduction = false, command, recorded }) {
  const raw = base ?? recorded;
  if (!raw) {
    throw new Error(`${command} needs an explicit target: --base-url https://<staging-host> (or ZEAL_E2E_BASE_URL). ` +
      "There is no default, so a run can never reach production by accident.");
  }
  let url;
  try { url = new URL(raw); } catch { throw new Error(`--base-url is not a URL: ${raw}`); }
  const local = LOCAL.test(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) throw new Error(`--base-url must be https (or http on localhost): ${raw}`);
  if (url.pathname !== "/" || url.search || url.hash) throw new Error(`--base-url must be an origin only, without a path: ${raw}`);
  const production = PRODUCTION_HOSTS.has(url.hostname);
  if (production && !allowProduction) {
    throw new Error(`${command} refuses production (${url.origin}). Target staging with --base-url https://<staging-host>; ` +
      "pass --allow-production only with the owner's written approval.");
  }
  if (recorded && new URL(recorded).origin !== url.origin) {
    throw new Error(`This run was recorded against ${new URL(recorded).origin}; resume it against the same target, not ${url.origin}.`);
  }
  return { baseUrl: url.origin, production, local, host: url.host };
}

/** Saved sessions are kept per target: production keeps the original .auth/, every other host gets .auth/<host>/. */
export function authDirFor(target, root, override) {
  if (override) return override;
  return target?.production || !target ? root : join(root, target.host.replace(/[^A-Za-z0-9.-]/g, "_"));
}
