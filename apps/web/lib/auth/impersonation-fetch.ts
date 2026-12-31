// ═══════════════════════════════════════════════════════════════════════════════
// Impersonation-aware fetch wrapper
// ─────────────────────────────────────────────────────────────────────────────
// Wraps the native fetch() to automatically inject impersonation headers when
// an admin is impersonating a user. Reads non-authoritative state from localStorage.
// ═══════════════════════════════════════════════════════════════════════════════

interface ImpersonationState {
  targetUserId: string;
  targetName: string;
  targetType: "user" | "consultant" | "ai";
  expiresAt: string;
}

function getImpersonationHeader(): { key: string; value: string } | null {
  if (typeof window === "undefined") return null;
  
  try {
    const raw = localStorage.getItem("zeal-impersonate");
    if (!raw) return null;
    
    const parsed = JSON.parse(raw) as ImpersonationState;
    
    // Check expiry
    if (new Date(parsed.expiresAt).getTime() < Date.now()) {
      localStorage.removeItem("zeal-impersonate");
      return null;
    }
    
    // Return appropriate header based on target type
    if (parsed.targetType === "ai") {
      return { key: "X-Act-As-AI-Id", value: parsed.targetUserId };
    }
    return { key: "X-Act-As-User-Id", value: parsed.targetUserId };
  } catch {
    return null;
  }
}

let _originalFetch: typeof window.fetch | null = null;

export function shouldAttachImpersonationHeader(url: string, origin: string): boolean {
  let pathname: string;
  if (url.startsWith("/")) {
    pathname = url.split(/[?#]/, 1)[0] ?? "";
  } else {
    try {
      const parsed = new URL(url);
      if (parsed.origin !== origin) return false;
      pathname = parsed.pathname;
    } catch {
      return false;
    }
  }

  if (!pathname.startsWith("/api/")) return false;
  // Never inject target-user impersonation headers into admin or auth endpoints.
  // Admin APIs must run under the original authenticated administrator identity.
  if (pathname.startsWith("/api/admin/") || pathname === "/api/admin") return false;
  if (pathname.startsWith("/api/auth/") || pathname === "/api/auth") return false;
  // P0 Sensitive action blocking: never inject impersonation headers into
  // destructive account deletion, data export, or wallet funding/debit routes.
  if (pathname === "/api/users/me/delete" || pathname.startsWith("/api/users/me/delete/")) return false;
  if (pathname === "/api/users/me/export" || pathname.startsWith("/api/users/me/export/")) return false;
  if (pathname === "/api/wallet/topup" || pathname.startsWith("/api/wallet/topup/")) return false;
  if (pathname === "/api/wallet/debit" || pathname.startsWith("/api/wallet/debit/")) return false;

  return true;
}

function resolveRequestUrl(input: RequestInfo | URL): string {
  return typeof input === "string"
    ? input
    : input instanceof URL
      ? input.href
      : input.url;
}

export function impersonatedFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  if (init?.headers) {
    new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  }
  const url = resolveRequestUrl(input);
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  if (origin && shouldAttachImpersonationHeader(url, origin)) {
    const impersonationHeader = getImpersonationHeader();
    if (impersonationHeader) {
      headers.set(impersonationHeader.key, impersonationHeader.value);
    }
  }

  const base = _originalFetch ?? window.fetch;
  return base(input, { ...init, headers });
}

export function patchGlobalFetch(): void {
  if (typeof window === "undefined") return;
  if (_originalFetch) return;

  _originalFetch = window.fetch;

  window.fetch = function patchedFetch(
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    const url = resolveRequestUrl(input);

    if (shouldAttachImpersonationHeader(url, window.location.origin)) {
      return impersonatedFetch(input, init);
    }

    return _originalFetch!(input, init);
  };
}
