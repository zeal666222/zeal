const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");

function loadUseCapsLock() {
  const exports = {};
  const source = readFileSync(resolve(__dirname, "../hooks/useCapsLock.ts"), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  let state = false;
  runInNewContext(outputText, {
    exports,
    require(name) {
      if (name !== "react") throw new Error(`Unexpected dependency: ${name}`);
      return {
        useState: () => [state, (value) => { state = value; }],
        useCallback: (callback) => callback,
      };
    },
  });
  return {
    useCapsLock: exports.useCapsLock,
    getState: () => state,
  };
}

test("Caps Lock state follows keyboard modifiers and clears when the field blurs", () => {
  const { useCapsLock, getState } = loadUseCapsLock();
  const capsLock = useCapsLock();

  capsLock.onKeyEvent({ getModifierState: (key) => key === "CapsLock" });
  assert.equal(getState(), true);

  capsLock.onKeyEvent({ getModifierState: () => false });
  assert.equal(getState(), false);

  capsLock.onKeyEvent({ getModifierState: () => true });
  capsLock.clearCapsLock();
  assert.equal(getState(), false);
});
