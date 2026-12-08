import { isAuthRetryableFetchError, type AuthError } from "@supabase/supabase-js";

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

  if (error?.status === 0 && isAuthRetryableFetchError(error)) {
    console.error("[auth] Sign-in could not reach Supabase Auth", { status: error.status });
    return { ok: false as const, code: "AUTH_CONNECTION_FAILED", error: "Could not connect to the sign-in service. Please try again shortly." };
  }

  if (error?.status && error.status >= 500) {
    console.error("[auth] Sign-in service returned an error", { status: error.status });
    return { ok: false as const, code: "AUTH_SERVICE_FAILED", error: "The sign-in service returned an error. Please try again shortly." };
  }

  if (!error) {
    console.error("[auth] Sign-in completed without a user or session");
    return { ok: false as const, code: "AUTH_SESSION_MISSING", error: "The sign-in service did not create a session. Please try signing in again." };
  }

  console.error("[auth] Password sign-in failed", { status: error.status });
  return { ok: false as const, code: "AUTH_UNAVAILABLE", error: "Sign-in is temporarily unavailable. Please try again." };
}

export function passwordRecoveryError(error: AuthError): string | null {
  if (error.code === "user_not_found" || error.code === "email_address_not_authorized") {
    return null;
  }
  if (error.status === 429) return "Too many requests. Please wait and try again.";
  return "We couldn't process your reset request. Please try again.";
}
