import { createRemoteJWKSet, customFetch, decodeProtectedHeader, errors, jwtVerify, type JWTPayload as JosePayload } from "jose";

import type { Env, JWTPayload } from "./env";

const AUDIENCE = "authenticated";
const JWKS_CACHE_MS = 5 * 60 * 1000;
let jwksCache: { issuer: string; resolve: ReturnType<typeof createRemoteJWKSet> } | null = null;
class SigningKeyFetchError extends Error {}

function trustedIssuer(supabaseUrl: string | undefined): string | null {
  if (!supabaseUrl) return null;
  let url: URL;
  try { url = new URL(supabaseUrl); } catch { return null; }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return url.href.replace(/\/+$/, "") + "/auth/v1";
}

function getJWKS(issuer: string) {
  if (jwksCache?.issuer !== issuer) {
    jwksCache = {
      issuer,
      resolve: createRemoteJWKSet(new URL(issuer + "/.well-known/jwks.json"), {
        cacheMaxAge: JWKS_CACHE_MS,
        [customFetch]: async (url, options) => {
          const response = await fetch(url, options).catch(() => { throw new SigningKeyFetchError(); });
          if (response.status !== 200) throw new SigningKeyFetchError();
          return response;
        },
      }),
    };
  }
  return jwksCache.resolve;
}

function authenticatedPayload(payload: JosePayload): JWTPayload | null {
  const { sub, role, exp, iat, aud, nbf } = payload;
  if (typeof sub !== "string" || !sub.trim() || role !== AUDIENCE) return null;
  if (typeof exp !== "number" || !Number.isFinite(exp)) return null;
  if (typeof iat !== "number" || !Number.isFinite(iat) || iat > Date.now() / 1000 || exp <= iat) return null;
  if (nbf !== undefined && !Number.isFinite(nbf)) return null;
  if (Array.isArray(aud) && aud.some((entry) => typeof entry !== "string")) return null;
  return { sub, role, exp, iat, aud: typeof aud === "string" ? aud : undefined };
}

export async function validateJWT(env: Env, token: string): Promise<JWTPayload | null> {
  try {
    const issuer = trustedIssuer(env.SUPABASE_URL);
    if (!issuer) {
      recordAuth("invalid-issuer-config");
      return null;
    }

    // The header selects a permitted verifier. Verification uses only the
    // configured project and key material, never a URL or key from the token.
    const { alg } = decodeProtectedHeader(token);
    if (alg !== "HS256" && alg !== "ES256" && alg !== "RS256") {
      recordAuth("unsupported-alg");
      return null;
    }

    const options = {
      issuer,
      audience: AUDIENCE,
      algorithms: [alg],
      requiredClaims: ["sub", "role", "exp", "iat"],
    };
    let payload: JosePayload;
    if (alg === "HS256") {
      if (!env.SUPABASE_JWT_SECRET?.trim()) {
        recordAuth("hs256-skip-no-secret");
        return null;
      }
      const secret = new TextEncoder().encode(env.SUPABASE_JWT_SECRET);
      ({ payload } = await jwtVerify(token, secret, options));
    } else {
      ({ payload } = await jwtVerify(token, getJWKS(issuer), options));
    }

    const verified = authenticatedPayload(payload);
    recordAuth(verified ? (alg === "HS256" ? "hs256-ok" : "jwks-ok") : "invalid-claims");
    return verified;
  } catch (error) {
    // Never log JOSE error messages or payloads. Only emit fixed categories.
    let reason = "verification-failed";
    if (error instanceof errors.JWTClaimValidationFailed) {
      reason = error.claim === "iss" ? "issuer-mismatch"
        : error.claim === "aud" ? "audience-mismatch"
        : "claim-validation-failed";
    } else if (error instanceof errors.JWTExpired) {
      reason = "token-expired";
    } else if (error instanceof errors.JWKSNoMatchingKey) {
      reason = "signing-key-not-found";
    } else if (error instanceof SigningKeyFetchError || error instanceof errors.JWKSTimeout || error instanceof errors.JWKSInvalid) {
      reason = "jwks-error";
    } else if (error instanceof errors.JWSSignatureVerificationFailed) {
      reason = "signature-verification-failed";
    }
    recordAuth(reason);
    console.warn("[chat-auth] verification rejected", reason);
    return null;
  }
}

// Isolate-local counters so /api/health can show which verification path is
// firing. Values reset on cold start.
const authCounters: Record<string, number> = {};
function recordAuth(kind: string) {
  authCounters[kind] = (authCounters[kind] ?? 0) + 1;
}
export function authSnapshot(): Record<string, number> {
  return { ...authCounters };
}

export function extractBearer(req: Request): string | null {
  const auth = req.headers.get("authorization") ?? req.headers.get("Authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7);
  return null;
}

// ─── WebSocket room tickets ──────────────────────────────────────────────────
// A room's sockets are owned by a Durable Object, which cannot re-check the
// caller's Authorization header per message. So the fetch handler verifies the
// JWT once, mints a 30-second ticket binding {sub, conversationId}, and the DO
// redeems it before accepting the socket. A ticket for one room therefore
// cannot open another.
//
// The HMAC key is derived from SUPABASE_JWT_SECRET with a domain separator
// rather than reusing the signing key directly, so a leaked ticket key can't
// forge access tokens. No new secret for the operator to provision.

const TICKET_TTL_S = 30;

async function ticketKey(env: Env): Promise<CryptoKey | null> {
  if (!env.SUPABASE_JWT_SECRET) return null;
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.SUPABASE_JWT_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const derived = await crypto.subtle.sign("HMAC", material, new TextEncoder().encode("zeal-chat-room-ticket-v1"));
  return crypto.subtle.importKey("raw", derived, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

function b64url(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

async function sign(env: Env, payload: string): Promise<string | null> {
  const key = await ticketKey(env);
  if (!key) return null;
  return b64url(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
}

export interface RoomTicket {
  sub: string;
  conversationId: string;
  exp: number;
}

export async function mintRoomTicket(env: Env, sub: string, conversationId: string): Promise<string | null> {
  const exp = Math.floor(Date.now() / 1000) + TICKET_TTL_S;
  const payload = `${sub}|${conversationId}|${exp}`;
  const sig = await sign(env, payload);
  if (!sig) return null;
  return `${btoa(payload)}.${sig}`;
}

export async function verifyRoomTicket(env: Env, ticket: string): Promise<RoomTicket | null> {
  const dot = ticket.lastIndexOf(".");
  if (dot < 0) return null;
  try {
    const payload = atob(ticket.slice(0, dot));
    const expected = await sign(env, payload);
    if (!expected || !timingSafeEqual(ticket.slice(dot + 1), expected)) return null;
    const [sub, conversationId, expStr] = payload.split("|");
    const exp = Number(expStr);
    if (!sub || !conversationId || !Number.isFinite(exp)) return null;
    if (Date.now() / 1000 > exp) return null;
    return { sub, conversationId, exp };
  } catch {
    return null;
  }
}
