import assert from "node:assert/strict";
import { test } from "node:test";
import { AuthApiError, createClient } from "@supabase/supabase-js";
import { passwordSignInFailure } from "../lib/auth/password-errors.ts";

test("sign-in connection failure is distinguishable from rejected credentials", async (t) => {
  t.mock.method(console, "error", () => {});
  const supabase = createClient("http://127.0.0.1:54321", "test-key", {
    auth: { persistSession: false },
    global: {
      fetch: async () => {
        throw new TypeError("fetch failed");
      },
    },
  });
  const { data, error } = await supabase.auth.signInWithPassword({
    email: "test@example.invalid",
    password: "synthetic-test-password",
  });

  assert.equal(data.session, null);
  assert.equal(passwordSignInFailure(error).code, "AUTH_CONNECTION_FAILED");
  assert.equal(
    passwordSignInFailure(new AuthApiError("invalid credentials", 400, "invalid_credentials")).code,
    "INVALID_CREDENTIALS",
  );
});

test("sign-in distinguishes service errors, missing sessions, and rate limits", (t) => {
  t.mock.method(console, "error", () => {});
  assert.equal(passwordSignInFailure(new AuthApiError("unavailable", 503, undefined)).code, "AUTH_SERVICE_FAILED");
  assert.equal(passwordSignInFailure(null).code, "AUTH_SESSION_MISSING");
  assert.equal(passwordSignInFailure(new AuthApiError("rate limited", 429, undefined)).code, "RATE_LIMITED");
  assert.equal(
    passwordSignInFailure(new AuthApiError("unconfirmed", 400, "email_not_confirmed")).code,
    "EMAIL_NOT_CONFIRMED",
  );
});
