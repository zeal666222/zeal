const assert = require("node:assert/strict");
const { test } = require("node:test");
const path = require("node:path");
const jitiFactory = require("jiti");

const jiti = jitiFactory(__filename, {
  alias: {
    "@/": path.resolve(__dirname, "..") + "/",
  },
});

const {
  isPaymentMaintenance,
  paymentMaintenanceResponse,
} = jiti("../lib/config/payment-maintenance.ts");

test("PAYMENT_MAINTENANCE switch toggles maintenance mode", async () => {
  const prev = process.env.PAYMENT_MAINTENANCE;
  try {
    delete process.env.PAYMENT_MAINTENANCE;
    assert.equal(isPaymentMaintenance(), false);

    process.env.PAYMENT_MAINTENANCE = "false";
    assert.equal(isPaymentMaintenance(), false);

    process.env.PAYMENT_MAINTENANCE = "true";
    assert.equal(isPaymentMaintenance(), true);

    process.env.PAYMENT_MAINTENANCE = " TRUE ";
    assert.equal(isPaymentMaintenance(), true);

    const res = paymentMaintenanceResponse();
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.equal(body.code, "PAYMENT_MAINTENANCE");
  } finally {
    if (prev === undefined) delete process.env.PAYMENT_MAINTENANCE;
    else process.env.PAYMENT_MAINTENANCE = prev;
  }
});

test("decideBooking blocks CONFIRM and CANCEL during maintenance without calling rpc", async () => {
  const prev = process.env.PAYMENT_MAINTENANCE;
  process.env.PAYMENT_MAINTENANCE = "true";
  try {
    const { decideBooking } = jiti("../lib/booking/decision.ts");
    let rpcCalled = false;
    const fakeAdmin = {
      rpc: async () => {
        rpcCalled = true;
        return { data: { success: true }, error: null };
      },
    };

    const confirmRes = await decideBooking(fakeAdmin, {
      id: "booking-1",
      actorId: "user-1",
      action: "CONFIRM",
    });
    assert.equal(confirmRes.status, 503);
    assert.equal((await confirmRes.json()).code, "PAYMENT_MAINTENANCE");

    const cancelRes = await decideBooking(fakeAdmin, {
      id: "booking-1",
      actorId: "user-1",
      action: "CANCEL",
    });
    assert.equal(cancelRes.status, 503);
    assert.equal((await cancelRes.json()).code, "PAYMENT_MAINTENANCE");
    assert.equal(rpcCalled, false);
  } finally {
    if (prev === undefined) delete process.env.PAYMENT_MAINTENANCE;
    else process.env.PAYMENT_MAINTENANCE = prev;
  }
});

test("startSession blocks paid sessions during maintenance while preserving free AI chat", async () => {
  const prev = process.env.PAYMENT_MAINTENANCE;
  process.env.PAYMENT_MAINTENANCE = "true";
  let currentRate = 25;
  let rpcCalled = false;

  const fakeAdmin = {
    from: (table) => {
      if (table === "AIConsultant") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { perMinuteRate: currentRate, isActive: true, isPaid: currentRate > 0 },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "CallSession") {
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({ data: { id: "free-session-1" }, error: null }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${table}`);
    },
    rpc: async () => {
      rpcCalled = true;
      return { data: { success: true }, error: null };
    },
  };

  const sessionJiti = jitiFactory(__filename, {
    alias: {
      "@/": path.resolve(__dirname, "..") + "/",
    },
  });

  // Stub @zeal/database/server and server-only in require cache for this test
  const dbPath = require.resolve("@zeal/database/server");
  const prevDb = require.cache[dbPath];
  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: { createAdminClient: () => fakeAdmin },
  };
  const serverOnlyPath = require.resolve("server-only");
  const prevServerOnly = require.cache[serverOnlyPath];
  require.cache[serverOnlyPath] = {
    id: serverOnlyPath,
    filename: serverOnlyPath,
    loaded: true,
    exports: {},
  };

  try {
    const { startSession } = sessionJiti("../lib/billing/session-service.ts");

    currentRate = 25;
    const paidRes = await startSession({ userId: "user-1", aiConsultantId: "ai-1" });
    assert.equal(paidRes.success, false);
    assert.equal(paidRes.code, "PAYMENT_MAINTENANCE");
    assert.equal(rpcCalled, false);

    currentRate = 0;
    const freeRes = await startSession({ userId: "user-1", aiConsultantId: "ai-1" });
    assert.equal(freeRes.success, true);
    assert.equal(freeRes.sessionId, "free-session-1");
    assert.equal(freeRes.rate, 0);
  } finally {
    if (prevDb) require.cache[dbPath] = prevDb;
    else delete require.cache[dbPath];
    if (prevServerOnly) require.cache[serverOnlyPath] = prevServerOnly;
    else delete require.cache[serverOnlyPath];
    if (prev === undefined) delete process.env.PAYMENT_MAINTENANCE;
    else process.env.PAYMENT_MAINTENANCE = prev;
  }
});
