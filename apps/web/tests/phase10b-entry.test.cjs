const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { PassThrough } = require("node:stream");
const { test } = require("node:test");
const { createElement } = require("react");
const { renderToPipeableStream, renderToStaticMarkup } = require("react-dom/server");
const { transpileModule, ModuleKind, ScriptTarget, JsxEmit } = require("typescript");

const source = resolve(__dirname, "..");
const userId = "00000000-0000-0000-0000-000000000001";
const partnerId = "00000000-0000-0000-0000-000000000002";
const roomId = "00000000-0000-0000-0000-000000000003";

test("Studio bank and landing saves reject transport and logical failures", async () => {
  for (const route of ["bank", "landing-page"]) {
    const bodies = [];
    let result = { data: { success: false } };
    const query = { select() { return this; }, eq() { return this; },
      async maybeSingle() { return { data: { id: partnerId } }; } };
    const { PUT } = load("app/api/consultant-portal/" + route + "/route.ts", {
      "@zeal/database/server": {
        createServerClientFromCookies: async () => ({ auth: { getUser: async () => ({ data: { user: { id: userId } } }) } }),
        createAdminClient: () => ({ from: () => query, async rpc(_name, args) { bodies.push(args); return result; } }),
      },
    });
    const req = () => new Request("http://fixture.invalid", { method: "PUT", body: JSON.stringify(
      route === "bank" ? { accountNumber: "123456789", ifsc: "ABCD0123456", accountHolder: "Fixture" }
        : { contactEmail: null, isPublished: false },
    ) });
    assert.equal((await PUT(req())).ok, false);
    result = { error: { code: "fixture" } };
    assert.equal((await PUT(req())).ok, false);
    result = { data: { success: true } };
    assert.equal((await PUT(req())).ok, true);
    assert.equal(bodies[0].p_actor, userId);
    if (route === "landing-page") assert.deepEqual(bodies[0].p_patch, { contactEmail: null, isPublished: false });
  }
});

function load(file, stubs = {}, env = {}, fetch = assert.fail) {
  const loaded = { exports: {} };
  const { outputText } = transpileModule(readFileSync(resolve(source, file), "utf8"), {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, jsx: JsxEmit.ReactJSX },
  });
  new Function("require", "module", "exports", "process", "fetch", outputText)((key) => {
    if (key === "@/lib/errors") return load("lib/errors.ts");
    if (key === "server-only") return {};
    if (key === "@/lib/config/payment-maintenance") return load("lib/config/payment-maintenance.ts", stubs, env);
    if (key === "@/lib/chat/maintenance") return load("lib/chat/maintenance.ts", stubs, env);
    if (key === "@/lib/api/request-timing") return load("lib/api/request-timing.ts", stubs, env);
    if (key === "@/components/chat/HumanChatMaintenance") return load("components/chat/HumanChatMaintenance.tsx", stubs, env);
    if (key === "@/lib/chat/conversation-id" || key === "./conversation-id") return load("lib/chat/conversation-id.ts");
    return Object.hasOwn(stubs, key) ? stubs[key] : require(key);
  }, loaded, loaded.exports, { env }, fetch);
  return loaded.exports;
}

test("workspace entry uses the same verified roles as its destination", async () => {
  for (const file of ["app/admin/page.tsx", "app/dashboard/page.tsx"]) {
    for (const [role, expected] of [["CLIENT_ADMIN", "/admin/consultant/dashboard"], ["SUPER_ADMIN", "/admin/dashboard"]]) {
      const page = load(file, {
        "@zeal/database/session": { getSession: async () => ({ user: { id: userId }, role }) },
        "@zeal/database/server": { isStaffRole: (value) => value === "SUPER_ADMIN" },
        "next/navigation": { redirect: (url) => { throw new Error(url); } },
      }).default;
      await assert.rejects(page(), { message: expected });
    }
  }
});

test("human conversation RPC fallback only follows a missing contract", async () => {
  const { openHumanConversation } = load("lib/chat/conversation-id.ts");
  for (const code of ["PGRST202", "42501"]) {
    const calls = [];
    const result = await openHumanConversation({
      async rpc(name, args) {
        calls.push(name);
        if (name === "get_or_create_conversation") return { error: { code } };
        assert.deepEqual(args, { actor: userId, partner: partnerId });
        return { data: roomId, error: null };
      },
    }, userId, partnerId);
    assert.equal(calls.length, code === "PGRST202" ? 2 : 1);
    assert.equal(result.error?.code, code === "42501" ? code : undefined);
  }
});

function chatFixture(result, authenticated = true) {
  const calls = [];
  const Inbox = () => null;
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: userId } } }) },
    rpc: async (name, args) => {
      assert.equal(name, "get_or_create_conversation");
      assert.deepEqual(args, { p_user_a: userId, p_user_b: partnerId });
      calls.push("human");
      return result;
    },
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({ data: { is_online: true, is_ai: false } }),
      };
      return query;
    },
  };
  const stubs = {
    "next/headers": { cookies: async () => ({}) },
    "@supabase/ssr": { createServerClient: () => supabase },
    "@zeal/database/server": {
      createServerClientFromCookies: async () => supabase,
      createServerClientFromCookies: async () => supabase,
      createAdminClient: () => ({
        from(table) {
          const query = {
            select: () => query,
            eq: () => query,
            maybeSingle: async () => ({ data: table === "Consultant" ? { userId: partnerId } : null }),
          };
          return query;
        },
      }),
    },
    "@/lib/chat/fetch-conversations": {},
    "@/components/chat/InstagramInboxList": { InstagramInboxList: Inbox },
    "@/lib/auth/access-token": { resolveWorkerAuth: async () => authenticated
      ? { userId, accessToken: "fixture" }
      : { userId: null, accessToken: null } },
    "@/lib/chat/worker": { createConversation: async (_token, slug) => {
      assert.equal(slug, "fixture-ai");
      calls.push("ai");
      return { conversationId: `ai-${roomId}` };
    } },
    "next/navigation": { redirect: (url) => { throw new Error(url); } },
  };
  return {
    calls,
    Inbox,
    load: (file) => load(file, stubs),
    post: (body) => load("app/api/chat/conversations/route.ts", stubs).POST(
      new Request("http://fixture.invalid/api/chat/conversations", { method: "POST", body: JSON.stringify(body) }),
    ),
  };
}

test("authenticated chat index renders the conversation inbox", async () => {
  const fixture = chatFixture({});
  const ChatIndexPage = fixture.load("app/chat/page.tsx").default;
  const element = await ChatIndexPage({ searchParams: Promise.resolve({}) });
  assert.equal(element.type, fixture.Inbox);
  assert.equal(element.props.currentUserId, userId);
  assert.deepEqual(element.props.initialConversations, []);
});

test("Experts exposes in-chat controls while guest browsing can open the public directory", async () => {
  const react = require("react");
  const { NextRequest } = require("next/server");
  const destination = "/explore#consultants";
  const signedIn = load("components/chat/InstagramInboxList.tsx", {
    react: { ...react, useState: (initial) => react.useState(initial === "all" ? "human" : initial) },
    "next/navigation": { usePathname: () => "/chat" },
    "@/hooks/useConversations": { useConversations: () => ({ conversations: [], isLoading: false, error: null }) },
    "@/lib/chat/attachment-types": {},
    "./ChatExpertPicker": { ChatExpertPicker: assert.fail },
    "@zeal/ui": { cn: (...classes) => classes.filter(Boolean).join(" ") },
  });
  const inbox = renderToStaticMarkup(createElement(signedIn.InstagramInboxList, {
    currentUserId: userId, initialConversations: [],
  }));
  assert.match(inbox, /<button[^>]*aria-label="Browse Experts"/);
  assert.match(inbox, /<button[^>]*>Browse Consultants<\/button>/);
  assert.doesNotMatch(inbox, /href="\/explore/);

  const { default: ChatPage } = load("app/chat/page.tsx", {
    "@zeal/database/server": {
      createServerClientFromCookies: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
    },
    "next/navigation": { redirect: assert.fail },
  });
  const guest = renderToStaticMarkup(await ChatPage({ searchParams: Promise.resolve({}) }));
  assert.match(guest, /href="\/explore#consultants"[^>]*>.*Browse Guides<\/a>/);

  const { middleware } = load("middleware.ts");
  for (const headers of [{}, { cookie: "fixture-session=customer" }]) {
    const url = new URL(destination, "https://zealer.co.in");
    const response = middleware(new NextRequest(url.origin + url.pathname, { headers }));
    assert.equal(response.headers.get("location"), null);
    assert.equal(response.headers.get("x-middleware-next"), "1");

    let finishDirectory;
    let directoryReads = 0;
    const directory = new Promise((resolve) => { finishDirectory = resolve; });
    const { default: ExplorePage } = load("app/explore/page.tsx", {
      "@zeal/database/server": { createAdminClient: () => ({}) },
      "@/lib/services/human-directory-eligibility": {
        searchEligibleDirectory: async (_admin, filters, limit, offset) => {
          assert.deepEqual([filters, limit, offset], [{ sort: "relevance" }, 24, 0]);
          directoryReads += 1;
          return directory;
        },
      },
      "./ConsultantDirectory": { ConsultantDirectory: ({ initialConsultants }) => initialConsultants[0].name },
      "@/lib/services/live-human-directory": { loadLiveHumanDirectory: assert.fail },
      "@/components/shared/FreeServicesGrid": { FreeServicesGrid: () => "Free services" },
      "@/lib/seo/metadata": { SEO: { explore: {} } },
    });
    const page = await ExplorePage({ searchParams: Promise.resolve({}) });
    const html = await new Promise((resolve, reject) => {
      const output = new PassThrough();
      let markup = "";
      output.setEncoding("utf8");
      output.on("data", (chunk) => {
        markup += chunk;
        if (markup.includes("Loading consultants")) {
          finishDirectory({ consultants: [{ id: partnerId, name: "Fixture consultant" }], total: 1 });
        }
      });
      output.on("error", reject);
      output.on("end", () => resolve(markup));
      const stream = renderToPipeableStream(page, {
        onShellReady: () => stream.pipe(output),
        onError: reject,
      });
    });
    assert.match(html, /id="consultants".*Loading consultants.*Fixture consultant/s);
    assert.equal(directoryReads, 1);
  }
});

for (const [name, data] of [["UUID", roomId], ["JSON", { success: true, conversationId: roomId }]]) {
  test(`human chat entry points accept the ${name} RPC contract`, async () => {
    const fixture = chatFixture({ data });
    const response = await fixture.post({ partnerId });
    assert.deepEqual(await response.json(), { conversationId: roomId, isAI: false });
    const ChatIndexPage = fixture.load("app/chat/page.tsx").default;
    await assert.rejects(ChatIndexPage({ searchParams: Promise.resolve({ consultantId: partnerId }) }),
      { message: `/chat/${roomId}` });
    const discovery = fixture.load("actions/discovery.ts");
    assert.deepEqual(await discovery.requestConsultationSession(partnerId), { success: true, sessionId: roomId });
    const signaling = fixture.load("actions/signaling.ts");
    assert.deepEqual(await signaling.initiateSessionAction(partnerId), { success: true, sessionId: roomId, status: "ringing" });
    assert.deepEqual(fixture.calls, ["human", "human", "human", "human"]);
  });
}

test("human chat rejects missing auth, invalid requests and failed room creation", async () => {
  const anonymous = chatFixture({}, false);
  assert.equal((await anonymous.post({ partnerId })).status, 401);
  assert.deepEqual(anonymous.calls, []);
  const fixture = chatFixture({ data: { success: false, conversationId: roomId } });
  assert.equal((await fixture.post(null)).status, 400);
  assert.equal((await fixture.post({ partnerId: userId })).status, 400);
  assert.deepEqual(fixture.calls, []);
  assert.equal((await fixture.post({ partnerId })).status, 500);
  assert.equal((await fixture.load("actions/discovery.ts").requestConsultationSession(partnerId)).success, false);
  const retry = chatFixture({ error: { code: "08000", message: "fixture detail" } });
  const response = await retry.post({ partnerId });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /try again/);
});

test("AI chat creation still uses the authenticated Worker stub", async () => {
  const fixture = chatFixture({});
  const response = await fixture.post({ partnerId: "fixture-ai" });
  assert.deepEqual(await response.json(), { conversationId: `ai-${roomId}`, isAI: true });
  assert.deepEqual(fixture.calls, ["ai"]);
});

test("Start Chat clears loading and can retry after a network or conversation failure", async () => {
  const errors = [];
  const loading = [];
  const paths = [];
  const attempts = [
    () => { throw new TypeError("fixture network failure"); },
    () => Response.json({ error: "This astrologer is unavailable for chat." }, { status: 404 }),
    () => Response.json({ conversationId: "ai-invalid" }),
    () => Response.json({ conversationId: `ai-${roomId}` }),
  ];
  const { startChatFlow } = load("lib/chat/start-chat-flow.ts", {}, {}, async (url, init) => {
    if (url === "/api/users/me/profile") return Response.json({});
    if (url === "/api/consultants/fixture-ai/status") {
      return Response.json({ userId: "fixture-ai", isAI: true, is_online: true, perMinuteRate: 0 });
    }
    if (url === "/api/wallet/balance") return Response.json({ wallet: { balance: 0 } });
    assert.equal(url, "/api/chat/conversations");
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body), { partnerId: "fixture-ai", isAI: true });
    return attempts.shift()();
  });
  const options = {
    router: { push: (path) => paths.push(path) },
    onLoading: (active) => loading.push(active),
    onError: (error) => errors.push(error),
  };
  for (const reason of ["network", "conversation_failed", "conversation_failed"]) {
    assert.deepEqual(await startChatFlow("fixture-ai", options), { ok: false, reason });
    assert.deepEqual(paths, []);
  }
  assert.deepEqual(await startChatFlow("fixture-ai", options), { ok: true, conversationId: `ai-${roomId}` });
  assert.deepEqual(paths, [`/chat/ai-${roomId}`]);
  assert.deepEqual(loading, [true, false, true, false, true, false, true, false]);
  assert.match(errors[0], /try again/i);
  assert.match(errors[1], /unavailable/i);
  assert.match(errors[2], /valid conversation/i);
});

for (const route of ["reminders", "alerting"]) {
  test(`${route} cron denies absent and invalid scheduler credentials before side effects`, async () => {
    let effects = 0;
    const query = {
      select: () => query, eq: () => query, gte: () => query, lte: async () => ({ data: [] }),
    };
    const stubs = {
      "@zeal/database/server": { createAdminClient: () => {
        effects++;
        return { rpc: async () => ({}), from: () => query };
      } },
      "@/lib/notifications/service": {},
    };
    const request = (bearer) => new Request("http://fixture.invalid", {
      headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
    });
    const cron = (secret) => load(`app/api/cron/${route}/route.ts`, stubs, {
      CRON_SECRET: secret,
    }, async () => {
      effects++;
      return Response.json({ status: "ok" });
    });
    assert.equal((await cron(undefined).GET(request())).status, 401);
    assert.equal((await cron("   ").GET(request())).status, 401);
    assert.equal((await cron("fixture").GET(request("incorrect"))).status, 401);
    assert.equal((await cron("fixture").GET(request())).status, 401);
    assert.equal(effects, 0);
    assert.equal((await cron("fixture").GET(request("fixture"))).status, 200);
    assert.ok(effects > 0);
  });
}

test("public profile JSON-LD encodes HTML-sensitive text and preserves metadata", () => {
  const { PersonSchema } = load("components/seo/StructuredData.tsx");
  const description = 'Biography with <strong>text</strong>, an ampersand & and a quote "';
  const html = renderToStaticMarkup(createElement(PersonSchema, {
    name: "Synthetic astrologer", url: "/u/synthetic", description,
  }));
  const script = /^<script type="application\/ld\+json">([^<]*)<\/script>$/.exec(html);
  assert.ok(script);
  assert.equal(JSON.parse(script[1]).description, description);
});

function walletFixture({ owner = userId, purpose = "wallet_topup", credit = { success: true },
  verified = true, rpcError = null, payment = {} } = {}) {
  const calls = [];
  const client = {
    from(table) {
      assert.equal(table, "RazorpayPayment");
      const filters = {};
      const query = {
        select: () => query,
        eq: (field, value) => { filters[field] = value; return query; },
        maybeSingle: async () => {
          assert.equal(filters.orderId, "fixture-order");
          return { data: filters.purpose === purpose ? { orderId: "fixture-order", userId: owner, amount: 2000 } : null };
        },
      };
      return query;
    },
    rpc: async (name, args) => {
      assert.equal(name, "apply_verified_wallet_capture");
      calls.push(args);
      return { data: credit, error: rpcError };
    },
  };
  const route = load("app/api/wallet/topup/route.ts", {
    "@zeal/database/server": {
      createAdminClient: () => client,
      createServerClientFromCookies: async () => ({
        auth: { getUser: async () => ({ data: { user: { id: userId } } }) },
      }),
    },
    "@/lib/wallet/instamojo": {
      verifyPaymentSignature: () => verified,
      fetchPayment: async () => ({
        id: "fixture-payment", order_id: "fixture-order", status: "captured",
        amount: 2000, currency: "INR", ...payment,
      }),
    },
    "@/lib/realtime/wallet": { publishWalletBalance: () => calls.push("publish") },
  });
  return {
    calls,
    verify: () => route.POST(new Request("http://fixture.invalid?action=verify", {
      method: "POST",
      body: JSON.stringify({
        razorpay_order_id: "fixture-order", razorpay_payment_id: "fixture-payment", razorpay_signature: "fixture",
      }),
    })),
  };
}

test("payment verification never credits wrong-purpose, foreign, or unverified orders", async () => {
  for (const [options, status] of [[{ purpose: "booking" }, 404], [{ owner: partnerId }, 404], [{ verified: false }, 400]]) {
    const fixture = walletFixture(options);
    assert.equal((await fixture.verify()).status, status);
    assert.deepEqual(fixture.calls, []);
  }
  for (const payment of [{ status: "authorized" }, { order_id: "different" }, { amount: 3000 }, { currency: "USD" }]) {
    const fixture = walletFixture({ payment });
    assert.equal((await fixture.verify()).status, 409);
    assert.deepEqual(fixture.calls, []);
  }
});

test("wallet verification uses persisted amount and reference and reports incomplete effects", async () => {
  const failed = walletFixture({ credit: { success: false } });
  assert.equal((await failed.verify()).status, 503);
  assert.equal(failed.calls.length, 1);

  const pending = walletFixture({ rpcError: { code: "fixture" } });
  assert.equal((await pending.verify()).status, 503);
  assert.equal((await walletFixture({ credit: { error: "order_mismatch" } }).verify()).status, 409);
  const retry = walletFixture({ credit: { success: true, idempotent: true } });
  assert.equal((await retry.verify()).status, 200);
  assert.deepEqual(retry.calls, [{
    p_user_id: userId,
    p_order_id: "fixture-order",
    p_payment_id: "fixture-payment",
    p_amount: 2000,
    p_signature: "fixture",
  }, "publish"]);
});

test("manual wallet credits require a retry reference and publish once", async () => {
  const references = [];
  let events = 0;
  const query = { select() { return this; }, eq() { return this; },
    async maybeSingle() { return { data: { id: partnerId, balance: 25 } }; } };
  const admin = { from: () => query, async rpc(name, args) {
    assert.equal(name, "credit_funds_safe");
    references.push(args.p_reference_id);
    return { data: { success: true, idempotent: references.length > 1, balance: 25 } };
  } };
  const { POST } = load("app/api/admin/wallet/topup/route.ts", {
    "@/lib/auth/api-guard": {
      requireAdminAPI: async () => ({ ok: true, userId, admin }),
      hasAPIScope: () => true, logAdminAction: async () => {},
    },
    "@/lib/realtime/wallet": { publishWalletBalance: async () => {} },
    "@/lib/realtime/admin-bus": { sendAdminBus: () => { events++; } },
  });
  const send = (referenceId) => POST(new Request("http://fixture.invalid", { method: "POST",
    body: JSON.stringify({ userId: "00000000-0000-4000-8000-000000000002", amount: 25, reason: "Fixture credit", referenceId }),
  }));
  assert.equal((await send()).status, 422);
  assert.equal((await send("admin-topup:fixture")).status, 200);
  assert.equal((await send("admin-topup:fixture")).status, 200);
  assert.deepEqual(references, ["admin-topup:fixture", "admin-topup:fixture"]);
  assert.equal(events, 1);
});

test("restoring escrow does not reopen legacy paid Human Chat starts", async () => {
  const seen = [];
  const { startSession } = load("lib/billing/session-service.ts", {
    "./types": load("lib/billing/types.ts"),
    "./concurrency": {},
    "@/lib/realtime/wallet": { publishWalletBalance: assert.fail },
    "@zeal/database/server": { createAdminClient: () => ({
      rpc: assert.fail,
      from(table) {
        seen.push(table);
        return {
          select() { return this; }, eq() { return this; },
          maybeSingle() {
            return { data: table === "AIConsultant" ? { perMinuteRate: 50, isPaid: false, isActive: true }
              : { chatRate: 30, isActive: true } };
          },
          insert(row) { assert.equal(row.isAI, true); assert.equal(row.amount, 0); return this; },
          single() { return { data: { id: roomId } }; },
        };
      },
    }) },
  });
  assert.equal((await startSession({ userId, consultantId: partnerId, conversationId: roomId })).code, "CONFLICT");
  assert.equal((await startSession({ userId, aiConsultantId: "fixture-ai" })).success, true);
  assert.deepEqual(seen, ["Consultant", "AIConsultant", "CallSession"]);
});

test("top-up checkout hides unpersisted orders and serializes retries for the same key", async () => {
  let active = false;
  let saved = null;
  let failSave = true;
  let providerCalls = 0;
  let finishCreate;
  let startCreate;
  const creating = new Promise((resolve) => { startCreate = resolve; });
  const providerGate = new Promise((resolve) => { finishCreate = resolve; });
  const lookup = {
    select: () => lookup,
    eq: () => lookup,
    contains: () => lookup,
    maybeSingle: async () => ({ data: saved }),
  };
  const release = { eq: () => release, then: (resolve) => { active = false; resolve({}); } };
  const admin = {
    from: (table) => table === "RazorpayPayment" ? lookup : { delete: () => release },
    async rpc(name, args) {
      if (name === "reserve_wallet_checkout") {
        if (active) return { data: false };
        active = true;
        return { data: true };
      }
      assert.equal(name, "store_wallet_checkout");
      if (failSave) return { error: { code: "fixture" } };
      saved = { orderId: args.p_order_id, amount: args.p_amount, currency: "INR" };
      return { data: true };
    },
  };
  const route = load("app/api/wallet/topup/route.ts", {
    "@zeal/database/server": {
      createAdminClient: () => admin,
      createServerClientFromCookies: async () => ({
        auth: { getUser: async () => ({ data: { user: { id: userId } } }) },
      }),
    },
    "@/lib/wallet/instamojo": {
      getPublicKeyId: () => "fixture",
      createRazorpayOrder: async ({ receipt }) => {
        providerCalls++;
        assert.ok(receipt.length <= 40);
        startCreate();
        await providerGate;
        return { id: "provider-order", amount: 2000, currency: "INR" };
      },
    },
    "@/lib/realtime/wallet": {},
  });
  const request = (amount = 20) => route.POST(new Request("http://fixture.invalid", {
    method: "POST", headers: { "Idempotency-Key": "same-checkout" }, body: JSON.stringify({ amount }),
  }));

  const first = request();
  await creating;
  assert.equal((await request()).status, 409);
  assert.equal(providerCalls, 1);
  finishCreate();
  const failed = await first;
  assert.equal(failed.status, 503);
  assert.equal((await failed.json()).orderId, undefined);

  failSave = false;
  assert.equal((await request()).status, 200);
  const retry = await request();
  assert.equal((await retry.json()).reused, true);
  assert.equal((await request(30)).status, 409);
  assert.equal(providerCalls, 2);
});
