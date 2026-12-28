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

for (const outcome of ["accepted", "dismissed"]) {
  test(`PWA handles ${outcome} after a user gesture and consumes the event once`, async () => {
    const listeners = new Map();
    const userActivation = { isActive: false };
    let prompts = 0;
    let installable = false;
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
      useState: (value) => [value, (next) => { installable = next; }],
      useSyncExternalStore: () => false,
    });
    const { promptInstall } = usePWA();
    assert.equal(await promptInstall(), false, "no install event means no custom prompt");
    let prevented = false;
    const event = {
      preventDefault() { prevented = true; },
      async prompt() { prompts++; },
      userChoice: Promise.resolve({ outcome }),
    };
    listeners.get("beforeinstallprompt")(event);
    assert.equal(installable, true);
    assert.equal(prevented, false);
    assert.equal(await promptInstall(), false);
    userActivation.isActive = true;
    const installing = promptInstall();
    assert.equal(installable, false);
    assert.equal(await promptInstall(), false);
    assert.equal(await installing, outcome === "accepted");
    assert.equal(prompts, 1);

    listeners.get("beforeinstallprompt")(event);
    listeners.get("appinstalled")();
    assert.equal(installable, false);
    assert.equal(await promptInstall(), false);
  });
}

test("PWA is safe in a browser without service workers or an install prompt", async () => {
  const { usePWA } = load("hooks/usePWA.ts", { navigator: {}, window: {} }, {
    useCallback: (fn) => fn,
    useEffect: (fn) => fn(),
    useRef: (current) => ({ current }),
    useState: (value) => [value, () => {}],
    useSyncExternalStore: () => false,
  });
  const pwa = usePWA();
  assert.equal(pwa.isInstallable, false);
  assert.equal(pwa.swReady, false);
  assert.equal(await pwa.promptInstall(), false);
  await pwa.updateServiceWorker();
});
