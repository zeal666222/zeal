const assert = require("node:assert/strict");
const { test } = require("node:test");
const path = require("node:path");
const { NextResponse } = require("next/server");
const jitiFactory = require("jiti");

let currentGuard = async () => ({
  ok: false,
  response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
});
const apiGuardPath = require.resolve(path.resolve(__dirname, "../lib/auth/api-guard.ts"));
require.cache[apiGuardPath] = {
  id: apiGuardPath,
  filename: apiGuardPath,
  loaded: true,
  exports: { requireUserAPI: (...args) => currentGuard(...args) },
};
const jiti = jitiFactory(__filename, {
  alias: { "@/": path.resolve(__dirname, "..") + "/" },
});
const { GET, PUT } = jiti("../app/api/consultant-portal/availability/route.ts");

function makeFakeAdmin({
  consultant = { id: "c-1", availability: {}, bufferMinutes: 10 },
  selectError = null,
  updateError = null,
} = {}) {
  return {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: consultant, error: selectError }),
        }),
      }),
      update: (patch) => ({
        eq: () => ({
          eq: () => ({
            select: () => ({
              single: async () => ({
                data: updateError ? null : { ...consultant, ...patch },
                error: updateError,
              }),
            }),
          }),
        }),
      }),
    }),
  };
}

test("availability GET and PUT reject unauthenticated (401) and non-consultant/impersonating (403)", async () => {
  currentGuard = async () => ({
    ok: false,
    response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
  });
  assert.equal((await GET()).status, 401);
  assert.equal((await PUT(new Request("http://localhost", { method: "PUT", body: "{}" }))).status, 401);

  currentGuard = async () => ({
    ok: true,
    userId: "u-1",
    role: "USER",
    isImpersonatingAI: false,
    admin: makeFakeAdmin(),
  });
  assert.equal((await GET()).status, 403);
  assert.equal((await PUT(new Request("http://localhost", { method: "PUT", body: "{}" }))).status, 403);
});

test("availability GET loads empty and configured schedules, and handles DB failure with 503", async () => {
  currentGuard = async () => ({
    ok: true,
    userId: "u-1",
    role: "CLIENT_ADMIN",
    isImpersonatingAI: false,
    admin: makeFakeAdmin({ consultant: { id: "c-1", availability: null, bufferMinutes: null } }),
  });
  const emptyRes = await GET();
  assert.equal(emptyRes.status, 200);
  assert.deepEqual(await emptyRes.json(), { availability: {}, bufferMinutes: 10 });

  const configured = { monday: [{ start: "09:00", end: "12:00" }, { start: "14:00", end: "17:00" }] };
  currentGuard = async () => ({
    ok: true,
    userId: "u-1",
    role: "CLIENT_ADMIN",
    isImpersonatingAI: false,
    admin: makeFakeAdmin({ consultant: { id: "c-1", availability: configured, bufferMinutes: 15 } }),
  });
  const okRes = await GET();
  assert.equal(okRes.status, 200);
  assert.deepEqual(await okRes.json(), { availability: configured, bufferMinutes: 15 });

  currentGuard = async () => ({
    ok: true,
    userId: "u-1",
    role: "CLIENT_ADMIN",
    isImpersonatingAI: false,
    admin: makeFakeAdmin({ selectError: { code: "42501", message: "permission denied" } }),
  });
  const errRes = await GET();
  assert.equal(errRes.status, 503);
  assert.equal((await errRes.json()).error, "Your schedule is temporarily unavailable.");
});

test("availability PUT saves valid slots/buffer and rejects invalid time ranges", async () => {
  currentGuard = async () => ({
    ok: true,
    userId: "u-1",
    role: "CLIENT_ADMIN",
    isImpersonatingAI: false,
    admin: makeFakeAdmin(),
  });

  const badRes = await PUT(
    new Request("http://localhost", {
      method: "PUT",
      body: JSON.stringify({ availability: { monday: [{ start: "12:00", end: "09:00" }] } }),
    }),
  );
  assert.equal(badRes.status, 400);

  const payload = {
    availability: { monday: [{ start: "09:00", end: "12:00" }, { start: "13:00", end: "16:00" }] },
    bufferMinutes: 20,
  };
  const goodRes = await PUT(
    new Request("http://localhost", { method: "PUT", body: JSON.stringify(payload) }),
  );
  assert.equal(goodRes.status, 200);
  const body = await goodRes.json();
  assert.deepEqual(body.availability, payload.availability);
  assert.equal(body.bufferMinutes, 20);
});
