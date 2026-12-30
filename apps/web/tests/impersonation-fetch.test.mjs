import assert from "node:assert/strict";
import test from "node:test";
import { shouldAttachImpersonationHeader } from "../lib/auth/impersonation-fetch.ts";

const ORIGIN = "https://zealer.co.in";

test("excludes /api/admin and /api/auth endpoints (relative and absolute)", () => {
  assert.equal(shouldAttachImpersonationHeader("/api/admin", ORIGIN), false);
  assert.equal(shouldAttachImpersonationHeader("/api/admin/users?limit=20", ORIGIN), false);
  assert.equal(shouldAttachImpersonationHeader("/api/admin/impersonate", ORIGIN), false);
  assert.equal(shouldAttachImpersonationHeader("/api/admin/ai-consultants", ORIGIN), false);
  assert.equal(shouldAttachImpersonationHeader(`${ORIGIN}/api/admin/stats`, ORIGIN), false);
  assert.equal(shouldAttachImpersonationHeader("/api/auth", ORIGIN), false);
  assert.equal(shouldAttachImpersonationHeader("/api/auth/session", ORIGIN), false);
  assert.equal(shouldAttachImpersonationHeader(`${ORIGIN}/api/auth/logout`, ORIGIN), false);
});

test("excludes cross-origin and non-API requests", () => {
  assert.equal(shouldAttachImpersonationHeader("https://evil.example/api/users/me", ORIGIN), false);
  assert.equal(shouldAttachImpersonationHeader("https://evil.example/api/consultant-portal/dashboard", ORIGIN), false);
  assert.equal(shouldAttachImpersonationHeader("/admin/impersonate", ORIGIN), false);
  assert.equal(shouldAttachImpersonationHeader("/login", ORIGIN), false);
  assert.equal(shouldAttachImpersonationHeader("not-a-url", ORIGIN), false);
});

test("allows intended same-origin target-user and consultant API requests", () => {
  assert.equal(shouldAttachImpersonationHeader("/api/consultant-portal/dashboard", ORIGIN), true);
  assert.equal(shouldAttachImpersonationHeader("/api/consultant-portal/bookings?status=pending", ORIGIN), true);
  assert.equal(shouldAttachImpersonationHeader(`${ORIGIN}/api/bookings`, ORIGIN), true);
  assert.equal(shouldAttachImpersonationHeader("/api/chat/messages", ORIGIN), true);
  assert.equal(shouldAttachImpersonationHeader("/api/notifications", ORIGIN), true);
});

test("blocks sensitive delete, export, and wallet mutation endpoints during impersonation", () => {
  assert.equal(shouldAttachImpersonationHeader("/api/users/me/delete", "https://zeal.app"), false);
  assert.equal(shouldAttachImpersonationHeader("/api/users/me/export", "https://zeal.app"), false);
  assert.equal(shouldAttachImpersonationHeader("/api/wallet/topup", "https://zeal.app"), false);
  assert.equal(shouldAttachImpersonationHeader("/api/wallet/debit", "https://zeal.app"), false);
});
