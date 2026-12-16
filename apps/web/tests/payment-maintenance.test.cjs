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
