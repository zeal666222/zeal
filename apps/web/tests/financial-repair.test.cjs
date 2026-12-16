const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { after, before, test } = require("node:test");
const { startBatchBPostgres, seedFinancialRepair } = require("./fixtures/batch-b-postgres.cjs");

const directory = process.env.ZEAL_BATCH_B_EMBEDDED_POSTGRES;
const isolated = { skip: !directory && "disposable PostgreSQL fixture required" };
const person = (n) => `00000000-0000-0000-0000-00000000000${n}`;
const guide = "10000000-0000-4000-8000-000000000002";
const buyer = person(1);
const q = (s) => `'${String(s).replaceAll("'", "''")}'`;
let db;
const sql = (statement) => db.sql(statement);
const rpc = async (name, ...args) =>
  JSON.parse(await sql(`SET ROLE service_role; SELECT public.${name}(${args.join(",")})`));
const credit = (user, amount, ref) => rpc("credit_funds_safe", q(user), amount, q("Fixture credit"), q(ref));
const hold = (user, amount, ref) => rpc("hold_in_escrow_safe", q(user), amount, q(ref), q("Fixture hold"));
const capture = (user, order, payment, amount = 2000) =>
  rpc("apply_verified_wallet_capture", q(user), q(order), q(payment), amount);
const wallet = (user) => sql(`SELECT balance, escrow, version FROM public."Wallet" WHERE "userId"=${q(user)}`);
const ledgerCount = (ref) => sql(`SELECT count(*) FROM public."Transaction" WHERE "referenceId"=${q(ref)}`);
const catalog = () => sql(`SELECT p.oid::regprocedure, md5(pg_get_functiondef(p.oid)), p.proacl
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND (p.proname LIKE 'human_chat_%'
    OR p.proname IN ('reserve_wallet_checkout','store_wallet_checkout')) ORDER BY 1`);

async function seedOrder(order, user, amount = 2000) {
  await sql(`INSERT INTO public."RazorpayPayment" ("orderId","userId",amount,currency,purpose,status)
    VALUES (${q(order)},${q(user)},${amount},'INR','wallet_topup','created')`);
}
function event(order, payment, amount = 2000) {
  return { payment: { entity: { id: payment, order_id: order, amount, currency: "INR", status: "captured" } } };
}
async function receipt(id, payload) {
  await sql(`INSERT INTO public."RazorpayWebhookEvent" (id,event,payload)
    VALUES (${q(id)},'payment.captured',${q(JSON.stringify(payload))}::jsonb)`);
}
const applyEvent = (id, payload) => rpc("apply_razorpay_event", q(id), q("payment.captured"), q(JSON.stringify(payload)));
const paymentState = (order) => sql(`SELECT status, "paymentId" FROM public."RazorpayPayment" WHERE "orderId"=${q(order)}`);
const processed = (id) => sql(`SELECT processed FROM public."RazorpayWebhookEvent" WHERE id=${q(id)}`);

if (directory) {
  before(async () => {
    db = await startBatchBPostgres(directory, seedFinancialRepair);
    const patch = readFileSync(resolve(__dirname, "../../../supabase/release/consultant-financial-repair.sql"), "utf8");
    assert.match(patch, /\bROLLBACK;\s*$/);
    const before = await catalog();
    await sql(patch);
    assert.equal(await sql("SELECT to_regprocedure('public.credit_funds_safe(text,double precision,text,text)') IS NULL"), "t");
    assert.equal(await sql(`SELECT count(*) FROM pg_attribute
      WHERE attrelid='public."Booking"'::regclass AND attname='checkoutReservedAt' AND NOT attisdropped`), "0");
    // Commit only this in-memory copy against the fixture created above.
    await sql(patch.replace(/\bROLLBACK;\s*$/, "COMMIT;"));
    assert.equal(await catalog(), before);
    assert.equal(await sql('SELECT NOT EXISTS (SELECT 1 FROM public."HumanChatBillingPolicy" WHERE enabled)'), "t");
  });
  after(() => db?.stop());
}

test("UUID ledger credits serialize creation, concurrent retries and collisions", isolated, async () => {
  const owner = person(3);
  await sql(`DELETE FROM public."Wallet" WHERE "userId"=${q(owner)}`);
  const results = await Promise.all([
    credit(owner, 25, "credit-concurrent"), credit(owner, 25, "credit-concurrent"),
    credit(owner, 5, "credit-distinct"),
  ]);
  assert.ok(results.every((result) => result.success));
  assert.equal(results.filter((result) => result.idempotent).length, 1);
  assert.equal(results[0].transactionId, results[1].transactionId);
  assert.equal(await wallet(owner), "30|0|2");
  assert.equal(await ledgerCount("credit-concurrent"), "1");
  assert.equal((await credit(buyer, 25, "credit-concurrent")).code, "REFERENCE_CONFLICT");
  assert.equal((await credit(owner, 20, "credit-concurrent")).code, "REFERENCE_CONFLICT");
  assert.equal(await wallet(owner), "30|0|2");
});

test("finite positive inputs, service-only grants and escrow insufficiency", isolated, async () => {
  const opening = await wallet(buyer);
  for (const amount of [0, -1, 0.001, "'NaN'", "'Infinity'", "'-Infinity'", "NULL"]) {
    assert.equal((await credit(buyer, amount, "invalid")).code, "INVALID_INPUT");
    assert.equal((await hold(buyer, amount, "invalid")).code, "INVALID_INPUT");
  }
  assert.equal((await credit(buyer, 1, "pay_forbidden")).code, "INVALID_INPUT");
  assert.equal((await hold(buyer, 1, `session-start:${buyer}:123`)).code, "LEGACY_PAID_START_DISABLED");
  assert.equal((await credit(buyer, 1, `session-start:${buyer}:123:rollback`)).code, "INVALID_INPUT");
  const denied = await hold(buyer, 999999, "insufficient");
  assert.equal(denied.code, "INSUFFICIENT_FUNDS");
  assert.equal(await wallet(buyer), opening);
  assert.equal(await ledgerCount("insufficient"), "0");
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(sql(`SET ROLE ${role}; SELECT public.credit_funds_safe(${q(buyer)},1,'x','y')`), /permission denied/);
    await assert.rejects(sql(`SET ROLE ${role}; SELECT public.apply_razorpay_event('x','y','{}')`), /permission denied/);
    await assert.rejects(sql(`SET ROLE ${role}; UPDATE public."Wallet" SET balance=0`), /permission denied/);
  }
  const ref = "retryable-escrow";
  const [first, retry] = await Promise.all([hold(buyer, 5, ref), hold(buyer, 5, ref)]);
  assert.ok(first.success && retry.success);
  assert.equal(first.transactionId, retry.transactionId);
  assert.equal(await ledgerCount(ref), "1");
  const openingAmounts = opening.split("|").map(Number);
  assert.deepEqual((await wallet(buyer)).split("|").map(Number),
    [openingAmounts[0] - 5, openingAmounts[1] + 5, openingAmounts[2] + 1]);
});

test("webhook and browser capture share replay and ownership checks", isolated, async () => {
  const order = "order_topup";
  const payment = "pay_topup";
  const payload = event(order, payment);
  await seedOrder(order, buyer);
  await receipt("evt-topup", payload);
  assert.equal((await capture(person(3), order, payment)).error, "order_mismatch");
  const results = await Promise.all([applyEvent("evt-topup", payload), applyEvent("evt-topup", payload),
    capture(buyer, order, payment)]);
  assert.ok(results.every((result) => result.success));
  assert.equal(results.filter((result) => result.skipped).length, 1);
  assert.equal(await ledgerCount(payment), "1");
  assert.equal(await paymentState(order), "captured|pay_topup");
  assert.equal(await processed("evt-topup"), "t");
  assert.equal((await applyEvent("evt-topup", event(order, "pay_other"))).error, "event_mismatch");
  assert.equal((await capture(buyer, order, "pay_other")).error, "order_mismatch");
  await seedOrder("order_reused", person(3));
  await assert.rejects(capture(person(3), "order_reused", payment), /duplicate key/);
  assert.equal(await paymentState("order_reused"), "created|");
  assert.equal(await ledgerCount(payment), "1");
});

test("booking checkout excludes concurrent overlaps and applies captured payment once", isolated, async () => {
  const start = new Date(Date.now() + 7 * 86400000).toISOString();
  const reserve = (user) => rpc("reserve_booking_checkout", q(user), q(guide), q(start), 30, q("video"), 1500, 0.1);
  const buyers = [buyer, person(3)];
  const reservations = await Promise.all(buyers.map(reserve));
  const winningIndex = reservations.findIndex((result) => result.state === "reserved");
  assert.notEqual(winningIndex, -1);
  assert.equal(reservations[1 - winningIndex].error, "slot_conflict");
  const purchaser = buyers[winningIndex];
  const { bookingId } = reservations[winningIndex];
  assert.equal((await reserve(purchaser)).error, "checkout_pending");
  const order = "order_booking";
  const record = (user, amount, orderId = order) =>
    rpc("record_booking_checkout", q(bookingId), q(user), q(orderId), amount, q("INR"));
  assert.equal((await record(buyers[1 - winningIndex], 1500)).error, "order_mismatch");
  assert.equal((await record(purchaser, 1501)).error, "order_mismatch");
  assert.equal((await record(purchaser, 1500)).success, true);
  assert.equal((await record(purchaser, 1500)).idempotent, true);
  assert.equal((await record(purchaser, 1500, "order_other")).error, "order_mismatch");
  assert.equal((await reserve(purchaser)).state, "ready");
  const decide = (actor, action) => rpc("booking_decision", q(bookingId), q(actor), q(action));
  assert.equal((await decide(person(7), "CONFIRM")).error, "not_found");
  assert.equal((await decide(purchaser, "CANCEL")).error, "cancellation_requires_review");
  assert.equal((await decide(purchaser, "CONFIRM")).error, "payment_required");
  const payload = event(order, "pay_booking", 1500);
  await receipt("evt-booking", payload);
  await receipt("evt-booking-redelivery", payload);
  const settled = await Promise.all([applyEvent("evt-booking", payload), applyEvent("evt-booking-redelivery", payload)]);
  assert.ok(settled.every((result) => result.success));
  assert.equal(await sql(`SELECT status,"paymentStatus","consultantEarning","platformFee" FROM public."Booking"
    WHERE id=${q(bookingId)}`), "CONFIRMED|captured|13.5|1.5");
  assert.equal(await ledgerCount("booking-earn:" + bookingId), "1");
  assert.equal(await sql(`SELECT "actorId" FROM public."Notification"
    WHERE "userId"=${q(purchaser)} AND message='Your booking is confirmed.'`), purchaser);
  await assert.rejects(sql(`SET ROLE authenticated; SET fixture.actor=${q(purchaser)};
    UPDATE public."Booking" SET "checkoutReservedAt"=NULL WHERE id=${q(bookingId)}`), /server decision/);
});

test("ledger errors roll back wallet, payment claim and processed marker", isolated, async () => {
  const opening = await wallet(buyer);
  await sql(`ALTER TABLE public."Transaction" ADD CHECK ("referenceId" NOT IN ('reject-ledger','pay_reject'))`);
  await assert.rejects(credit(buyer, 9, "reject-ledger"), /check constraint/);
  assert.equal(await wallet(buyer), opening);
  await seedOrder("order_reject", buyer);
  const payload = event("order_reject", "pay_reject");
  await receipt("evt-reject", payload);
  await assert.rejects(applyEvent("evt-reject", payload), /check constraint/);
  assert.equal(await wallet(buyer), opening);
  assert.equal(await paymentState("order_reject"), "created|");
  assert.equal(await ledgerCount("pay_reject"), "0");
  assert.equal(await processed("evt-reject"), "f");
});

test("a failed booking notification rolls back the earning and payment claim", isolated, async () => {
  const start = new Date(Date.now() + 8 * 86400000).toISOString();
  const { bookingId } = await rpc("reserve_booking_checkout", q(buyer), q(guide), q(start), 30, q("video"), 1500, 0.1);
  assert.ok(bookingId);
  const order = "order_latenotice";
  assert.equal((await rpc("record_booking_checkout", q(bookingId), q(buyer), q(order), 1500, q("INR"))).success, true);
  const payload = event(order, "pay_latenotice", 1500);
  await receipt("evt-latenotice", payload);
  const opening = await wallet(person(2));
  await sql(`ALTER TABLE public."Notification" ADD CONSTRAINT fixture_notice_failure
    CHECK (message <> 'Your booking is confirmed.') NOT VALID`);
  await assert.rejects(applyEvent("evt-latenotice", payload), /fixture_notice_failure/);
  assert.equal(await wallet(person(2)), opening);
  assert.equal(await ledgerCount("booking-earn:" + bookingId), "0");
  assert.equal(await paymentState(order), "created|");
  assert.equal(await processed("evt-latenotice"), "f");
  assert.equal(await sql(`SELECT status FROM public."Booking" WHERE id=${q(bookingId)}`), "PENDING_PAYMENT");
});
