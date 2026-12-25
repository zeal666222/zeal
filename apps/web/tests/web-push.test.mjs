import test from "node:test";
import assert from "node:assert/strict";
import {
  isVapidConfigured,
  sanitizePushPayload,
  isPermanentPushError,
  deliverPushNotifications,
} from "../lib/notifications/web-push.ts";

const withEnv = async (vars, fn) => {
  const prev = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
};

test("isVapidConfigured returns false when any key is missing", async () => {
  await withEnv(
    {
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: undefined,
      VAPID_PRIVATE_KEY: undefined,
      VAPID_SUBJECT: undefined,
    },
    () => {
      assert.equal(isVapidConfigured(), false);
    },
  );
  await withEnv(
    {
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: "pub",
      VAPID_PRIVATE_KEY: "priv",
      VAPID_SUBJECT: undefined,
    },
    () => {
      assert.equal(isVapidConfigured(), false);
    },
  );
});

test("sanitizePushPayload rejects external and protocol-relative URLs and truncates", () => {
  const external = sanitizePushPayload({
    title: "A".repeat(120),
    body: "B".repeat(300),
    url: "https://evil.example/phish",
    tag: "  custom-tag  ",
  });
  assert.equal(external.title.length, 80);
  assert.equal(external.body.length, 200);
  assert.equal(external.url, "/");
  assert.equal(external.tag, "custom-tag");

  const protoRel = sanitizePushPayload({ title: "Hi", body: "Msg", url: "//evil.example" });
  assert.equal(protoRel.url, "/");

  const safe = sanitizePushPayload({ title: "Hi", body: "Msg", url: "/admin/consultant/bookings" });
  assert.equal(safe.url, "/admin/consultant/bookings");
});

test("isPermanentPushError identifies 404 and 410 only", () => {
  assert.equal(isPermanentPushError(404), true);
  assert.equal(isPermanentPushError(410), true);
  assert.equal(isPermanentPushError(500), false);
  assert.equal(isPermanentPushError(429), false);
  assert.equal(isPermanentPushError(undefined), false);
});

test("deliverPushNotifications returns unconfigured when VAPID env vars are absent", async () => {
  await withEnv(
    {
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: undefined,
      VAPID_PRIVATE_KEY: undefined,
      VAPID_SUBJECT: undefined,
    },
    async () => {
      const res = await deliverPushNotifications(
        [{ endpoint: "https://push.example/1", p256dh: "k", auth: "a" }],
        { title: "Test", body: "Body" },
        async () => {},
      );
      assert.deepEqual(res, {
        configured: false,
        attempted: 0,
        delivered: 0,
        expiredEndpoints: [],
        failed: 0,
      });
    },
  );
});

test("deliverPushNotifications deduplicates endpoints, tracks 410 cleanup and 500 failure separately", async () => {
  await withEnv(
    {
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: "test-pub",
      VAPID_PRIVATE_KEY: "test-priv",
      VAPID_SUBJECT: "mailto:test@example.com",
    },
    async () => {
      const sent = [];
      const res = await deliverPushNotifications(
        [
          { endpoint: "https://push.example/ok", p256dh: "k1", auth: "a1" },
          { endpoint: "https://push.example/ok", p256dh: "k1", auth: "a1" },
          { endpoint: "https://push.example/gone", p256dh: "k2", auth: "a2" },
          { endpoint: "https://push.example/temp", p256dh: "k3", auth: "a3" },
        ],
        { title: "Booking", body: "Update", url: "/bookings" },
        async (sub) => {
          sent.push(sub.endpoint);
          if (sub.endpoint.endsWith("/gone")) {
            throw Object.assign(new Error("Gone"), { statusCode: 410 });
          }
          if (sub.endpoint.endsWith("/temp")) {
            throw Object.assign(new Error("Server error"), { statusCode: 500 });
          }
        },
      );
      assert.equal(sent.length, 3);
      assert.deepEqual(res, {
        configured: true,
        attempted: 3,
        delivered: 1,
        expiredEndpoints: ["https://push.example/gone"],
        failed: 1,
      });
    },
  );
});
