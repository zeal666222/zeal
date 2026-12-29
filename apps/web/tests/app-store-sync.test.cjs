const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");

const { outputText } = transpileModule(
  readFileSync(resolve(__dirname, "../lib/store/appStore.ts"), "utf8"),
  { compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 } },
);

for (const broadcast of [true, false]) {
  test(`store sync over ${broadcast ? "BroadcastChannel" : "storage"} sends once and ignores replays`, () => {
    const listeners = new Set();
    const deliveries = [];
    let posted = 0;

    function send(sender, event) {
      posted++;
      for (const listener of listeners) {
        if (listener !== sender) deliveries.push(() => listener(structuredClone(event)));
      }
    }

    function openTab(id) {
      const exports = {};
      let storageListener;
      const storage = new Map();
      runInNewContext(outputText, {
        exports,
        process: { env: { NODE_ENV: "test" } },
        require: (name) => name === "@/lib/sound" ? { playNotificationChime() {} } : require(name),
        window: {
          addEventListener(_, listener) {
            storageListener = listener;
            listeners.add(listener);
          },
          removeEventListener(_, listener) { listeners.delete(listener); },
        },
        localStorage: {
          getItem: (key) => storage.get(key) ?? null,
          setItem(key, value) {
            storage.set(key, value);
            if (key.startsWith("zeal-store-sync")) send(storageListener, { key, newValue: value });
          },
        },
        BroadcastChannel: broadcast ? class {
          deliver = (event) => this.onmessage(event);
          constructor() { listeners.add(this.deliver); }
          postMessage(data) { send(this.deliver, { data }); }
          close() { listeners.delete(this.deliver); }
        } : undefined,
      });
      const store = exports.useAppStore;
      store.getState().setUser({ id, name: "Before" });
      const stop = exports.startAppStoreSync(id);
      return { store, stop };
    }

    const a = openTab("a");
    const b = openTab("a");
    const outsider = openTab("other");
    let updates = 0;
    b.store.subscribe(() => { updates++; });
    a.store.getState().setUser({ id: "a", name: "Before" });
    assert.equal(posted, 0);
    a.store.getState().updateUser({ name: "After" });
    for (const deliver of deliveries.splice(0)) {
      deliver();
      deliver();
    }
    assert.equal(b.store.getState().user.name, "After");
    assert.equal(outsider.store.getState().user.name, "Before");
    assert.equal(updates, 1);
    assert.equal(posted, 1);

    b.store.getState().setWallet({ id: "wallet", userId: "a", balance: 10 });
    deliveries.splice(0).forEach((deliver) => deliver());
    assert.equal(a.store.getState().wallet.balance, 10);
    b.store.getState().setWallet(null);
    deliveries.splice(0).forEach((deliver) => deliver());
    assert.equal(a.store.getState().wallet, null);
    b.store.getState().setUser(null);
    assert.equal(posted, 3);
    assert.equal(a.store.getState().user.id, "a");
    a.stop();
    b.stop();
    outsider.stop();
    assert.equal(listeners.size, 0);
  });
}
