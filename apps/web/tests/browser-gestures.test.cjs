const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { ModuleKind, ScriptTarget, transpileModule } = require("typescript");

function load(path, globals, react = {}) {
  const input = readFileSync(resolve(__dirname, "..", path), "utf8");
  const { outputText } = transpileModule(input, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  const exports = {};
  runInNewContext(outputText, { exports, require: () => react, ...globals });
  return exports;
}

test("loader and notification audio wait for genuine activation", () => {
  const listeners = new Map();
  const userActivation = { isActive: false };
  let contexts = 0;
  let resumes = 0;
  const sound = load("lib/sound.ts", {
    navigator: { userActivation },
    window: {
      localStorage: { getItem: () => "on" },
      addEventListener: (name, fn) => listeners.set(name, fn),
      removeEventListener: (name) => listeners.delete(name),
      AudioContext: class {
        state = "suspended";
        constructor() { contexts++; }
        async resume() { resumes++; }
      },
    },
  });
  sound.playLoaderTone();
  sound.playNotificationChime();
  listeners.get("click")({ isTrusted: false });
  assert.equal(contexts, 0);
  assert.equal(resumes, 0);
  userActivation.isActive = true;
  listeners.get("click")({ isTrusted: true });
  assert.equal(contexts, 1);
  assert.equal(resumes, 1);
});

test("PWA install is deferred until a user action and the event is consumed once", async () => {
  const listeners = new Map();
  const userActivation = { isActive: false };
  let prompts = 0;
  const { usePWA } = load("hooks/usePWA.ts", {
    navigator: {
      userActivation,
      serviceWorker: { register: async () => ({ active: null, addEventListener() {} }) },
    },
    window: { addEventListener: (name, fn) => listeners.set(name, fn) },
  }, {
    useCallback: (fn) => fn,
    useEffect: (fn) => fn(),
    useRef: (current) => ({ current }),
    useState: (value) => [value, () => {}],
    useSyncExternalStore: () => false,
  });
  const { promptInstall } = usePWA();
  let prevented = false;
  listeners.get("beforeinstallprompt")({
    preventDefault() { prevented = true; },
    async prompt() { prompts++; },
    userChoice: Promise.resolve({ outcome: "accepted" }),
  });
  assert.equal(prevented, true);
  assert.equal(await promptInstall(), false);
  userActivation.isActive = true;
  const installing = promptInstall();
  assert.equal(await promptInstall(), false);
  assert.equal(await installing, true);
  assert.equal(prompts, 1);
});
