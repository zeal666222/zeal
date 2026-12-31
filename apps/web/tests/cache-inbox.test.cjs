const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");
const { NextResponse } = require("next/server");

const web = resolve(__dirname, "..");
const origin = "https://zeal.test";
const delay = (ms) => new Promise((done) => setTimeout(done, ms));

function load(file, deps, globals = {}) {
  const source = readFileSync(resolve(web, file), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, require: (name) => { assert(Object.hasOwn(deps, name), name); return deps[name]; },
    console: { warn() {}, error() {} }, AbortController, ...globals,
  });
  return exports;
}

function worker(fetch, imageTrim) {
  const events = {};
  const previous = new Map([
    ["zeal-shell-zeal-sw-v3", new Map([["/chat", "account A HTML"]])],
    ["zeal-api-zeal-sw-v3", new Map([["/api/users/me/profile", "account A profile"]])],
    ["unrelated", new Map()],
  ]);
  const context = {
    URL, Response, fetch,
    self: {
      location: { origin }, clients: { claim: async () => {} },
      addEventListener: (type, handler) => { events[type] = handler; },
    },
    caches: {
      keys: async () => [...previous.keys()],
      delete: async (key) => previous.delete(key),
      open: async (name) => {
        if (!previous.has(name)) previous.set(name, new Map());
        const entries = previous.get(name);
        return {
          match: async (req) => entries.get(req.url)?.clone(),
          put: async (req, res) => entries.set(req.url, res.clone()),
          keys: async () => { if (name.includes("-img-") && imageTrim) await imageTrim; return []; },
        };
      },
    },
  };
  vm.runInNewContext(readFileSync(resolve(web, "public/sw.js"), "utf8"), context);
  return {
    previous,
    activate: () => new Promise((done, reject) => events.activate({ waitUntil: (p) => p.then(done, reject) })),
    request(path, options = {}) {
      let response, background;
      events.fetch({
        request: {
          url: origin + path, method: "GET", mode: "same-origin", destination: "",
          headers: new Headers(), ...options,
        },
        respondWith: (p) => { response = p; }, waitUntil: (p) => { background = p; },
      });
      return { response, background };
    },
  };
}

test("worker purges old private caches and never serves private API, HTML or RSC across accounts", async () => {
  let account = "A";
  const sw = worker(async (_request, options) => {
    assert.equal(options.cache, "no-store");
    if (!account) throw Error("offline");
    return new Response("HTML " + account);
  });
  await sw.activate();
  assert.deepEqual([...sw.previous.keys()], ["unrelated"]);
  for (const user of ["A", "B", null]) {
    account = user;
    assert.equal(sw.request("/api/users/me/profile").response, undefined);
    assert.equal(sw.request("/chat?_rsc=x", { headers: new Headers({ RSC: "1" }) }).response, undefined);
    const res = await sw.request("/chat", { mode: "navigate" }).response;
    if (user) assert.equal(await res.text(), "HTML " + user);
    else {
      assert.equal(res.status, 503);
      assert.match(await res.text(), /You are offline/);
    }
  }
  assert.deepEqual([...sw.previous.keys()], ["unrelated"]);
});

test("worker respects private/no-store and serves public assets without waiting for eviction", async () => {
  let network = 0;
  let finishTrim;
  const trim = new Promise((done) => { finishTrim = done; });
  const sw = worker(async (req, options) => {
    network++;
    assert.equal(options.credentials, "omit");
    return new Response("image", { headers: {
      "Content-Type": "image/png",
      "Cache-Control": req.url.includes("private") ? "private" : req.url.includes("no-store") ? "no-store" : "public",
    } });
  }, trim);
  const image = { destination: "image" };
  try {
    const first = sw.request("/icon-192.png", image);
    const gate = new AbortController();
    const deadline = new Promise((_, reject) => {
      const id = setTimeout(() => reject(Error("response waited for cache eviction")), 500);
      gate.signal.addEventListener("abort", () => clearTimeout(id), { once: true });
    });
    try {
      assert.equal((await Promise.race([first.response, deadline])).status, 200);
    } finally { gate.abort(); }
    finishTrim();
    await first.background;
    await sw.request("/icon-192.png", image).response;
    assert.equal(network, 1);
    for (const path of ["/consultants/private.png", "/consultants/no-store.png"]) {
      for (let i = 0; i < 2; i++) {
        const pending = sw.request(path, image);
        await pending.response;
        await pending.background;
      }
    }
    assert.equal(network, 5);
    assert.equal(sw.request("/icon-192.png", { ...image, cache: "no-store" }).response, undefined);
    assert.equal(sw.request("/_next/image?url=/api/profile", image).response, undefined);
  } finally { finishTrim(); }
});

const routePath = "app/api/chat/conversations/route.ts";
const inboxPath = "lib/chat/fetch-conversations.ts";
function inboxRoute(file, { userId = "fixture", accessToken = "worker", humanError = false, workerError = false,
  rooms = [], archivedRooms = [], archiveError = false, workerArchived = false, legacyWorker = false, gate, ms = 0 } = {}) {
  const calls = [];
  const auth = async () => { calls.push("auth"); return { userId, accessToken }; };
  const deps = {
    "next/server": { NextResponse },
    "server-only": {},
    "@zeal/database/server": {
      createAdminClient: () => ({}),
      createServerClientFromCookies: async () => ({
        from(table) {
          assert.equal(table, "ConversationArchive");
          return { select: () => ({ eq: (column, id) => {
            assert.equal(column, "userId");
            assert.equal(id, userId);
            return { order: () => ({ range: async (from, to) => archiveError
              ? { error: { code: "PGRST205" } } : { data: archivedRooms.slice(from, to + 1) } }) };
          } }) };
        },
        rpc(name) {
          const response = (async () => {
            calls.push(name === "human_chat_inbox_summary" ? "summary" : "rpc");
            if (gate) await gate;
            if (ms) await delay(ms);
            return humanError ? { error: { code: "mock" } } : { data: name === "human_chat_inbox_summary" ? [] : rooms };
          })();
          return Object.assign(response, { range: async (from, to) => {
            const result = await response;
            return result.error ? result : { data: result.data.slice(from, to + 1) };
          } });
        },
      }),
    },
    "@/lib/auth/access-token": { resolveWorkerAuth: auth },
    "@/lib/chat/worker": { listConversations: async () => {
      calls.push("worker");
      if (gate) await gate;
      if (ms) await delay(ms);
      if (workerError) throw Error("offline");
      return { conversations: [{ conversationId: "ai-fixture", createdAt: "2026-01-01", consultantId: "bot",
        isArchived: legacyWorker ? undefined : workerArchived }] };
    } },
  };
  // Compile the loader once so handler timings isolate transport fixture work.
  deps["@/lib/chat/conversation-id"] = load("lib/chat/conversation-id.ts", deps);
  deps["@/lib/chat/fetch-conversations"] = load(inboxPath, deps);
  deps["@/lib/chat/maintenance"] = load("lib/chat/maintenance.ts", deps);
  deps["@/lib/api/request-timing"] = load("lib/api/request-timing.ts", deps, { process, performance });
  const { GET } = load(file, deps, { URL });
  return { get: (search = "") => GET(new Request(`${origin}/api/chat/conversations${search}`)), calls };
}

test("archive-aware inbox returns persisted flags for AI and experts and reports upstream errors", async () => {
  const rooms = [{ id: "human-fixture", partners: [], lastMessageAt: "2026-02-01" }];
  const fixture = inboxRoute(routePath, { rooms, archivedRooms: [{ conversationId: "human-fixture" }], workerArchived: true });
  const response = await fixture.get("?includeArchived=1");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual((await response.json()).items.map(({ sessionId, isArchived }) => [sessionId, isArchived]),
    [["human-fixture", true], ["ai-fixture", true]]);
  assert.equal((await inboxRoute(routePath, { userId: null }).get("?includeArchived=1")).status, 401);
});

test("archive rollout gaps leave the inbox readable without reporting an archive count", async () => {
  const rooms = [{ id: "human-fixture", partners: [] }];
  const response = await inboxRoute(routePath, { rooms, archiveError: true, legacyWorker: true }).get("?includeArchived=1");
  assert.equal(response.status, 200);
  const { items, archiveUnavailable, inboxIncomplete } = await response.json();
  assert.deepEqual(items.map(({ sessionId, isArchived }) => [sessionId, isArchived]), [
    ["ai-fixture", undefined], ["human-fixture", undefined],
  ]);
  assert.equal(archiveUnavailable, true);
  assert.equal(inboxIncomplete, undefined);

  const partial = await inboxRoute(routePath, { rooms, workerError: true }).get("?includeArchived=1");
  assert.equal(partial.status, 200);
  const body = await partial.json();
  assert.deepEqual(body.items.map(({ sessionId }) => sessionId), ["human-fixture"]);
  assert.equal(body.inboxIncomplete, true);
  assert.equal((await inboxRoute(routePath, { humanError: true, workerError: true }).get("?includeArchived=1")).status, 503);
});

test("archive-aware inbox includes expert rooms and archive rows beyond the first page", async () => {
  const rooms = Array.from({ length: 502 }, (_, index) => ({ id: "human-" + index, partners: [] }));
  const fixture = inboxRoute(routePath, { rooms, archivedRooms: rooms.map(({ id }) => ({ conversationId: id })) });
  const response = await fixture.get("?includeArchived=1");
  assert.equal(response.status, 200);
  const { items } = await response.json();
  assert.equal(items.filter(({ isArchived }) => isArchived).length, 502);
  assert.equal(items.find(({ sessionId }) => sessionId === "human-501").isArchived, true);
});

test("inbox starts both reads after auth, preserves AI fallback and distinguishes a failed human RPC", async () => {
  let release;
  const gate = new Promise((done) => { release = done; });
  const rooms = [{ id: "human-fixture", partners: [], lastMessageAt: "2026-02-01" }];
  const f = inboxRoute(routePath, { gate, rooms });
  const pending = f.get();
  try {
    await new Promise((done) => setImmediate(done));
    assert.equal(f.calls[0], "auth");
    assert.deepEqual(f.calls.slice(1).sort(), ["rpc", "summary", "worker"]);
  } finally { release(); }
  const ok = await pending;
  assert.equal(ok.headers.get("cache-control"), "private, no-store");
  assert.deepEqual((await ok.json()).items.map(({ sessionId }) => sessionId), ["human-fixture", "ai-fixture"]);

  const fallback = inboxRoute(routePath, { workerError: true, rooms });
  assert.deepEqual((await (await fallback.get()).json()).items.map(({ sessionId }) => sessionId), ["human-fixture"]);
  const empty = inboxRoute(routePath, { accessToken: null });
  assert.deepEqual(await (await empty.get()).json(), { items: [] });

  const failed = inboxRoute(routePath, { humanError: true });
  assert.equal((await failed.get()).status, 503);
  const denied = inboxRoute(routePath, { userId: null });
  assert.equal((await denied.get()).status, 401);
  assert.deepEqual(denied.calls, ["auth"]);
});

function inboxHook(file, fetch) {
  const slots = [];
  let cursor = 0;
  let effects = [];
  let dirty = false;
  const slot = (initial) => {
    const i = cursor++;
    if (!(i in slots)) slots[i] = initial;
    return i;
  };
  const react = {
    useState(initial) {
      const i = slot(initial);
      return [slots[i], (value) => {
        slots[i] = typeof value === "function" ? value(slots[i]) : value;
        dirty = true;
      }];
    },
    useRef: (initial) => slots[slot({ current: initial })],
    useCallback: (fn, deps) => {
      const i = slot({ fn, deps });
      if (deps.some((dep, index) => dep !== slots[i].deps[index])) slots[i] = { fn, deps };
      return slots[i].fn;
    },
    useEffect(fn, deps) {
      const i = slot(null);
      if (!slots[i] || deps.some((dep, index) => dep !== slots[i].deps[index])) {
        effects.push(() => {
          slots[i]?.cleanup?.();
          slots[i] = { deps, cleanup: fn() };
        });
      }
    },
  };
  const listener = { addEventListener() {}, removeEventListener() {} };
  const useConversations = load(file, {
    react, "@zeal/realtime": { useChannel() {}, useConnection: () => "disconnected", channels: { userInbox: (id) => id } },
    "@/lib/chat/human-messages": load("lib/chat/human-messages.ts", {}),
  }, { fetch, setInterval: () => 1, clearInterval() {}, window: listener, document: listener }).useConversations;
  return (id) => {
    let result;
    do {
      dirty = false;
      cursor = 0;
      effects = [];
      result = useConversations(id);
    } while (dirty);
    effects.forEach((effect) => effect());
    return result;
  };
}

test("refreshes coalesce and account changes abort and ignore the previous inbox", async () => {
  const pending = [];
  const render = inboxHook("hooks/useConversations.ts", (_url, { signal }) =>
    new Promise((done) => pending.push({ signal, done })));
  const first = render("A");
  const one = first.refresh();
  const two = first.refresh();
  assert.equal(one, two);
  await Promise.resolve();
  assert.equal(pending.length, 1);
  pending[0].done(Response.json({ items: [{ sessionId: "A" }] }));
  await one;
  assert.equal(render("A").conversations[0].sessionId, "A");

  const old = first.refresh();
  await Promise.resolve();
  const second = render("B");
  assert.equal(second.conversations.length, 0);
  await Promise.resolve();
  assert.equal(pending[1].signal.aborted, true);
  pending[1].done(Response.json({ items: [{ sessionId: "stale A" }] }));
  pending[2].done(Response.json({ items: [{ sessionId: "B" }] }));
  await Promise.all([old, second.refresh()]);
  assert.equal(render("B").conversations[0].sessionId, "B");
  assert.equal(render("").conversations.length, 0);
});

test("a post-archive refresh supersedes the stale inbox poll", async () => {
  const pending = [];
  const render = inboxHook("hooks/useConversations.ts", (_url, { signal }) =>
    new Promise((done) => pending.push({ signal, done })));
  const inbox = render("member");
  const poll = inbox.refresh();
  await Promise.resolve();
  const updated = inbox.refresh({ supersede: true });
  await Promise.resolve();
  assert.equal(pending[0].signal.aborted, true);
  pending[1].done(Response.json({ items: [{ sessionId: "room", isArchived: true }] }));
  await updated;
  pending[0].done(Response.json({ items: [{ sessionId: "room", isArchived: false }] }));
  await poll;
  assert.equal(render("member").conversations[0].isArchived, true);
});

if (process.env.ZEAL_INBOX_BENCHMARK_DIR) {
  test("matched controlled API and client request replay", async () => {
    const dir = process.env.ZEAL_INBOX_BENCHMARK_DIR;
    for (const [name, route, hook] of [
      ["before", resolve(dir, "route-before.ts"), resolve(dir, "hook-before.ts")],
      ["after", routePath, "hooks/useConversations.ts"],
    ]) {
      const f = inboxRoute(route, { ms: 40 });
      await f.get();
      const elapsed = [];
      f.calls.length = 0;
      for (let i = 0; i < 7; i++) {
        const start = performance.now();
        assert.equal((await f.get()).status, 200);
        elapsed.push(performance.now() - start);
      }
      let requests = 0;
      const state = inboxHook(hook, async () => { requests++; await delay(40); return Response.json({ items: [] }); })("member");
      await Promise.all(Array.from({ length: 5 }, () => state.refresh()));
      elapsed.sort((a, b) => a - b);
      console.log(name, {
        handlerMs: elapsed.map((ms) => Number(ms.toFixed(1))), upstreamPerHandler: f.calls.length / 7,
        browserRequestsForMountAndFiveRefreshes: requests,
      });
    }
  });
}
