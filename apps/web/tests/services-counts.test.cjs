const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { test } = require("node:test");
const { join } = require("node:path");
const ts = require("typescript");

const filename = join(__dirname, "../app/services/page.tsx");
const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
  fileName: filename,
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});

function findGridBoundary(element, boundary) {
  if (Array.isArray(element)) {
    return element.map((child) => findGridBoundary(child, boundary)).find(Boolean);
  }

  if (element?.type === boundary) return element;
  if (element?.props) return findGridBoundary(element.props.children, boundary);
}

async function categoryGridProps(createServerClientFromCookies) {
  // Render only the server boundary that provides the real client grid's props.
  const boundary = Symbol("Suspense");
  const stubs = new Map([
    ["react", { Suspense: boundary }],
    ["react/jsx-runtime", require("react/jsx-runtime")],
    ["@zeal/database/server", { createServerClientFromCookies }],
    ["@/lib/services/slug", { CATEGORY_ID_TO_NAME: { tarot: "Tarot" } }],
    ["@/lib/seo/metadata", { SEO: { services: {} } }],
    ["lucide-react", { Sparkles: "sparkles" }],
    ["@zeal/ui", { SkeletonGrid: "skeleton" }],
    ["@/components/zeal/ZealChat", { ZealChat: "chat" }],
    ["./CategoryGridRealtime", { CategoryGridRealtime: "category-grid" }],
    ["@/components/shared/FreeServicesGrid", { FreeServicesGrid: "free-services" }],
  ]);
  const page = { exports: {} };
  const load = new Function("require", "module", "exports", outputText);
  const loadStub = (id) => {
    assert(stubs.has(id), `Unexpected dependency: ${id}`);
    return stubs.get(id);
  };
  load(loadStub, page, page.exports);
  const tree = page.exports.default();
  const { props } = findGridBoundary(tree, boundary);
  return (await props.children.type()).props;
}

test("Services allows client recovery when server client setup throws", async () => {
  const props = await categoryGridProps(async () => {
    throw new Error("Synthetic client setup failure");
  });
  assert.equal(props.hasServerCounts, false);
  assert.deepEqual(props.initial, [{ id: "tarot", name: "Tarot", count: 0, onlineCount: 0 }]);
});

test("Services retains successful empty server counts as a usable seed", async () => {
  const props = await categoryGridProps(async () => ({
    rpc: async (name) => {
      assert.equal(name, "category_counts");
      return { data: [], error: null };
    },
  }));
  assert.equal(props.hasServerCounts, true);
  assert.deepEqual(props.initial, [{ id: "tarot", name: "Tarot", count: 0, onlineCount: 0 }]);
});
