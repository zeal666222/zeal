const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { QueryClient, QueryObserver } = require("@tanstack/react-query");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { transpileModule, JsxEmit, ModuleKind, ScriptTarget } = require("typescript");

const source = readFileSync(join(__dirname, "../app/admin/(portal)/impersonate/page.tsx"), "utf8");
const { outputText } = transpileModule(source, {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, jsx: JsxEmit.ReactJSX },
});
const aiEndpoint = "/api/admin/ai-consultants";
const items = Array.from({ length: 44 }, (_, index) => ({
  id: String(index), name: "Fixture AI " + index, category: "ASTROLOGER", specialties: [],
}));

function mount(t) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const requests = [];
  const observers = [];
  const state = [];
  let stateIndex;
  let queryIndex;
  const dependencies = {
    react: {
      useState(initial) {
        const index = stateIndex++;
        if (!(index in state)) state[index] = initial;
        return [state[index], (value) => { state[index] = value; }];
      },
      useEffect() {},
      useCallback: (callback) => callback,
    },
    "@tanstack/react-query": {
      useQuery(options) {
        const index = queryIndex++;
        if (!observers[index]) {
          const observer = new QueryObserver(client, options);
          observers[index] = { observer, unsubscribe: observer.subscribe(() => {}) };
        }
        const { observer } = observers[index];
        observer.setOptions(options);
        return observer.getCurrentResult();
      },
      useQueryClient: () => client,
    },
    "framer-motion": { motion: { div: ({ className, children }) => createElement("div", { className }, children) } },
    "next/navigation": { useRouter: () => ({}) },
    "@/components/ui/toaster": {},
  };
  const exports = {};
  runInNewContext(outputText, {
    exports, URLSearchParams,
    require: (id) => dependencies[id] ?? require(id),
    fetch(url) {
      return new Promise((resolve) => requests.push({
        url,
        respond: (data, ok = true) => resolve({ ok, json: async () => data }),
      }));
    },
  });
  function render() {
    stateIndex = queryIndex = 0;
    return exports.default();
  }
  function selectTab(label) {
    const tabs = render().props.children[1].props.children;
    const button = tabs.find(({ props }) => props.children.includes(label));
    assert.ok(button, "Missing tab " + label);
    button.props.onClick();
    render();
  }
  t.after(() => {
    for (const { unsubscribe } of observers) unsubscribe();
    client.clear();
  });
  render();
  return { requests, selectTab, markup: () => renderToStaticMarkup(render()) };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("loads the 44 AI rows on page entry and reuses them through tab switches and refresh", async (t) => {
  for (let load = 0; load < 2; load++) {
    const page = mount(t);
    assert.doesNotMatch(page.markup(), /AI Consultants<span/);
    assert.deepEqual(page.requests.map(({ url }) => url), ["/api/admin/users?limit=20", aiEndpoint]);
    page.requests[0].respond({ users: [{ id: "user", email: "fixture@example.invalid" }] });
    page.requests[1].respond({ items, total: 44 });
    await tick();

    assert.match(page.markup(), /AI Consultants<span[^>]*>\(44\)/);
    assert.match(page.markup(), /Users<span[^>]*>\(1\)/);
    for (const tab of ["Consultants", "AI Consultants", "Users", "AI Consultants"]) {
      page.selectTab(tab);
      const markup = page.markup();
      assert.match(markup, /AI Consultants<span[^>]*>\(44\)/);
      assert.match(markup, /Users<span[^>]*>\(1\)/);
      if (tab === "AI Consultants") {
        assert.equal((markup.match(/Talk as AI/g) ?? []).length, 44);
      } else {
        assert.match(markup, /fixture@example\.invalid/);
      }
    }
    assert.equal(page.requests.filter(({ url }) => url === aiEndpoint).length, 1);
  }
});

test("distinguishes pending and failed AI requests from a confirmed empty list", async (t) => {
  const failed = mount(t);
  failed.selectTab("AI Consultants");
  assert.doesNotMatch(failed.markup(), /AI Consultants<span|No AI consultants configured/);
  failed.requests.find(({ url }) => url === aiEndpoint).respond({}, false);
  await tick();
  assert.match(failed.markup(), /Could not load AI consultants/);
  assert.doesNotMatch(failed.markup(), /AI Consultants<span|No AI consultants configured/);
  assert.match(failed.markup(), />Retry</);

  const empty = mount(t);
  empty.requests.find(({ url }) => url === aiEndpoint).respond({ items: [], total: 0 });
  await tick();
  empty.selectTab("AI Consultants");
  assert.match(empty.markup(), /AI Consultants<span[^>]*>\(0\)/);
  assert.match(empty.markup(), /No AI consultants configured/);
});
