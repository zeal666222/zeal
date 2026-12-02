import type { AuthError } from "@supabase/supabase-js";

export function passwordSignInFailure(error: AuthError | null) {
  if (error?.code === "invalid_credentials") {
    return { ok: false as const, code: "INVALID_CREDENTIALS", error: "Invalid email or password." };
  }
  if (error?.code === "email_not_confirmed") {
    return { ok: false as const, code: "EMAIL_NOT_CONFIRMED", error: "Confirm your email using the link in your inbox before signing in." };
  }
  if (error?.status === 429) {
    return { ok: false as const, code: "RATE_LIMITED", error: "Too many attempts. Please wait and try again." };
  }

  console.error("[auth] Password sign-in failed", { code: error?.code, status: error?.status });
  return { ok: false as const, code: "AUTH_UNAVAILABLE", error: "Sign-in is temporarily unavailable. Please try again." };
}

export function passwordRecoveryError(error: AuthError): string | null {
  if (error.code === "user_not_found" || error.code === "email_address_not_authorized") {
    return null;
  }
  if (error.status === 429) return "Too many requests. Please wait and try again.";
  return "We couldn't process your reset request. Please try again.";
}
