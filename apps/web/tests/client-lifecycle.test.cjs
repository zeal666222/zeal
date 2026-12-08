const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { transpileModule, JsxEmit, ModuleKind, ScriptTarget } = require("typescript");

function load(relativePath, dependencies, globals) {
  const source = readFileSync(join(__dirname, "..", relativePath), "utf8");
  const exports = {};
  runInNewContext(transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, jsx: JsxEmit.ReactJSX },
  }).outputText, {
    exports, AbortController, ...globals,
    require(id) {
      assert.ok(Object.hasOwn(dependencies, id), "Unexpected dependency " + id);
      return dependencies[id];
    },
  });
  return exports;
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("room socket reads the current callback and cleans up pings, retries and pending tickets", async () => {
  let state = null;
  let ref;
  let layout;
  let effect;
  const calls = [];
  const sockets = [];
  const timers = new Map();
  let timerId = 0;
  function schedule(fn, delay) {
    timers.set(++timerId, { fn, delay });
    return timerId;
  }
  class Socket {
    static OPEN = 1;
    readyState = Socket.OPEN;
    constructor(url) { this.url = url; sockets.push(this); }
    close() { this.closed = true; this.onclose?.(); }
  }

  const { useWorkerRoom } = load("hooks/use-worker-room.ts", {
    react: {
      useState: () => [state, (value) => { state = value; }],
      useRef: (value) => ref ??= { current: value },
      useEffect: (fn) => { effect = fn; },
      useLayoutEffect: (fn) => { layout = fn; },
    },
  }, {
    WebSocket: Socket,
    fetch(url, { signal }) {
      return new Promise((resolve) => calls.push({ url, signal, resolve }));
    },
    setInterval: schedule, setTimeout: schedule,
    clearInterval: (id) => timers.delete(id), clearTimeout: (id) => timers.delete(id),
  });

  const received = [];
  const render = (conversationId, onMessage) => {
    const status = useWorkerRoom({ conversationId, enabled: true, onMessage });
    layout();
    return status;
  };
  const deliver = (request, url) => request.resolve({ ok: true, json: async () => ({ url }) });
  const frame = { data: '{"type":"message","message":{"id":"message"}}' };
  render("room-a", () => received.push("original"));
  const cleanupA = effect();
  deliver(calls[0], "wss://fixture.invalid/a");
  await tick();
  sockets[0].onopen();
  assert.equal(timers.size, 1);
  assert.equal(render("room-a", () => received.push("updated")).connected, true);
  sockets[0].onmessage(frame);
  assert.deepEqual(received, ["updated"]);
  sockets[0].close();
  const [timer, retry] = [...timers.entries()][0];
  assert.equal(timers.size, 1, "closing clears the ping before reconnect");
  assert.equal(retry.delay, 500);
  timers.delete(timer);
  retry.fn();
  assert.equal(calls[1].url, "/api/chat/room-a/ws-ticket");

  assert.equal(render("room-b", () => received.push("other-room")).connected, false);
  sockets[0].onmessage(frame);
  assert.deepEqual(received, ["updated"]);
  cleanupA();
  assert.equal(calls[1].signal.aborted, true);
  const cleanupB = effect();
  deliver(calls[1], "wss://fixture.invalid/stale");
  deliver(calls[2], "wss://fixture.invalid/b");
  await tick();
  assert.equal(sockets.length, 2);
  assert.equal(sockets[1].url, "wss://fixture.invalid/b");
  cleanupB();
  assert.equal(sockets[1].closed, true);
  assert.equal(timers.size, 0);
});

test("consultant requests are scoped to the active query and ignore late results after cleanup", async () => {
  let effect;
  const calls = [];
  const updates = [];
  const element = (type, props, key) => ({ type, props, key });
  const { default: ConsultantCTA } = load("components/shared/ConsultantCTA.tsx", {
    react: {
      useState: (initial) => [initial, (value) => updates.push(value)],
      useEffect: (fn) => { effect = fn; },
    },
    "react/jsx-runtime": { jsx: element, jsxs: element },
    "framer-motion": { motion: { div: "motion.div" } },
    "lucide-react": { Users: "users", Loader2: "loader" },
    "next/link": { default: "link" },
  }, {
    fetch(url, { signal }) {
      return new Promise((resolve) => calls.push({ url, signal, resolve }));
    },
  });
  assert.equal(ConsultantCTA({ category: "tarot", active: false }), null);
  const tarot = ConsultantCTA({ category: "tarot" });
  const other = ConsultantCTA({ category: "numerology", limit: 3 });
  assert.notEqual(tarot.key, other.key);
  tarot.type(tarot.props);
  const stopTarot = effect();
  stopTarot();
  assert.equal(calls[0].signal.aborted, true);
  other.type(other.props);
  const stopOther = effect();
  calls[1].resolve({ ok: true, json: async () => ({ items: [{ id: "current" }] }) });
  calls[0].resolve({ ok: true, json: async () => ({ consultants: [{ id: "stale" }] }) });
  await tick();
  assert.match(calls[1].url, /category=numerology&online=true&limit=3$/u);
  assert.deepEqual(updates, [[{ id: "current" }]]);
  stopOther();
});
