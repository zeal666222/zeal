const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { transpileModule, ModuleKind, ScriptTarget, JsxEmit } = require("typescript");

const source = readFileSync(resolve(__dirname, "../app/profile/edit/page.tsx"), "utf8");
const { outputText } = transpileModule(source, {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, jsx: JsxEmit.ReactJSX },
});

function mountEditor(updateProfileAction) {
  const exports = {};
  const initial = { name: "Name", username: "user", bio: "Old bio", website: "", location: "City", avatar: "" };
  const values = [initial, false, null, 0, initial.username, null, false, initial.name, "Draft", "", "City", null];
  const refs = [];
  let stateIndex = 0;
  let refIndex = 0;
  let result = null;
  let pending = false;
  let request;

  runInNewContext(outputText, {
    exports,
    require(name) {
      switch (name) {
        case "react/jsx-runtime": return require(name);
        case "react": return {
          useState() {
            const index = stateIndex++;
            return [values[index], (value) => { values[index] = value; }];
          },
          useRef(initial) {
            const index = refIndex++;
            return refs[index] ??= { current: initial };
          },
          useEffect() {},
          useCallback: (callback) => callback,
          useActionState(action) {
            return [result, (form) => {
              pending = true;
              request = action(result, form).then((value) => {
                result = value;
                pending = false;
                return value;
              });
            }, pending];
          },
        };
        case "next/navigation": return { useRouter: () => ({ back() {}, push() {} }) };
        case "framer-motion": return { motion: { div: "animated-div" }, AnimatePresence: "animated-group" };
        case "@/actions/profile": return { updateProfileAction };
        case "@/components/providers/SupabaseAuthProvider": return {
          useAuth: () => ({ user: { id: "user-1" }, isLoading: false }),
        };
        case "@/components/shared/AvatarUpload": return { AvatarUpload: "avatar-upload" };
        default: return new Proxy({}, { get: (_, key) => key });
      }
    },
  });

  function render() {
    stateIndex = 0;
    refIndex = 0;
    return exports.default().type();
  }

  function submit(form) {
    let prevented = false;
    form.props.onSubmit({ preventDefault() { prevented = true; } });
    if (!prevented) {
      const data = new FormData();
      for (const [key, value] of Object.entries({ ...initial, bio: values[8] })) data.set(key, value);
      form.props.action(data);
    }
    return prevented;
  }

  return { render, submit, request: () => request };
}

function find(element, predicate) {
  if (!element || typeof element !== "object") return undefined;
  if (Array.isArray(element)) return element.map((child) => find(child, predicate)).find(Boolean);
  if (predicate(element)) return element;
  return find(element.props?.children, predicate);
}

test("a pending profile save locks the editor and blocks repeated submits before and after rerender", async () => {
  let finish;
  let calls = 0;
  const editor = mountEditor((_previous, form) => {
    calls++;
    assert.deepEqual(Object.fromEntries(form), { bio: "Draft" });
    return new Promise((resolve) => { finish = resolve; });
  });
  const form = find(editor.render(), (node) => node.type === "form");
  assert.equal(editor.submit(form), false);
  assert.equal(editor.submit(form), true);

  const pending = editor.render();
  const pendingForm = find(pending, (node) => node.type === "form");
  assert.equal(pendingForm.props["aria-busy"], true);
  assert.equal(find(pendingForm, (node) => node.type === "fieldset").props.disabled, true);
  assert.equal(find(pendingForm, (node) => node.type === "avatar-upload").props.disabled, true);
  const stickySave = find(pending, (node) => node.props?.form === "profile-edit");
  assert.equal(stickySave.props.disabled, true);
  assert.equal(stickySave.props.children.props.children[1], " Saving");
  assert.equal(editor.submit(pendingForm), true);
  assert.equal(calls, 1);
  finish({ ok: true, user: {} });
  await editor.request();
});

test("a rejected save unlocks the editor, preserves the draft, and allows retry", async () => {
  let calls = 0;
  const editor = mountEditor(async (_previous, form) => {
    assert.deepEqual(Object.fromEntries(form), { bio: "Draft" });
    if (++calls === 1) throw new Error("Network error");
    return { ok: true, user: {} };
  });
  assert.equal(editor.submit(find(editor.render(), (node) => node.type === "form")), false);
  assert.equal((await editor.request()).ok, false);

  const recovered = find(editor.render(), (node) => node.type === "form");
  assert.equal(recovered.props["aria-busy"], false);
  assert.equal(find(recovered, (node) => node.type === "fieldset").props.disabled, false);
  assert.equal(find(recovered, (node) => node.type === "textarea").props.value, "Draft");
  assert.equal(editor.submit(recovered), false);
  assert.equal((await editor.request()).ok, true);
  assert.equal(calls, 2);
});
