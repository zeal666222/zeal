import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import { transpileModule, ModuleKind, ScriptTarget, JsxEmit } from "typescript";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.ZEAL_BROWSER_PLAYWRIGHT ?? "playwright-core");
const folder = "apps/web/app/admin/(portal)/consultants/[id]/";
const root = fileURLToPath(new URL("../../../", import.meta.url));
const id = "10000000-0000-4000-8000-000000000001";
const origin = "https://admin-consultant.fixture.invalid";
const path = "/admin/consultants/" + id;
let status = "PENDING";
let role = "SUPER_ADMIN";
const calls = [];
const notFound = Symbol("not found");
const deps = {
  "next/link": { __esModule: true, default: ({ children }) => children },
  "next/navigation": { notFound: () => { throw notFound; } },
  "@zeal/database/session": { requireAdminPortal: async () => ({ role }) },
  "@zeal/database/server": {
    createAdminClient: () => ({ from(table) {
      const query = { select: () => query, eq: () => query, maybeSingle: async () => ({
        data: table === "Consultant" ? {
          id, userId: "fixture-user", status, isVerified: status === "VERIFIED", isActive: status === "VERIFIED",
          user: { name: "Fixture Consultant" },
          verificationDocs: [{ url: "https://documents.invalid/qualification.pdf" }, "javascript:alert(1)"],
        } : { details: { fullName: "Fixture Applicant" } },
      }) };
      return query;
    } }),
  },
  "./ConsultantActions": { ConsultantActions: () => null },
};
const pageModule = { exports: {} };
const compiled = transpileModule(readFileSync(root + folder + "page.tsx", "utf8"), {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, jsx: JsxEmit.ReactJSX },
}).outputText;
new Function("require", "exports", compiled)((key) => deps[key] ?? require(key), pageModule.exports);
const render = () => pageModule.exports.default({ params: Promise.resolve({ id }) });
role = "SUPPORT";
await assert.rejects(render(), (error) => error === notFound);
role = "SUPER_ADMIN";

const bundle = (await build({
  absWorkingDir: root, bundle: true, write: false, platform: "browser", jsx: "automatic",
  stdin: { resolveDir: root, loader: "tsx", contents: `
    import {createRoot} from "react-dom/client";
    import {ConsultantActions} from "./${folder}ConsultantActions";
    createRoot(document.querySelector("#actions")).render(<ConsultantActions id="${id}" status={document.querySelector("#actions").dataset.status} reviewUnavailable={false} />);
  ` },
  plugins: [{ name: "fixture", setup(builder) {
    builder.onResolve({ filter: /^(next\/navigation|@tanstack\/react-query)$/ }, ({ path }) => ({ path, namespace: "fixture" }));
    builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
      contents: path === "next/navigation" ? "export const useRouter = () => ({refresh: () => location.reload()});"
        : "export const useQueryClient = () => ({invalidateQueries: async () => {}});",
    }));
  } }],
})).outputFiles[0].text;

const browser = await chromium.launch({ executablePath: process.env.ZEAL_TEST_CHROME,
  args: ["--host-resolver-rules=MAP * ~NOTFOUND", "--no-proxy-server"] });
try {
  const page = await browser.newPage();
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === path) return route.fulfill({ contentType: "text/html",
      body: renderToStaticMarkup(await render()) + `<div id="actions" data-status="${status}"></div><script src="/fixture.js"></script>` });
    if (url.pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript", body: bundle });
    if (["/api/admin/verification", "/api/admin/consultants"].includes(url.pathname)) {
      const body = route.request().postDataJSON();
      assert.equal(body.consultantId, id);
      calls.push([url.pathname, body.action, body.reason]);
      status = { APPROVE: "VERIFIED", REJECT: "REJECTED", SUSPEND: "SUSPENDED", REACTIVATE: "VERIFIED" }[body.action];
      return route.fulfill({ json: { success: true } });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto(origin + path);
  await page.getByRole("heading", { name: "Fixture Consultant" }).waitFor();
  await page.getByText("Fixture Applicant").waitFor();
  assert.equal(await page.getByRole("link", { name: "Document 1" }).getAttribute("href"), "https://documents.invalid/qualification.pdf");
  assert.equal(await page.getByRole("link", { name: "Document 2" }).count(), 0);
  for (const [action, expected] of [["approve", "VERIFIED"], ["suspend", "SUSPENDED"], ["reactivate", "VERIFIED"], ["reject", "REJECTED"]]) {
    if (action === "reject") { status = "PENDING"; await page.reload(); }
    await page.getByRole("button", { name: action, exact: true }).click();
    if (action === "reject") await page.getByLabel("Rejection reason").fill("Fixture reason");
    await page.getByRole("button", { name: "Confirm " + action }).click();
    await page.getByText(expected, { exact: true }).waitFor();
  }
  assert.deepEqual(calls, [
    ["/api/admin/verification", "APPROVE", undefined],
    ["/api/admin/consultants", "SUSPEND", undefined],
    ["/api/admin/consultants", "REACTIVATE", undefined],
    ["/api/admin/verification", "REJECT", "Fixture reason"],
  ]);
  console.log("PASS consultant details, document links, approval, rejection, suspension and reactivation");
} finally {
  await browser.close();
}
