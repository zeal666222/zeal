const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { transpileModule, ModuleKind, ScriptTarget, JsxEmit } = require("typescript");

function load(file, dependencies, globals) {
  const { outputText } = transpileModule(readFileSync(join(__dirname, "..", file), "utf8"), {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, jsx: JsxEmit.ReactJSX },
    fileName: file,
  });
  const exports = {};
  runInNewContext(outputText, {
    exports, AbortController, console, ...globals,
    require(name) {
      assert.ok(Object.hasOwn(dependencies, name), name);
      return dependencies[name];
    },
  });
  return exports;
}

function renderHooks() {
  let cursor = 0;
  const state = [];
  const effects = [];
  const pending = [];
  return {
    react: {
      useState(initial) {
        const index = cursor++;
        if (!(index in state)) state[index] = initial;
        return [state[index], (next) => { state[index] = typeof next === "function" ? next(state[index]) : next; }];
      },
      useRef(initial) {
        const index = cursor++;
        return state[index] ??= { current: initial };
      },
      useEffect(effect, deps) {
        const index = cursor++;
        if (!effects[index] || deps.some((dep, i) => dep !== effects[index].deps[i])) {
          pending.push(() => {
            effects[index]?.cleanup?.();
            effects[index] = { deps, cleanup: effect() };
          });
        }
      },
      useCallback(callback, deps) {
        const index = cursor++;
        if (!state[index] || deps.some((dep, i) => dep !== state[index].deps[i])) state[index] = { deps, callback };
        return state[index].callback;
      },
    },
    render(component) {
      cursor = 0;
      const value = component();
      pending.splice(0).forEach((effect) => effect());
      return value;
    },
  };
}

function buttons(node) {
  if (!node || typeof node !== "object") return [];
  if (node.type === "button") return [node.props];
  return [node.props?.children].flat().flatMap(buttons);
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("a stale consent click refreshes the snapshot and a separate click records only the choice", async () => {
  const { render, react } = renderHooks();
  const writes = [];
  const refreshes = [];
  const recorded = [];
  const element = (type, props) => ({ type, props });
  const { ProfileAuthorizationCard } = load("components/chat/ProfileAuthorizationCard.tsx", {
    react, "react/jsx-runtime": { jsx: element, jsxs: element },
  }, {
    async fetch(url, options) {
      assert.equal(url, "/api/profile/birth");
      assert.equal(options.method, "PUT");
      const request = JSON.parse(options.body);
      writes.push(request);
      return request.expectedRevision === 3 ? Response.json({}, { status: 409 }) : Response.json({ revision: 5 });
    },
  });
  const card = (revision) => buttons(render(() => ProfileAuthorizationCard({
    revision,
    onRecorded: (value) => recorded.push(value),
    refreshProfile: async (minimumRevision) => { refreshes.push(minimumRevision); return true; },
  })));

  card(3)[0].onClick();
  await tick();
  assert.deepEqual(writes, [{ expectedRevision: 3, shareWithConsultants: true }]);
  assert.deepEqual(refreshes, [4]);
  assert.deepEqual(recorded, []);
  assert.ok(card(3)[0].disabled);
  assert.equal(card(4)[1].disabled, false);
  card(4)[1].onClick();
  await tick();
  assert.deepEqual(writes[1], { expectedRevision: 4, shareWithConsultants: false });
  assert.deepEqual(recorded, [5]);
  assert.ok(card(4)[0].disabled);
});

test("a late mount response cannot restore stale consent after a revision event", async () => {
  const { render, react } = renderHooks();
  const reads = [];
  const sync = load("lib/chat/seeker-sync.ts", {}, {});
  const { useRoomIntake } = load("lib/chat/use-room-intake.ts", { react, "./seeker-sync": sync }, {
    fetch(url, options) {
      assert.equal(url, "/api/chat/intake");
      assert.equal(options.cache, "no-store");
      return new Promise((resolve) => reads.push(resolve));
    },
  });
  const view = () => render(() => useRoomIntake(true, "ai-room"));
  const initial = view();
  const refreshed = initial.refreshPrefill(5);
  const response = (revision, shareWithConsultants) =>
    Response.json({ intake: { revision, missing: [] }, existingProfile: { shareWithConsultants } });
  reads[1](response(5, false));
  assert.equal(await refreshed, true);
  reads[0](response(4, null));
  await tick();
  assert.equal(view().prefill.revision, 5);
  assert.equal(view().prefill.shareWithConsultants, false);

  const behind = view().refreshPrefill(6);
  reads[2](response(5, false));
  assert.equal(await behind, false);
  assert.equal(view().prefill.revision, 5);
});
