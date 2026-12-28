const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");
const { transpileModule, ModuleKind, ScriptTarget, JsxEmit } = require("typescript");

const path = resolve(__dirname, "../../../packages/realtime/src/client.ts");
const tick = () => new Promise((done) => setImmediate(done));

function fixture(source, { delayedRemoval = false } = {}) {
  const events = { window: new Map(), document: new Map() };
  function target(name) {
    const entries = events[name];
    return {
      addEventListener(type, fn) {
        if (!entries.has(type)) entries.set(type, new Set());
        entries.get(type).add(fn);
      },
      removeEventListener(type, fn) { entries.get(type)?.delete(fn); },
      emit(type) { for (const fn of entries.get(type) ?? []) fn(); },
    };
  }
  const window = target("window");
  const document = Object.assign(target("document"), { visibilityState: "visible" });
  const timers = new Map();
  let timerId = 0;
  const schedule = (fn) => { timers.set(++timerId, fn); return timerId; };
  const topics = new Map();
  const pendingRemovals = [];
  const stats = { created: 0, subscribes: 0, removals: 0, tracks: 0 };
  const sdk = {
    channel(topic) {
      if (topics.has(topic)) return topics.get(topic);
      stats.created++;
      const bindings = new Map();
      let callback;
      const channel = {
        on(_type, { event }, fn) {
          if (!bindings.has(event)) bindings.set(event, []);
          bindings.get(event).push(fn);
          return channel;
        },
        subscribe(fn) {
          stats.subscribes++;
          if (!callback) callback = fn;
          return channel;
        },
        unsubscribe() {
          stats.removals++;
          const finish = () => { topics.delete(topic); callback?.("CLOSED"); };
          if (!delayedRemoval) {
            finish();
            return Promise.resolve("ok");
          }
          return new Promise((done) => pendingRemovals.push(() => { finish(); done("ok"); }));
        },
        track: () => { stats.tracks++; return Promise.resolve("ok"); },
        untrack: () => Promise.resolve("ok"),
        presenceState: () => ({}),
        status: (status) => callback?.(status),
        emit(event, payload) { for (const fn of bindings.get(event) ?? []) fn({ payload }); },
      };
      topics.set(topic, channel);
      return channel;
    },
    removeChannel: (channel) => channel.unsubscribe(),
  };
  const exports = {};
  vm.runInNewContext(transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  }).outputText, {
    exports, require: () => ({ createClient: () => sdk }), window, document, navigator: { onLine: true },
    __ZEAL_SUPABASE_BROWSER__: sdk, console: { warn() {}, error() {} },
    setTimeout: schedule, clearTimeout: (id) => timers.delete(id),
    setInterval: schedule, clearInterval: (id) => timers.delete(id),
  });
  return {
    api: exports, topics, stats, timers, pendingRemovals, window, document,
    listenerCount: () => [...Object.values(events)].flatMap((group) => [...group.values()]).reduce((sum, set) => sum + set.size, 0),
    fireTimers() {
      const batch = [...timers.values()];
      timers.clear();
      batch.forEach((fn) => fn());
    },
  };
}

function measure(source) {
  const f = fixture(source);
  let received = 0;
  const a = f.api.subscribe("user:A:inbox", "*", () => received++);
  const a2 = f.api.subscribe("user:A:inbox", "*", () => received++);
  const b = f.api.subscribe("system:health", "*", () => {});
  const aChannel = f.topics.get("user:A:inbox");
  aChannel.status("SUBSCRIBED");
  f.topics.get("system:health").status("SUBSCRIBED");
  aChannel.emit("INSERT", { id: "message" });
  aChannel.emit("INSERT", { id: "message" });
  const initial = f.stats.subscribes;
  for (let i = 0; i < 12; i++) {
    aChannel.status("CHANNEL_ERROR");
    f.fireTimers();
  }
  f.window.emit("online");
  f.fireTimers();
  const extraSubscribes = f.stats.subscribes - initial;
  aChannel.status("SUBSCRIBED");
  aChannel.status("CHANNEL_ERROR");
  const pendingBeforeUnmount = f.timers.size;
  a();
  a2();
  b();
  return {
    initialSubscribes: initial, extraSubscribes, received, pendingBeforeUnmount,
    timersAfterUnmount: f.timers.size, listenersAfterUnmount: f.listenerCount(), topicsAfterUnmount: f.topics.size,
  };
}

function measureCleanup(source) {
  const presence = fixture(source);
  presence.api.subscribePresence("room", "A", () => {});
  const presenceIntervals = presence.timers.size;
  presence.api.disconnectAll();

  const nav = fixture(source, { delayedRemoval: true });
  const off = nav.api.subscribe("room:shared:messages", "*", () => {});
  off();
  let received = 0;
  nav.api.subscribe("room:shared:messages", "*", () => received++);
  const subscriptionsDuringLeave = nav.stats.subscribes;
  nav.topics.get("room:shared:messages").emit("INSERT", { id: "late-old" });
  return {
    presenceIntervals, presenceIntervalsAfterDisconnect: presence.timers.size,
    presenceTopicsAfterDisconnect: presence.topics.size,
    subscriptionsDuringLeave, lateOldCallbacks: received,
  };
}

if (process.env.ZEAL_REALTIME_BASELINE) {
  test("controlled baseline", () => {
    const before = readFileSync(process.env.ZEAL_REALTIME_BASELINE, "utf8");
    const after = readFileSync(path, "utf8");
    const measuredBefore = { ...measure(before), ...measureCleanup(before) };
    const measuredAfter = { ...measure(after), ...measureCleanup(after) };
    console.log("before", measuredBefore);
    console.log("after", measuredAfter);
    assert.equal(measuredBefore.extraSubscribes, 21);
    assert.equal(measuredAfter.extraSubscribes, 0);
    assert.equal(measuredAfter.received, measuredBefore.received);
    assert.equal(measuredAfter.timersAfterUnmount, 0);
    assert.equal(measuredAfter.listenersAfterUnmount, 0);

  });
}

const current = readFileSync(path, "utf8");

test("SDK recovery only rejoins failed topics and duplicate broadcasts dispatch once per listener", () => {
  const f = fixture(current);
  let exact = 0, wildcard = 0, other = 0;
  const off = f.api.subscribe("room:A", "INSERT", () => exact++);
  const offWildcard = f.api.subscribe("room:A", "*", () => wildcard++);
  const offOther = f.api.subscribe("room:B", "*", () => other++);
  const a = f.topics.get("room:A");
  const b = f.topics.get("room:B");
  a.status("SUBSCRIBED");
  b.status("SUBSCRIBED");
  assert.equal(f.api.getConnectionState(), "connected");
  a.status("CHANNEL_ERROR");
  b.status("SUBSCRIBED");
  assert.equal(f.api.getConnectionState(), "reconnecting");
  for (let i = 0; i < 12; i++) {
    a.status("TIMED_OUT");
    f.fireTimers();
    f.window.emit("online");
    f.document.emit("visibilitychange");
  }
  assert.equal(f.stats.subscribes, 2);
  assert.equal(f.timers.size, 0);
  a.status("SUBSCRIBED"); // Simulated SDK rejoin callback, not a second subscribe().
  assert.equal(f.api.getConnectionState(), "connected");
  assert.equal(f.api.getConnectionQuality().reconnectCount, 1);
  a.emit("INSERT", { id: "same" });
  a.emit("INSERT", { id: "same" });
  b.emit("INSERT", { id: "same" });
  assert.deepEqual([exact, wildcard, other], [1, 1, 1]);
  off(); off(); offWildcard(); offOther();
  assert.equal(f.api.getConnectionState(), "disconnected");
  assert.equal(f.stats.removals, 2);
  assert.equal(f.listenerCount(), 0);
});

test("navigation waits for SDK removal before reusing a topic and ignores late old callbacks", async () => {
  const f = fixture(current, { delayedRemoval: true });
  const offOld = f.api.subscribe("room:shared", "*", () => assert.fail("old listener fired"));
  const oldChannel = f.topics.get("room:shared");
  oldChannel.status("SUBSCRIBED");
  offOld();
  let received = 0;
  const offNew = f.api.subscribe("room:shared", "*", () => received++);
  offOld();
  oldChannel.status("CHANNEL_ERROR");
  oldChannel.emit("INSERT", { id: "id" });
  assert.equal(f.api.getConnectionState(), "connecting");
  assert.equal(f.stats.subscribes, 1);
  assert.equal(received, 0);
  f.pendingRemovals.shift()();
  await tick();
  const fresh = f.topics.get("room:shared");
  assert.notEqual(fresh, oldChannel);
  fresh.status("SUBSCRIBED");
  fresh.emit("INSERT", { id: "id" });
  assert.equal(received, 1);
  offNew();
  f.pendingRemovals.shift()();
  await tick();
  assert.equal(f.topics.size, 0);
  assert.equal(f.api.getConnectionQuality().totalListeners, 0);
});

test("presence waits for join without polling and global teardown releases its resources", () => {
  const f = fixture(current);
  const handle = f.api.subscribePresence("room", "A", () => {});
  const channel = f.topics.get("presence:room");
  handle.track({ typing: true });
  channel.status("TIMED_OUT");
  f.fireTimers();
  assert.equal(f.stats.tracks, 0);
  assert.equal(f.timers.size, 0);
  channel.status("SUBSCRIBED");
  assert.equal(f.stats.tracks, 1);
  f.api.disconnectAll();
  handle.track({ typing: false });
  handle.unsubscribe();
  assert.equal(f.stats.tracks, 1);
  assert.equal(f.topics.size, 0);
  assert.equal(f.timers.size, 0);
});

test("account-scoped provider rekeys its subscriptions and rejects late events for the prior user", () => {
  const source = readFileSync(resolve(__dirname, "../components/providers/RealtimeProvider.tsx"), "utf8");
  const exports = {};
  let authUser = { id: "A" };
  let storeUser = { id: "A" };
  const hooks = [];
  const updates = [];
  const useAppStore = (select) => select({
    setWallet: (value) => updates.push(value),
    updateUser: (value) => updates.push(value),
    addNotification: (value) => updates.push(value),
  });
  useAppStore.getState = () => ({ user: storeUser });
  const element = (type, props, key) => ({ type, props, key });
  const deps = {
    react: { createContext: () => ({ Provider: "provider" }), useMemo: (fn) => fn() },
    "react/jsx-runtime": { jsx: element, jsxs: element },
    "@zeal/realtime": {
      useConnection: () => "connected", useChannel: (opts) => hooks.push(opts),
      channels: { userWallet: (id) => id + ":wallet", userProfile: (id) => id + ":profile", userNotifications: (id) => id + ":notice" },
    },
    "@/lib/store/appStore": { useAppStore },
    "./SupabaseAuthProvider": { useAuth: () => ({ user: authUser }) },
  };
  vm.runInNewContext(transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, jsx: JsxEmit.ReactJSX },
  }).outputText, { exports, require: (name) => deps[name] });
  const mountAccount = () => {
    const account = exports.RealtimeProvider({ children: "route" }).props.children[0];
    if (account) account.type(account.props);
    return account?.key;
  };
  assert.equal(mountAccount(), "A");
  assert.deepEqual(hooks.map(({ channel }) => channel), ["A:wallet", "A:profile", "A:notice"]);
  authUser = storeUser = { id: "B" };
  assert.equal(mountAccount(), "B");
  hooks[1].onMessage({ record: { name: "Old account" } });
  hooks[4].onMessage({ record: { name: "Current account" } });
  authUser = storeUser = null;
  assert.equal(mountAccount(), undefined);
  hooks[4].onMessage({ record: { name: "Logged out account" } });
  assert.equal(updates.length, 1);
  assert.equal(updates[0].name, "Current account");
});

test("admin bus moves from online to reconnecting and offline, then recovers", async () => {
  const statuses = [];
  const sockets = [];
  let retry;
  let heartbeat;
  let dispose;
  const target = resolve(__dirname, "../lib/realtime/useAdminLiveBus.ts");
  const { outputText } = transpileModule(readFileSync(target, "utf8"), {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  const exports = {};
  const modules = {
    react: {
      useEffect: (effect) => { dispose = effect(); },
      useState: (value) => [value, (next) => {
        if (typeof next === "string") statuses.push(next);
      }],
    },
    "@zeal/realtime": {
      getRealtimeClient: () => ({
        auth: { getSession: async () => ({ data: { session: { access_token: "fixture" } } }) },
      }),
    },
  };
  vm.runInNewContext(outputText, {
    exports, require: (name) => modules[name], URL, navigator: { onLine: true },
    process: { env: { NEXT_PUBLIC_ADMIN_BUS_URL: "http://localhost:8790" } },
    WebSocket: class {
      constructor(url) {
        assert.equal(url, "ws://localhost:8790/ws/admin?token=fixture");
        sockets.push(this);
      }
      send(message) { this.lastSent = message; }
      close(code) { this.closed = code; }
    },
    setTimeout(callback, delay) { retry = { callback, delay }; return 1; },
    clearTimeout() { retry = undefined; },
    setInterval(callback) { heartbeat = callback; return 2; },
    clearInterval() { heartbeat = undefined; },
  });

  exports.useAdminLiveBus();
  await tick();
  sockets.at(-1).onopen();
  assert.equal(statuses.at(-1), "live");
  for (const delay of [500, 1000, 2000, 4000, 8000, 15_000]) {
    sockets.at(-1).onclose({ code: 1006 });
    assert.equal(retry.delay, delay);
    assert.equal(statuses.at(-1), delay === 15_000 ? "offline" : "reconnecting");
    const { callback } = retry;
    retry = undefined;
    callback();
    await tick();
  }
  sockets.at(-1).onopen();
  assert.equal(statuses.at(-1), "live");
  const recovered = sockets.at(-1);
  heartbeat();
  assert.equal(recovered.lastSent, "ping");
  recovered.onmessage({ data: '{"type":"pong"}' });
  heartbeat();
  assert.equal(statuses.at(-1), "live");
  heartbeat();
  assert.equal(recovered.closed, 4000);
  assert.equal(statuses.at(-1), "reconnecting");
  assert.equal(heartbeat, undefined);
  const reconnect = retry.callback;
  retry = undefined;
  reconnect();
  await tick();
  sockets.at(-1).onclose({ code: 1008 });
  assert.equal(statuses.at(-1), "unauthorized");
  dispose();
  assert.equal(retry, undefined);
});
