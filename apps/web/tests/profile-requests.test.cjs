const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");

const web = resolve(__dirname, "..");
const tick = () => new Promise((done) => setImmediate(done));

function load(source, globals) {
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, AbortController, ...globals });
  return exports;
}

function transport() {
  const requests = [];
  function fetch(url, options) {
    assert.equal(options.cache, "no-store");
    return new Promise((done) => requests.push({
      url, signal: options.signal,
      respond: (data, status = 200) => done(Response.json(data, { status })),
    }));
  }
  return { requests, fetch };
}

function roleFixture(source = readFileSync(resolve(web, "hooks/useAdminRole.ts"), "utf8")) {
  const { requests, fetch } = transport();
  const window = new EventTarget();
  const document = new EventTarget();
  document.visibilityState = "visible";
  let counter = 0;
  const timers = new Map();
  let stored;
  let cleanup;
  let nextEffect;
  let previousId = Symbol("unmounted");
  const react = {
    useEffect(callback, [id]) {
      if (previousId !== id) {
        previousId = id;
        nextEffect = callback;
      }
    },
    useState(initial) {
      if (stored === undefined) stored = initial;
      return [stored, (next) => { stored = next; }];
    },
  };
  const { useAdminRole } = load(source, {
    require: () => react, ...react, fetch, window, document,
    setInterval: (fn, ms) => { assert.equal(ms, 30000); timers.set(++counter, fn); return counter; },
    clearInterval: (id) => timers.delete(id),
  });
  return {
    requests,
    render(id) {
      const role = useAdminRole(id);
      if (nextEffect) {
        cleanup?.();
        cleanup = nextEffect();
        nextEffect = null;
      }
      return role;
    },
    unmount: () => cleanup?.(),
    focus: () => window.dispatchEvent(new Event("focus")),
    poll: () => { for (const fn of [...timers.values()]) fn(); },
    visibility(next) {
      document.visibilityState = next;
      document.dispatchEvent(new Event("visibilitychange"));
    },
  };
}

test("role polling coalesces, pauses while hidden and refreshes on return", async () => {
  const f = roleFixture();
  assert.equal(f.render("A"), null);
  f.focus();
  f.poll();
  assert.equal(f.requests.length, 1);
  f.requests[0].respond({ role: "ADMIN" });
  await tick();
  assert.equal(f.render("A"), "ADMIN");
  f.visibility("hidden");
  f.focus();
  f.poll();
  assert.equal(f.requests.length, 1);
  f.visibility("visible");
  f.focus();
  assert.equal(f.requests.length, 2);
  f.requests[1].respond({ role: null });
  await tick();
  assert.equal(f.render("A"), null);
  f.unmount();
});

test("role errors recover and old account or unmounted responses are ignored", async () => {
  const f = roleFixture();
  f.render("A");
  f.requests[0].respond({ role: "ADMIN" });
  await tick();
  f.focus();
  f.requests[1].respond({}, 500);
  await tick();
  assert.equal(f.render("A"), "ADMIN");
  f.poll();
  f.requests[2].respond({}, 403);
  await tick();
  assert.equal(f.render("A"), null);
  f.focus();
  assert.equal(f.render("B"), null);
  assert.equal(f.requests[3].signal.aborted, true);
  f.requests[3].respond({ role: "SUPER_ADMIN" });
  f.requests[4].respond({ role: "CLIENT_ADMIN" });
  await tick();
  assert.equal(f.render("B"), "CLIENT_ADMIN");
  f.focus();
  assert.equal(f.render(null), null);
  assert.equal(f.requests[5].signal.aborted, true);
  f.requests[5].respond({ role: "ADMIN" });
  await tick();
  assert.equal(f.render(null), null);
  f.render("B");
  f.unmount();
  assert.equal(f.requests[6].signal.aborted, true);
});

const profileSource = readFileSync(resolve(web, "lib/profile/self-profile-request.ts"), "utf8");

test("concurrent profile work is shared per account and settled reads stay fresh", async () => {
  const { requests, fetch } = transport();
  const { createSelfProfileRequest } = load(profileSource, { fetch });
  const a = createSelfProfileRequest("A");
  const first = a.get();
  assert.equal(first, a.get());
  requests[0].respond({ user: { id: "A" } });
  assert.equal((await first).data.user.id, "A");

  const next = a.get();
  assert.notEqual(next, first);
  requests[1].respond({}, 500);
  assert.equal((await next).status, 500);
  const retry = a.get();
  requests[2].respond({ user: { id: "A", avatar: "changed" } });
  assert.equal((await retry).data.user.avatar, "changed");
});

test("profile scopes reject stale and mismatched responses on account transition", async () => {
  const { requests, fetch } = transport();
  const { createSelfProfileRequest } = load(profileSource, { fetch });
  const a = createSelfProfileRequest("A");
  const old = a.get();
  a.cancel();
  const b = createSelfProfileRequest("B");
  const fresh = b.get();
  assert.equal(requests[0].signal.aborted, true);
  requests[0].respond({ user: { id: "A" } });
  requests[1].respond({ user: { id: "A" } });
  await assert.rejects(old, { name: "AbortError" });
  await assert.rejects(fresh, /identity mismatch/);
  assert.equal((await createSelfProfileRequest(null).get()).status, 401);
  assert.equal(requests.length, 2);
});

if (process.env.ZEAL_PROFILE_POLL_BASELINE) {
  test("matched controlled request counts", async () => {
    const oldNav = readFileSync(resolve(process.env.ZEAL_PROFILE_POLL_BASELINE, "nav-before.tsx"), "utf8");
    const from = oldNav.indexOf("  const [adminRole,");
    const to = oldNav.indexOf("  useEffect(() => {\n    const header", from);
    assert(from > 0 && to > from);
    const baseline = "export function useAdminRole(userId: string | null) {\n"
      + oldNav.slice(from, to) + "\nreturn adminRole;\n}";
    const metrics = {};
    for (const [version, source] of [["before", baseline], ["after", undefined]]) {
      const f = roleFixture(source);
      const counts = {};
      let offset = 0;
      async function stage(name, action) {
        action();
        const batch = f.requests.slice(offset);
        counts[name] = batch.length;
        offset = f.requests.length;
        batch.forEach((r) => r.respond({ role: "ADMIN" }));
        await tick();
      }
      await stage("mount", () => f.render("A"));
      await stage("overlap", () => { f.focus(); f.focus(); f.poll(); });
      await stage("navigationSameShell", () => { f.render("A"); f.render("A"); });
      await stage("hiddenThreeTicks", () => { f.visibility("hidden"); f.poll(); f.poll(); f.poll(); });
      await stage("visibleAndFocus", () => { f.visibility("visible"); f.focus(); });
      await stage("switchAndLogout", () => { f.render("B"); f.render(null); });
      f.unmount();
      metrics[version] = counts;
    }
    assert.deepEqual(metrics.before, {
      mount: 1, overlap: 3, navigationSameShell: 0, hiddenThreeTicks: 3, visibleAndFocus: 1, switchAndLogout: 1,
    });
    assert.deepEqual(metrics.after, {
      mount: 1, overlap: 1, navigationSameShell: 0, hiddenThreeTicks: 0, visibleAndFocus: 1, switchAndLogout: 1,
    });
    console.log("role requests", metrics);

    const profileMetrics = {};
    for (const old of [true, false]) {
      const { requests, fetch } = transport();
      const { createSelfProfileRequest } = load(profileSource, { fetch });
      const scope = createSelfProfileRequest("A");
      const read = old ? () => fetch("/api/users/me/profile", { cache: "no-store" }) : scope.get;
      const mount = [read(), read()];
      const initial = requests.length;
      requests.forEach((r) => r.respond({ user: { id: "A" } }));
      await Promise.all(mount);
      for (let i = 0; i < 3; i++) {
        const result = read();
        requests.at(-1).respond({ user: { id: "A" } });
        await result;
      }
      profileMetrics[old ? "before" : "after"] = { concurrentMount: initial, sequentialNavigations: requests.length - initial };
    }
    assert.deepEqual(profileMetrics, {
      before: { concurrentMount: 2, sequentialNavigations: 3 },
      after: { concurrentMount: 1, sequentialNavigations: 3 },
    });
    console.log("profile requests", profileMetrics);
  });
}
