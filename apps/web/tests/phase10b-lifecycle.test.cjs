const assert = require("node:assert/strict");
const { execFile } = require("node:child_process");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { promisify } = require("node:util");
const { createHmac } = require("node:crypto");
const { after, before, test } = require("node:test");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { transpileModule, ModuleKind, ScriptTarget, JsxEmit } = require("typescript");

const run = promisify(execFile);
const root = resolve(__dirname, "../../..");
const web = resolve(__dirname, "..");
const socket = process.env.ZEAL_BATCH_B_SOCKET;
const databaseName = process.env.ZEAL_BATCH_B_DATABASE ?? "postgres";
const socketPort = process.env.ZEAL_BATCH_B_PORT ?? "54398";
const embedded = process.env.ZEAL_BATCH_B_EMBEDDED_POSTGRES;
const local = { skip: !socket && !embedded && "requires the disposable Batch B PostgreSQL fixture" };
let nativeFixture;
if (embedded) {
  before(async () => {
    const { startBatchBPostgres } = require("./fixtures/batch-b-postgres.cjs");
    nativeFixture = await startBatchBPostgres(embedded);
  });
  after(() => nativeFixture?.stop());
}
const person = (n) => `00000000-0000-0000-0000-00000000000${n}`;
const guideId = "10000000-0000-4000-8000-000000000002";
const bookingId = (n) => `20000000-0000-4000-8000-00000000000${n}`;
const route = (path) => `app/api/${path}/route.ts`;
const quote = (value) => value == null ? "NULL" : `'${(typeof value === "object" ? JSON.stringify(value) : String(value)).replaceAll("'", "''")}'`;
const ident = (key) => `"${key.replaceAll('"', '""')}"`;
const sqlRole = (actor) => actor ? `SET ROLE authenticated; SET fixture.actor = ${quote(actor)};` : "";

async function sql(statement, prefix = "") {
  if (nativeFixture) return nativeFixture.sql(prefix + statement);
  assert.match(socket, /^\/tmp\/[a-zA-Z0-9/_-]+\/pg\/socket$/);
  assert.match(databaseName, /^(postgres|zeal_batch_b_[a-z0-9_]+)$/);
  assert.match(socketPort, /^5439[89]$/);
  const { stdout } = await run("/usr/bin/psql", [
    "-XqAt", "-h", socket, "-p", socketPort, "-d", databaseName, "-v", "ON_ERROR_STOP=1", "-c", prefix + statement,
  ], { env: { PATH: "/usr/bin:/bin", LANG: "C" } });
  return stdout.trim();
}

function fixture(actor, { provider = async () => assert.fail("unexpected provider lookup"), membershipFault = false, profileFault = false,
  createOrder = async () => assert.fail("unexpected provider order"), conflict = false, storeFault = false,
  availabilityFault = false, availabilityConsultant = null, availabilityBookings = [] } = {}) {
  const before = [];
  const broadcasts = [];
  const user = actor ? { id: actor, app_metadata: {} } : null;
  const outcome = async (fn) => {
    try { return { data: await fn(), error: null }; }
    catch (error) { return { data: null, error: { message: error.stderr ?? error.message } }; }
  };
  const read = async (query, prefix) => JSON.parse(await sql(query, prefix) || "null");

  function table(name, actorContext) {
    assert(["Booking", "CallSession", "Consultant", "User", "Message", "RazorpayPayment"].includes(name));
    const conditions = [];
    let values;
    let update;
    let columns = "";
    let max = 100;
    const query = {
      select(value) { columns = value; return query; },
      eq(key, val) { conditions.push(`${ident(key)} = ${quote(val)}`); return query; },
      in(key, vals) { conditions.push(`${ident(key)} IN (${vals.map(quote).join(",")})`); return query; },
      gte(key, val) { conditions.push(`${ident(key)} >= ${quote(val)}`); return query; },
      lt(key, val) { conditions.push(`${ident(key)} < ${quote(val)}`); return query; },
      order() { return query; },
      limit(size) { max = size; return query; },
      insert(value) { values = value; return query; },
      update(value) { update = value; return query; },
      single: () => list(false),
      maybeSingle: () => list(false),
      then: (accept, reject) => list(true).then(accept, reject),
    };
    function list(multiple) {
      let command;
      const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
      if (values) {
        command = `WITH changed AS (INSERT INTO public.${ident(name)} (${Object.keys(values).map(ident)})
          VALUES (${Object.values(values).map(quote)}) RETURNING *) SELECT to_jsonb(changed) FROM changed`;
      } else if (update) {
        command = `WITH changed AS (UPDATE public.${ident(name)}
          SET ${Object.entries(update).map(([k, v]) => `${ident(k)} = ${quote(v)}`)}${where} RETURNING *)
          SELECT to_jsonb(changed) FROM changed`;
      } else {
        const joined = name === "Consultant" && columns.includes("user:User")
          ? ` || jsonb_build_object('user',(SELECT to_jsonb(u) FROM public."User" u WHERE u.id = t."userId"))` : "";
        const select = `SELECT to_jsonb(t)${joined} AS row FROM
          (SELECT * FROM public.${ident(name)}${where} LIMIT ${max}) t`;
        command = multiple ? `SELECT coalesce(jsonb_agg(row),'[]') FROM (${select}) q` : select;
      }
      const withRole = name === "Message" || (name === "Consultant" && update) ? sqlRole(actorContext) : "";
      return outcome(() => read(command, withRole));
    }
    return query;
  }

  const auth = { getUser: async () => ({ data: { user } }) };
  const admin = {
    from: (name) => {
      if (name === "Consultant" && availabilityFault) {
        const query = {
          select: () => query,
          eq: () => query,
          maybeSingle: async () => ({ data: null, error: { code: "42501", message: "permission denied" } }),
        };
        return query;
      }
      if (name === "Consultant" && availabilityConsultant) {
        const conditions = [];
        const query = {
          select: () => query,
          eq: (key, value) => { conditions.push([key, value]); return query; },
          maybeSingle: async () => ({
            data: conditions.every(([key, value]) => availabilityConsultant[key] === value)
              ? availabilityConsultant
              : null,
            error: null,
          }),
        };
        return query;
      }
      if (name === "Booking" && availabilityConsultant) {
        const query = {
          select: () => query,
          eq: () => query,
          in: () => query,
          gte: () => query,
          lt: () => query,
          then: (accept, reject) => Promise.resolve({
            data: availabilityBookings,
            error: null,
          }).then(accept, reject),
        };
        return query;
      }
      return table(name, null);
    },
    auth: { admin: { getUserById: async (id) => outcome(async () => ({
      user: await read(`SELECT jsonb_build_object('id', id) FROM auth.users WHERE id = ${quote(id)}`),
    })) } },
    rpc(name, args) {
      before.push(name);
      if (name === "reserve_booking_checkout" && conflict) return { data: { error: "slot_conflict" } };
      if (name === "record_booking_checkout" && storeFault) return { error: { code: "fixture" } };
      if (name === "human_chat_send_with_attachments" && membershipFault) return { error: { message: "fixture network fault" } };
      assert(["booking_decision", "reserve_booking_checkout", "record_booking_checkout", "human_chat_send_with_attachments"].includes(name));
      const ordered = name === "human_chat_send_with_attachments" ? [
        args.p_room, args.p_actor, args.p_message, args.p_content, args.p_attachments, args.p_customer, args.p_accepted_rate_paise,
      ] : Object.values(args);
      const values = ordered.map((value) => Array.isArray(value)
        ? `ARRAY[${value.map(quote).join(",")}]::uuid[]` : quote(value));
      return outcome(() => read(`SELECT public.${name}(${values.join(",")})`, "SET ROLE service_role;"));
    },
  };
  const session = {
    auth,
    from: (name) => {
      if (availabilityConsultant && ["Consultant", "Booking"].includes(name)) {
        const denied = {
          select: () => denied,
          eq: () => denied,
          in: () => denied,
          gte: () => denied,
          lt: () => denied,
          maybeSingle: async () => ({ data: null, error: { code: "42501", message: "permission denied" } }),
          then: (accept, reject) => Promise.resolve({
            data: null,
            error: { code: "42501", message: "permission denied" },
          }).then(accept, reject),
        };
        return denied;
      }
      if (name === "Consultant" && profileFault) {
        return { select() { return this; }, eq() { return this; },
          maybeSingle: async () => ({ data: null, error: { code: "42703" } }) };
      }
      return table(name, actor);
    },
    rpc(name, args) {
      assert(["get_or_create_conversation", "human_chat_room_access", "user_is_in_conversation", "chat_read_history", "auto_start_chat_billing"].includes(name));
      before.push(name);
      if (name === "human_chat_room_access" && membershipFault) {
        return { data: null, error: { message: "fixture network fault" } };
      }
      const values = Object.values(args).map(quote);
      // The deployed history represented by this fixture returns a JSON envelope.
      if (name === "get_or_create_conversation") {
        values[0] += "::uuid";
        values[1] += "::uuid";
      }
      return outcome(() => read(`SELECT to_jsonb(public.${name}(${values.join(",")}))`, sqlRole(actor)));
    },
  };
  const database = {
    createAdminClient: () => admin, createServerClientFromCookies: async () => session,
    readVerifiedProfileRole: async () => "USER",
    evaluateConsultantProfile: sourceModule(resolve(root, "packages/database/src/server.ts"), () => ({})).evaluateConsultantProfile,
  };
  const stubs = {
    "next/server": { ...require("next/server"), after: (callback) => { void callback(); } },
    "@zeal/database/server": database,
    "@zeal/database/session": { getSession: async () => ({
      user, supabase: session, role: actor ? await sql(`SELECT role FROM public."User" WHERE id=${quote(actor)}`) : null,
    }) },
    "@/components/admin/consultant/AppShell": { AppShell: ({ children }) => children },
    "@/components/consultant/PresenceHeartbeat": { PresenceHeartbeat: () => null },
    "@/lib/auth/access-token": { resolveWorkerAuth: async () => ({ userId: actor, accessToken: null }) },
    "@/lib/auth": { getUserId: async () => actor },
    "@/lib/auth/api-guard": {
      requireUserAPI: async () => actor ? { ok: true, userId: actor, admin,
        role: await sql(`SELECT role FROM public."User" WHERE id=${quote(actor)}`) }
        : { ok: false, response: Response.json({}, { status: 401 }) },
    },
    "@/lib/chat/fetch-conversations": {},
    "@/lib/chat/worker": { isAiConversationId: (id) => id.startsWith("ai-") },
    "@/lib/realtime/server": { serverPublish: (...args) => broadcasts.push(args) },
    "@/lib/wallet/instamojo": { fetchPayment: provider, createRazorpayOrder: createOrder, getPublicKeyId: () => "fixture", hasRazorpayCredentials: () => true },
    "@/lib/config/platform-settings": { feeRate: () => 0.10, getPlatformSettings: () => ({}) },
    "@/lib/realtime/wallet": { publishWalletBalance: assert.fail },
    "./concurrency": {},
    "server-only": {},
    "next/link": ({ href, children }) => createElement("a", { href }, children),
    "next/navigation": {
      notFound: () => { throw new Error("fixture not found"); },
      redirect: (href) => { throw new Error(href); },
    },
  };
  const loadedModules = new Map();
  function load(file) {
    if (loadedModules.has(file)) return loadedModules.get(file);
    const dependencies = {
      "@/lib/errors": "lib/errors.ts",
      "../errors": "lib/errors.ts",
      "@/lib/infra/guards": "lib/infra/guards.ts",
      "@/lib/scheduling": "lib/scheduling/index.ts",
      "./internal": "lib/scheduling/internal.ts",
      "@/lib/chat/read-rpc": "lib/chat/read-rpc.ts",
      "@/lib/chat/maintenance": "lib/chat/maintenance.ts",
      "@/lib/chat/maintenance-legacy-billing": "lib/chat/maintenance-legacy-billing.ts",
      "./maintenance": "lib/chat/maintenance.ts",
      "@/lib/chat/attachment-storage": "lib/chat/attachment-storage.ts",
      "./attachment-types": "lib/chat/attachment-types.ts",
      "./attachment-content": "lib/chat/attachment-content.ts",
      "./human-messages": "lib/chat/human-messages.ts",
      "@/lib/chat/conversation-id": "lib/chat/conversation-id.ts",
      "@/lib/booking/decision": "lib/booking/decision.ts",
      "@/lib/billing/session-service": "lib/billing/session-service.ts",
      "@/lib/config/payment-maintenance": "lib/config/payment-maintenance.ts",
      "@/lib/services/consultant-presence": "lib/services/consultant-presence.ts",
      "./consultant-presence": "lib/services/consultant-presence.ts",
      "@/lib/services/human-directory-eligibility": "lib/services/human-directory-eligibility.ts",
      "./types": "lib/billing/types.ts",
      "./cancel/route": route("bookings/[id]/cancel"),
      "../../consultant/online/route": route("consultant/online"),
      "../../consultant-portal/availability/route": route("consultant-portal/availability"),
    };
    const loaded = sourceModule(resolve(web, file), (key) => {
      if (Object.hasOwn(dependencies, key)) return load(dependencies[key]);
      return Object.hasOwn(stubs, key) ? stubs[key] : require(key);
    });
    loadedModules.set(file, loaded);
    return loaded;
  }

  async function request(path, method = "GET", id, body) {
    const handler = load(route(path.split("?")[0]))[method];
    const req = new Request("http://fixture.invalid/api/" + path, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const res = await handler(req, { params: Promise.resolve({ id }) });
    return { status: res.status, body: await res.json() };
  }
  return { request, before, broadcasts, load };
}

function sourceModule(path, dependency, env = {}) {
  const loaded = { exports: {} };
  const { outputText } = transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, esModuleInterop: true, jsx: JsxEmit.ReactJSX },
  });
  new Function("require", "module", "exports", "process", outputText)(
    dependency, loaded, loaded.exports, { env },
  );
  return loaded.exports;
}

async function seedBooking(id, amount = 0, order = null) {
  await sql(`INSERT INTO public."Booking" (id,"userId","consultantId",amount,status,"razorpayOrderId","scheduledAt")
    VALUES (${quote(id)},${quote(person(1))},${quote(guideId)},${amount},${quote(order ? "PENDING_PAYMENT" : "PENDING")},${quote(order)},now())`);
  if (order) {
    await sql(`INSERT INTO public."RazorpayPayment" ("orderId","userId","referenceId",amount,purpose)
      VALUES (${quote(order)},${quote(person(1))},${quote(id)},${amount * 100},'booking_payment')`);
  }
}

test("verified identity and current profile must agree on staff privilege", () => {
  const { resolveProfileRole } = sourceModule(resolve(root, "packages/database/src/server.ts"), () => ({}));
  assert.equal(resolveProfileRole("SUPPORT", "SUPPORT"), "SUPPORT");
  assert.equal(resolveProfileRole("SUPER_ADMIN", undefined), "USER");
  assert.equal(resolveProfileRole("USER", "SUPER_ADMIN"), "USER");
  assert.equal(resolveProfileRole("SUPPORT", "SUPER_ADMIN"), "USER");
  assert.equal(resolveProfileRole("CLIENT_ADMIN", undefined), "CLIENT_ADMIN");
  assert.equal(resolveProfileRole("unknown", "ADMIN"), "USER");
});

test("checkout webhook reprocesses an uncompleted event and marks it only after success", async () => {
  let shouldFail = true;
  let completed = false;
  let attempts = 0;
  const admin = {
    from(table) {
      assert.equal(table, "RazorpayWebhookEvent");
      return { upsert: async () => ({}) };
    },
    rpc(name, args) {
      assert.equal(name, "apply_razorpay_event");
      assert.equal(args.p_event_id, "fixture-event-header");
      assert.equal(args.p_payload.payment.entity.order_id, "order_fixture");
      if (completed) return { data: { success: true, skipped: true } };
      attempts++;
      completed = !shouldFail;
      return { data: { success: completed } };
    },
  };
  const env = { RAZORPAY_WEBHOOK_SECRET: "synthetic-fixture-secret" };
  const { POST } = sourceModule(resolve(web, route("wallet/webhooks/instamojo")), (key) => {
    if (key === "@zeal/database/server") return { createAdminClient: () => admin };
    if (key === "@/lib/wallet/instamojo") return sourceModule(resolve(web, "lib/wallet/instamojo.ts"),
      (dep) => dep === "server-only" ? {} : require(dep), env);
    if (key === "@/lib/realtime/wallet") return { publishWalletBalance: assert.fail };
    if (key === "@/lib/config/payment-maintenance") return sourceModule(resolve(web, "lib/config/payment-maintenance.ts"), require, env);
    return require(key);
  }, env);
  const body = JSON.stringify({
    id: "fixture-event", event: "payment.captured", payload: {
      payment: { entity: { id: "pay_fixture", order_id: "order_fixture", status: "captured", currency: "INR", amount: 2000,
        notes: { userId: person(1), bookingId: bookingId(3), purpose: "booking_payment" } } },
    },
  });
  const sign = createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET).update(body).digest("hex");
  const request = () => new Request("http://fixture.invalid", {
    method: "POST", body, headers: { "x-razorpay-signature": sign, "x-razorpay-event-id": "fixture-event-header" },
  });
  assert.equal((await POST(request())).status, 503);
  assert.equal(completed, false);
  shouldFail = false;
  assert.equal((await POST(request())).status, 200);
  assert.equal(completed, true);
  assert.equal((await (await POST(request())).json()).skipped, true);
  assert.equal(attempts, 2);
});

test("booking and message lifecycle across user and astrologer routes", local, async () => {
  const user = fixture(person(1));
  const guide = fixture(person(2));
  const outsider = fixture(person(3));
  const anonymous = fixture(null);
  const pending = bookingId(1);
  const rejected = bookingId(2);

  assert.equal((await anonymous.request("bookings")).status, 401);
  await sql(`UPDATE public."User" SET "lastSeenAt" = now() WHERE id = ${quote(person(2))}`);
  const status = await user.request("consultants/[id]/status", "GET", guideId);
  assert.equal(status.body.is_online, true);
  assert.equal(status.body.userId, person(2));
  assert.equal(status.body.isAI, false);
  const availability = { monday: [{ start: "10:00", end: "11:00" }] };
  assert.equal((await guide.request("consultant/availability", "PUT", null, { availability })).status, 200);
  assert.deepEqual((await guide.request("consultant/availability")).body.availability, availability);
  assert.equal((await user.request("consultant/availability", "PUT", null, { availability })).status, 403);


  // Seed requests through a trusted fixture. The paid-order creation API is not exercised here.
  await seedBooking(pending);
  await seedBooking(rejected);
  assert.equal((await user.request("bookings")).body.bookings.find(({ id }) => id === pending).status, "PENDING");
  assert.equal((await guide.request("consultant/bookings")).body.bookings.find(({ id }) => id === pending).status, "PENDING");
  assert.equal((await outsider.request("bookings/[id]", "GET", pending)).status, 404);
  assert.equal((await user.request("bookings/[id]/confirm", "POST", pending)).status, 403);
  assert.equal((await outsider.request("bookings/[id]/confirm", "POST", pending)).status, 404);

  const decisions = await Promise.all([
    guide.request("bookings/[id]/confirm", "POST", pending),
    guide.request("bookings/[id]/confirm", "POST", pending),
  ]);
  assert(decisions.every(({ status }) => status === 200));
  assert.equal(decisions.filter(({ body }) => body.alreadyConfirmed).length, 1);
  assert.equal((await user.request("bookings/[id]", "GET", pending)).body.booking.status, "CONFIRMED");
  assert.equal((await guide.request("bookings/[id]/cancel", "POST", rejected)).status, 200);
  assert.equal((await guide.request("bookings/[id]", "DELETE", rejected)).body.alreadyCancelled, true);
  assert.equal((await guide.request("bookings/[id]/confirm", "POST", rejected)).status, 409);
  assert.equal((await user.request("bookings/[id]/cancel", "POST", pending)).status, 409);

  const raceId = bookingId(4);
  await seedBooking(raceId);
  const raced = await Promise.all([
    guide.request("bookings/[id]/confirm", "POST", raceId),
    user.request("bookings/[id]/cancel", "POST", raceId),
  ]);
  assert.deepEqual(raced.map(({ status }) => status).sort(), [200, 409]);


  const [first, second] = await Promise.all([
    user.request("chat/conversations", "POST", null, { partnerId: person(2) }),
    guide.request("chat/conversations", "POST", null, { partnerId: person(1) }),
  ]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  const room = first.body.conversationId;
  assert.equal(second.body.conversationId, room);
  assert.equal(await sql(`SELECT count(*) FROM public."ConversationParticipant" WHERE "conversationId"=${quote(room)}`), "2");
  assert.equal((await outsider.request("chat/[id]/messages", "POST", room, { content: "outside" })).status, 403);
  assert(!outsider.before.includes("auto_start_chat_billing"));
  assert.equal((await outsider.request("chat/[id]/messages", "GET", room)).status, 403);
  const fault = fixture(person(1), { membershipFault: true });
  assert.equal((await fault.request("chat/[id]/messages", "POST", room, { content: "retry" })).status, 503);
  assert(!fault.before.includes("auto_start_chat_billing"));
  await sql(`UPDATE public."Consultant" SET "chatRate"=0 WHERE "userId"=${quote(person(2))}`);
  assert.equal((await user.request("chat/[id]/messages", "POST", room, { content: "hello guide" })).status, 200);
  assert.equal((await guide.request("chat/[id]/messages", "POST", room, { content: "hello client" })).status, 200);
  assert.equal((await anonymous.request("chat/[id]/messages", "GET", room)).status, 401);
  const reconnect = fixture(person(1));
  const history = await reconnect.request("chat/[id]/messages", "GET", room);
  assert.deepEqual(history.body.messages.map((message) => message.content), ["hello guide", "hello client"]);
  assert.equal(await sql(`SELECT count(*) FROM realtime.fixture_events WHERE topic = ${quote(`room:${room}:messages`)}`), "2");

  const callPage = (account) => account.load("app/call/[id]/page.tsx").default({
    params: Promise.resolve({ id: pending }),
  });
  assert.match(renderToStaticMarkup(await callPage(user)), /Open chat/);
  await assert.rejects(callPage(outsider), /fixture not found/);
  await sql(`UPDATE public."Booking" SET "serviceType"='video',
    "meetingLink"='https://fixture.invalid/consultation' WHERE id=${quote(pending)}`);
  assert.match(renderToStaticMarkup(await callPage(guide)), /href="https:\/\/fixture.invalid\/consultation"/);
  await sql(`UPDATE public."Booking" SET "meetingLink"='http://fixture.invalid/consultation' WHERE id=${quote(pending)}`);
  assert.match(renderToStaticMarkup(await callPage(user)), /meeting link is pending/);

  const session = bookingId(9);
  await sql(`INSERT INTO public."CallSession" (id,"userId","consultantId","conversationId","bookingId","startTime",status,"lockedRate")
    VALUES (${quote(session)},${quote(person(1))},${quote(guideId)},${quote(room)},${quote(pending)},now() - interval '30 seconds','CONNECTED',0)`);
  assert.equal((await outsider.request("billing/session/end", "POST", null, { sessionId: session })).status, 400);
  assert.equal((await guide.request("billing/session/end", "POST", null, { sessionId: session })).body.success, true);
  const finished = await user.request("billing/session/end", "POST", null, { sessionId: session });
  assert.equal(finished.body.totalCost, 0);
  assert.equal(await sql(`SELECT status FROM public."CallSession" WHERE id=${quote(session)}`), "ENDED");
  assert.equal((await guide.request("consultant/bookings")).body.bookings.find(({ id }) => id === rejected).status, "CANCELLED");
  assert.equal(await sql('SELECT count(*) FROM public."Notification" WHERE type=\'booking\' AND message LIKE \'%declined.%\''), "1");
});

test("availability rejects invalid IDs and preserves database failures as 500", async () => {
  const client = fixture(null, { availabilityFault: true });
  const invalid = await client.request("bookings/availability?consultantId=invalid&date=2031-01-01");
  assert.equal(invalid.status, 400);
  const failed = await client.request(`bookings/availability?consultantId=${guideId}&date=2031-01-01`);
  assert.equal(failed.status, 500);
  assert.equal(failed.body.error.code, "DATABASE_ERROR");
});

test("availability returns real schedule slots only for active verified consultants", async () => {
  const consultant = {
    id: guideId,
    isActive: true,
    status: "VERIFIED",
    availability: { wednesday: [{ start: "10:00", end: "10:30" }] },
    bufferMinutes: 0,
  };
  const url = `bookings/availability?consultantId=${guideId}&date=2031-01-01`;

  const available = await fixture(null, { availabilityConsultant: consultant }).request(url);
  assert.equal(available.status, 200);
  assert.equal(available.body.slots.length, 1);
  assert.equal(available.body.slots[0].available, true);

  const empty = await fixture(null, { availabilityConsultant: consultant })
    .request(url + "&durationMinutes=60");
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.slots, []);
  assert.equal(empty.body.hasAvailability, false);

  const inactive = await fixture(null, {
    availabilityConsultant: { ...consultant, isActive: false },
  }).request(url);
  assert.equal(inactive.status, 404);

  const unverified = await fixture(null, {
    availabilityConsultant: { ...consultant, status: "PENDING" },
  }).request(url);
  assert.equal(unverified.status, 404);
});

test("anonymous availability respects the consultant schedule and eligibility", local, async () => {
  const client = fixture(null);
  const url = `bookings/availability?consultantId=${guideId}&date=2031-01-01`;
  const consultant = `public."Consultant" WHERE id = ${quote(guideId)}`;
  const original = JSON.parse(await sql(`SELECT to_jsonb(c) FROM (SELECT * FROM ${consultant}) c`));
  const update = (settings) => sql(`UPDATE public."Consultant" SET ${settings} WHERE id = ${quote(guideId)}`);
  try {
    await assert.rejects(sql(`SELECT availability FROM ${consultant}`, "SET ROLE anon;"));
    await update(`availability = '{"wednesday":[{"start":"10:00","end":"10:30"}]}', "isActive" = true, status = 'VERIFIED'`);
    const available = await client.request(url);
    assert.equal(available.status, 200);
    assert.equal(available.body.slots.length, 1);
    assert.equal(available.body.slots[0].available, true);

    const empty = await client.request(url + "&durationMinutes=60");
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.body.slots, []);
    assert.equal(empty.body.hasAvailability, false);

    await update('"isActive" = false');
    assert.equal((await client.request(url)).status, 404);
    await update(`"isActive" = true, status = 'PENDING'`);
    assert.equal((await client.request(url)).status, 404);
  } finally {
    await update(`availability = ${quote(original.availability)}, "isActive" = ${original.isActive}, status = ${quote(original.status)}`);
  }
});

test("buyer checkout creates a stored pending request visible to both roles", local, async () => {
  const slots = await fixture(null).request(`bookings/availability?consultantId=${guideId}&date=2031-01-01`);
  assert.equal(slots.status, 200);
  const selected = slots.body.slots.find((slot) => slot.available);
  assert.ok(selected);
  const requestBody = { consultantId: guideId, scheduledAt: selected.start,
    durationMinutes: 30, serviceType: "video" };
  const blocked = fixture(person(1), { conflict: true });
  assert.equal((await blocked.request("billing/instamojo", "POST", null, requestBody)).status, 409);
  let orders = 0;
  const buyer = fixture(person(1), {
    async createOrder({ amount, notes }) {
      orders++;
      assert.equal(notes.userId, person(1));
      assert.equal(notes.consultantId, guideId);
      assert.equal(amount, 50);
      return { id: "order_intent", amount: 5000, currency: "INR" };
    },
  });
  const created = await buyer.request("billing/instamojo", "POST", null, requestBody);
  assert.equal(created.status, 200);
  const { bookingId: id } = created.body;
  assert.equal(created.body.orderId, "order_intent");
  assert.equal((await buyer.request("bookings")).body.bookings.find((item) => item.id === id).status, "PENDING_PAYMENT");
  const guide = fixture(person(2));
  assert.equal((await guide.request("consultant/bookings")).body.bookings.find((item) => item.id === id).status, "PENDING_PAYMENT");
  assert.equal(await sql(`SELECT "referenceId" FROM public."RazorpayPayment" WHERE "orderId" = 'order_intent'`), id);
  const repeat = await buyer.request("billing/instamojo", "POST", null, requestBody);
  assert.deepEqual(repeat, created);
  assert.equal(orders, 1);

  let attempts = 0;
  const uncertain = fixture(person(1), {
    async createOrder() { attempts++; throw new Error("ambiguous provider timeout"); },
  });
  const secondSlot = { ...requestBody, scheduledAt: "2031-01-01T11:00:00Z" };
  assert.equal((await uncertain.request("billing/instamojo", "POST", null, secondSlot)).status, 503);
  assert.equal((await uncertain.request("billing/instamojo", "POST", null, secondSlot)).status, 409);
  assert.equal(attempts, 1);

  let knownAttempts = 0;
  const failedStore = fixture(person(1), {
    storeFault: true,
    async createOrder() { knownAttempts++; return { id: "order_unsaved", amount: 5000, currency: "INR" }; },
  });
  const thirdSlot = { ...requestBody, scheduledAt: "2031-01-01T12:00:00Z" };
  assert.equal((await failedStore.request("billing/instamojo", "POST", null, thirdSlot)).status, 503);
  assert.equal((await failedStore.request("billing/instamojo", "POST", null, thirdSlot)).status, 409);
  assert.equal(knownAttempts, 1);
  assert.equal(await sql("SELECT count(*) FROM public.\"RazorpayPayment\" WHERE \"orderId\"='order_unsaved'"), "0");

});

test("checkout confirmation binds captured provider data and settles once in PostgreSQL", local, async () => {
  const id = bookingId(3);
  await seedBooking(id, 20, "order_fixture");
  const captured = { id: "pay_fixture", order_id: "order_fixture", amount: 2000, currency: "INR", status: "captured" };
  let providerResponse = { ...captured, status: "authorized" };
  const buyer = fixture(person(1), { provider: async () => providerResponse });
  const guide = fixture(person(2));
  const body = { razorpayPaymentId: "pay_fixture" };
  assert.equal((await guide.request("bookings/[id]/confirm", "POST", id)).status, 409);
  assert.equal((await guide.request("bookings/[id]/confirm", "POST", id, body)).status, 404);
  assert.equal((await buyer.request("bookings/[id]/confirm", "POST", id, body)).status, 409);
  providerResponse = { ...captured, amount: 1999 };
  assert.equal((await buyer.request("bookings/[id]/confirm", "POST", id, body)).status, 409);
  providerResponse = { ...captured, order_id: "order_other" };
  assert.equal((await buyer.request("bookings/[id]/confirm", "POST", id, body)).status, 409);
  providerResponse = captured;
  const result = await Promise.all([
    buyer.request("bookings/[id]/confirm", "POST", id, body),
    buyer.request("bookings/[id]/confirm", "POST", id, body),
  ]);
  assert(result.every(({ status }) => status === 200));
  assert.equal(result.filter(({ body: data }) => data.alreadyConfirmed).length, 1);
  assert.equal(await sql(`SELECT balance FROM public."Wallet" WHERE "userId"=${quote(person(2))}`), "18");
  assert.equal(await sql(`SELECT count(*) FROM public."Transaction" WHERE "referenceId"=${quote("booking-earn:" + id)}`), "1");
  assert.equal(await sql('SELECT status FROM public."RazorpayPayment" WHERE "orderId"=\'order_fixture\''), "captured");

  const failedId = bookingId(5);
  await seedBooking(failedId, 20, "order_failure");
  await sql(`CREATE FUNCTION public.fixture_reject_confirmation() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.message = 'Your booking is confirmed.' THEN RAISE EXCEPTION 'Synthetic delivery failure'; END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER fixture_reject_confirmation BEFORE INSERT ON public."Notification"
    FOR EACH ROW EXECUTE FUNCTION public.fixture_reject_confirmation()`);
  providerResponse = { ...captured, id: "pay_failure", order_id: "order_failure" };
  assert.equal((await buyer.request("bookings/[id]/confirm", "POST", failedId, { razorpayPaymentId: "pay_failure" })).status, 503);
  assert.equal(await sql(`SELECT status FROM public."Booking" WHERE id=${quote(failedId)}`), "PENDING_PAYMENT");
  assert.equal(await sql('SELECT status FROM public."RazorpayPayment" WHERE "orderId"=\'order_failure\''), "created");
  assert.equal(await sql(`SELECT count(*) FROM public."Transaction" WHERE "referenceId"=${quote("booking-earn:" + failedId)}`), "0");
  assert.equal(await sql(`SELECT balance FROM public."Wallet" WHERE "userId"=${quote(person(2))}`), "18");

});

test("staff approval and participant RPC ACLs on the disposable schema", local, async () => {
  const target = "10000000-0000-4000-8000-000000000006";
  const rpc = (actor, action) =>
    `SELECT public.verify_consultant(${quote(target)},${quote(actor)},${quote(action)},NULL)`;
  const [blocked, staff] = await Promise.all([
    sql("SELECT public.auth_is_admin()", sqlRole(person(5))),
    sql("SELECT public.auth_is_admin()", sqlRole(person(4))),
  ]);
  assert.equal(blocked, "f");
  assert.equal(staff, "t");
  await assert.rejects(sql(
    `UPDATE public."User" SET role = 'SUPER_ADMIN' WHERE id = ${quote(person(1))}`, sqlRole(person(1)),
  ), /Role is assigned by provisioning/);
  await assert.rejects(sql(
    `UPDATE public."Consultant" SET status = 'VERIFIED' WHERE "userId" = ${quote(person(7))}`, sqlRole(person(7)),
  ), /Verification is assigned by staff/);
  await assert.rejects(sql(
    `UPDATE public."Booking" SET status = 'CONFIRMED' WHERE id = ${quote(bookingId(2))}`, sqlRole(person(1)),
  ), /Booking lifecycle requires a server decision/);

  for (const signature of ["verify_consultant(uuid,uuid,text,text)", "booking_decision(uuid,uuid,text,text,text,integer)",
    "auto_start_chat_billing_unchecked(uuid,uuid)", "end_call_session(uuid)", "resume_session(uuid,uuid)"]) {
    assert.equal(await sql(`SELECT has_function_privilege('authenticated',${quote("public." + signature)},'execute')`), "f");
  }
  assert.equal(JSON.parse(await sql(rpc(person(5), "APPROVE"), "SET ROLE service_role;")).error, "forbidden");
  assert.equal(JSON.parse(await sql(rpc(person(4), "APPROVE"), "SET ROLE service_role;")).success, true);
  assert.equal(JSON.parse(await sql(rpc(person(4), "REJECT"), "SET ROLE service_role;")).error, "not_pending");
  assert.equal(await sql(`SELECT role FROM public."User" WHERE id=${quote(person(6))}`), "CLIENT_ADMIN");
  const approved = fixture(person(6));
  const layout = approved.load("app/admin/(consultant-portal)/layout.tsx").default;
  assert.equal(renderToStaticMarkup(await layout({ children: "Consultant dashboard" })), "Consultant dashboard");
  const unavailableLayout = fixture(person(6), { profileFault: true }).load("app/admin/(consultant-portal)/layout.tsx").default;
  assert.match(renderToStaticMarkup(await unavailableLayout({ children: "Consultant dashboard" })), /workspace temporarily unavailable/);
  assert.equal((await approved.request("consultant-portal/online", "POST", null, { is_online: true })).status, 200);
  assert.equal((await fixture(person(1)).request("consultant/online", "POST", null, { is_online: true })).status, 403);
  assert.equal((await fixture(person(7)).request("consultant/heartbeat", "POST")).status, 403);
  assert.equal(await sql(`SELECT ("lastSeenAt" > now() - interval '2 minutes') FROM public."User" WHERE id=${quote(person(6))}`), "t");
  assert.equal((await approved.request("consultant/heartbeat", "POST")).body.is_online, true);
  const availability = await fixture(person(1)).request("consultants/[id]/status", "GET", target);
  assert.equal(availability.status, 200);
  assert.equal(availability.body.isAI, false);
  assert.equal(availability.body.is_online, true);
  await sql(`UPDATE public."User" SET "lastSeenAt" = now() - interval '3 minutes' WHERE id = ${quote(person(6))}`);
  assert.equal((await fixture(person(1)).request("consultants/[id]/status", "GET", target)).body.is_online, false);
  assert.equal((await approved.request("consultant/heartbeat", "POST")).body.is_online, true);
  assert.equal((await fixture(person(1)).request("consultants/[id]/status", "GET", target)).body.is_online, true);
  assert.equal((await approved.request("consultant-portal/online", "POST", null, { is_online: false })).status, 200);
  assert.equal((await approved.request("consultant/heartbeat", "POST")).body.is_online, false);
  assert.equal((await fixture(person(1)).request("consultants/[id]/status", "GET", target)).body.is_online, false);
  assert.equal(await sql(`SELECT count(*) FROM realtime.messages`, sqlRole(person(6)) + "SET fixture.topic='room:private';"), "0");
  assert.equal(await sql("SELECT count(*) FROM realtime.messages", sqlRole(person(4)) + "SET fixture.topic='admin:bookings';"), "1");
  assert.equal(await sql("SELECT count(*) FROM realtime.messages", sqlRole(person(4)) + "SET fixture.topic='room:private';"), "0");
});
