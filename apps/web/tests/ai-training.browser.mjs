import { trainingRpc } from "./fixtures/ai-training-rpc.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const origin = "https://zeal-fixture.invalid";
const entry = "apps/web/app/admin/(portal)/ai-training/page.tsx";
const route = "apps/web/app/api/admin/ai-training/route.ts";
const mode = "9h-local-v1";
const storage = trainingRpc();
globalThis.zealBrowserTrainingRpc = storage.rpc;
const out = process.argv[2];
const check = (label) => console.log("PASS", label);
const bundle = async (contents, options) => (await build({
  absWorkingDir: root, stdin: { contents, resolveDir: root, loader: "tsx" }, write: false, bundle: true,
  tsconfig: join(root, "apps/web/tsconfig.json"), ...options,
})).outputFiles[0].contents;

const client = await bundle(`
  import React from "react";
  import { createRoot } from "react-dom/client";
  import Page from "./${entry}";
  const make = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (blob) => {
    globalThis.downloaded = blob.text().then(JSON.parse);
    return make(blob);
  };
  createRoot(document.getElementById("app")).render(<Page />);
`, { platform: "browser", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' } });

const server = await bundle(`
  import { AsyncLocalStorage } from "node:async_hooks";
  import { GET, POST } from "./${route}";
  export { fingerprint } from "./apps/chat-worker/src/training/config";
  const requests = new AsyncLocalStorage();
  globalThis.fixtureRequest = () => requests.getStore();
  export const handle = (request) => requests.run(request, () => request.method === "POST" ? POST(request) : GET(request));
`, { platform: "node", format: "esm", plugins: [{
  name: "framework-boundaries",
  setup(builder) {
    builder.onResolve({ filter: /^(next\/server|next\/headers|@zeal\/database\/server)$/ }, ({ path }) =>
      ({ path, namespace: "framework-fixture" }));
    builder.onLoad({ filter: /.*/, namespace: "framework-fixture" }, ({ path }) => ({ contents: {
      "next/server": "export const NextResponse = Response;",
      "next/headers": "export const headers = async () => globalThis.fixtureRequest().headers;",
      "@zeal/database/server": `
        const roles = new Map([["author", "SUPER_ADMIN"], ["reviewer", "SUPER_ADMIN"], ["viewer", "VIEWER"]]);
        const session = () => Promise.resolve({ data: { user: (() => {
          const id = globalThis.fixtureRequest().headers.get("cookie")?.match(/(?:^|; )actor=(author|reviewer|viewer)(?:;|$)/)?.[1];
          return id ? { id, app_metadata: { role: roles.get(id) } } : null;
        })() } });
        export const createAdminClient = () => ({
          rpc: globalThis.zealBrowserTrainingRpc,
          auth: { getUser: () => ({ data: { user: null } }) },
          from(name) {
            if (name !== "User") throw Error("Unexpected fixture database access");
            return { select(columns) {
              if (columns !== "role") throw Error("Unexpected fixture projection");
              return { eq: (key, id) => ({ maybeSingle: async () => ({
                data: key === "id" && roles.has(id) ? { role: roles.get(id) } : null,
              }) }) };
            } };
          },
        });
        export const readVerifiedProfileRole = async (user) => roles.get(user.id) ?? "USER";
        export const createServerClientFromCookies = () => ({ auth: { getUser: session } });
        export const readVerifiedProfileRole = async (user) => roles.get(user.id) ?? "USER";
      `,
    }[path] }));
  },
}] });
const { handle, fingerprint } = await import("data:text/javascript;base64," + Buffer.from(server).toString("base64"));
process.env.NODE_ENV = "development";
process.env.AI_TRAINING_MODE = "9l-supabase-v1";
process.env.AI_TRAINING_LOCAL_PUBLICATION = mode;
const profile = await mkdtemp(join(tmpdir(), "zeal-browser-"));
const browser = spawn(process.env.ZEAL_TEST_CHROME ?? "google-chrome",
  ["--headless", "--disable-gpu", "--disable-dev-shm-usage", "--disable-background-networking",
    "--disable-component-update", "--disable-sync", "--no-first-run", "--host-resolver-rules=MAP * ~NOTFOUND",
    "--proxy-server=direct://", "--no-sandbox", "--user-data-dir=" + profile, "--remote-debugging-pipe", "about:blank"],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
const closed = new Promise((resolve) => browser.once("close", resolve));
const waiting = new Map();
const sessions = new Map();
const eventErrors = [];
const fixtureTitle = "<!doctype html><meta charset=utf-8><title>Zeal training fixture</title><div id=app></div><script src=/app.js></script>";
let next = 0;
let chunk = "";
browser.stderr.on("data", (data) => process.stderr.write(data));
browser.stdio[3].on("error", () => {});
browser.once("error", (error) => { for (const callback of waiting.values()) callback({ error }); });
browser.once("exit", (code, signal) => {
  for (const callback of waiting.values()) callback({ error: { message: "Chrome exited " + (code ?? signal) } });
});
function send(method, params = {}, sessionId) {
  const id = ++next;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { waiting.delete(id); reject(Error("Chrome CDP timeout at " + method)); }, 12000);
    waiting.set(id, ({ result, error }) => {
      clearTimeout(timer);
      waiting.delete(id);
      if (error) reject(Error(method + ": " + error.message));
      else resolve(result);
    });
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
}
async function intercepted({ sessionId, params: { requestId, request } }) {
  const url = new URL(request.url);
  if (url.origin !== origin) throw Error("Unexpected browser origin " + url.origin);
  let response;
  if (url.pathname === "/api/admin/ai-training") {
    const headers = new Headers(request.headers);
    // A synthetic cookie session at the Supabase boundary. The real guard and
    // training route authorize every UI request and all synthetic actors.
    const actor = sessions.get(sessionId);
    if (actor) headers.set("cookie", "actor=" + actor);
    response = await handle(new Request(request.url, { method: request.method, body: request.postData, headers }));
  } else if (url.pathname === "/app.js") {
    response = new Response(client, { headers: { "Content-Type": "text/javascript" } });
  } else if (url.pathname === "/admin/ai-training") {
    response = new Response(fixtureTitle, { headers: { "Content-Type": "text/html" } });
  } else {
    response = new Response(null, { status: 404 });
  }
  await send("Fetch.fulfillRequest", { requestId, responseCode: response.status,
    responseHeaders: [...response.headers].map(([name, value]) => ({ name, value })),
    body: Buffer.from(await response.arrayBuffer()).toString("base64") }, sessionId);
}
browser.stdio[4].on("data", (data) => {
  chunk += data.toString("utf8");
  let end;
  while ((end = chunk.indexOf("\0")) >= 0) {
    const message = JSON.parse(chunk.slice(0, end));
    chunk = chunk.slice(end + 1);
    if (message.id) waiting.get(message.id)?.(message);
    else if (message.method === "Fetch.requestPaused") void intercepted(message).catch((error) => eventErrors.push(error.message));
    else if (message.method === "Runtime.exceptionThrown") eventErrors.push(message.params.exceptionDetails.text);
  }
});

async function tab(actor) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  sessions.set(sessionId, actor);
  await send("Runtime.enable", {}, sessionId);
  await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] }, sessionId);
  await send("Page.navigate", { url: origin + "/admin/ai-training" }, sessionId);
  const js = async (expression) => {
    const observed = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (observed.exceptionDetails) throw Error(observed.exceptionDetails.exception?.description ?? observed.exceptionDetails.text);
    return observed.result.value;
  };
  const until = async (expression, label = expression) => {
    for (let tryNo = 0; tryNo < 140; tryNo++) {
      const value = await js(expression);
      if (value) return value;
      if (eventErrors.length) throw Error(eventErrors.join("\n"));
      await new Promise((resolve) => setTimeout(resolve, 35));
    }
    throw Error("Browser assertion timed out: " + label);
  };
  const element = (text, selector = "button") =>
    `[...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.textContent.trim() === ${JSON.stringify(text)})`;
  const button = async (text) => {
    const target = element(text);
    await until(`Boolean(${target} && !${target}.disabled)`, text);
    await js(`${target}.click()`);
  };
  const label = (text, selector = "input,textarea,select") => `[...document.querySelectorAll("label")].find(e => e.textContent.trim().startsWith(${JSON.stringify(text)}))?.querySelector(${JSON.stringify(selector)})`;
  const input = async (text, value, selector) => {
    const target = label(text, selector);
    await until(`Boolean(${target})`, text);
    await js(`(() => { const e = ${target}; Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value").set.call(e,${JSON.stringify(value)}); e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", {bubbles:true})); })()`);
  };
  const show = (text) => until(`document.body.innerText.includes(${JSON.stringify(text)})`, text);
  const select = async () => {
    const target = `[...document.querySelectorAll("aside li button")].find(e => e.textContent.startsWith("Rhea Desai"))`;
    await until(`Boolean(${target})`, "Find Rhea");
    await js(`${target}.click()`);
    await show("ai-tarot-rhea");
  };
  const post = (data) => js(`fetch("/api/admin/ai-training", {method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify(${JSON.stringify(data)})}).then(r=>r.status)`);
  return { js, until, button, input, show, select, label, element, post };
}

try {
  const version = await send("Browser.getVersion");
  console.log(version.product);
  const viewer = await tab("viewer");
  await viewer.show("Admin authorization required");
  assert.equal(await viewer.js('fetch("/api/admin/ai-training").then(r=>r.status)'), 403);
  const anonymous = await tab();
  assert.equal(await anonymous.js('fetch("/api/admin/ai-training").then(r=>r.status)'), 401);
  check("Unauthorized browser actors denied");
  const author = await tab("author");
  const reviewer = await tab("reviewer");
  await author.show("D1 seed consultants (44)");
  assert.equal(await author.js('document.querySelectorAll("aside li").length'), 44);
  await author.input("Category", "TAROT", "select");
  await author.until('[...document.querySelectorAll("aside li")].length < 44');
  await author.input("Search", "rhea");
  await author.until('document.querySelectorAll("aside li").length === 1');
  await author.select();
  check("44 consultant inventory, category and search");
  await author.input("Personality and communication", "Use concise comparisons about symbolic images.");
  await author.button("Examples");
  await author.button("Add example");
  await author.until(`${author.label("Draft examples", "textarea")}.value.includes("example-")`);
  await author.input("Draft examples", JSON.stringify([{ id: "browser-example", split: "train", scope: "consultant", locale: "en",
    intent: "direct", keywords: ["position"], turns: [{ role: "user", content: "How could an image of a gate vary across positions?" },
      { role: "assistant", content: "Begin with the role assigned to each position in the layout." }] }]), "textarea");
  await author.button("Knowledge");
  const copy = author.element("Copy into draft");
  await author.until(`Boolean(${copy})`);
  await author.js(`${copy}.click()`);
  await author.until(`${author.label("Draft knowledge edits", "textarea")}.value.includes("tarot-")`);
  await author.js(`${author.label("This draft contains")}.click()`);
  await author.button("Preview synthetic prompt");
  await author.show("PLATFORM SAFETY AND PRIVACY");
  await author.show("Use concise comparisons about symbolic images.");
  check("Persona, examples, knowledge and real synthetic prompt assembly");
  const knowledge = await author.js(`${author.label("Draft knowledge edits", "textarea")}.value`);
  await author.input("Draft knowledge edits", "{}", "textarea");
  await author.button("Save new draft");
  await author.show("Invalid knowledge edit");
  await author.input("Draft knowledge edits", knowledge, "textarea");
  await author.button("Save new draft");
  await author.button("Validate saved version");
  await author.button("Run offline checks");
  await author.button("Evaluation");
  await author.show("Synthetic offline evaluation");
  assert.equal(await author.js(`${author.element("Approve evaluated version")}.disabled`), true);
  const detail = await author.js('fetch("/api/admin/ai-training?consultant=ai-tarot-rhea").then(r=>r.json()).then(r=>r.detail)');
  const base = { consultantId: "ai-tarot-rhea", expected: detail.head, expectedActive: null, expectedEpoch: detail.epoch };
  assert.equal(await author.post({ ...base, action: "approve", payload: { fingerprint: detail.latest.configurationFingerprint, evaluationId: detail.latest.evaluationId } }), 403);
  assert.equal(await reviewer.post({ ...base, action: "publish", payload: null }), 409);
  await reviewer.select();
  await reviewer.button("Approve evaluated version");
  await reviewer.input("Type PUBLISH LOCAL", "PUBLISH LOCAL");
  await reviewer.button("Publish local version");
  await reviewer.show("Active local version " + detail.head);
  await reviewer.button("Export local Worker bundle");
  const download = await reviewer.until("globalThis.downloaded");
  assert.equal(await fingerprint(download.artifact), download.pin);
  assert.equal(await fingerprint(download.artifact.releases[0].configuration), detail.latest.configurationFingerprint);
  if (out) await writeFile(out, JSON.stringify(download, null, 2) + "\n");
  check("Validation, evaluation, independent approval, publish and bundle fingerprints");
  const stale = await tab("author");
  await stale.select();
  await reviewer.button("Persona");
  await reviewer.input("Personality and communication", "Use a second local delivery style.");
  await reviewer.js(`${reviewer.label("This draft contains")}.click()`);
  await reviewer.button("Save new draft");
  await reviewer.button("Validate saved version");
  await reviewer.button("Run offline checks");
  await stale.js(`${stale.label("This draft contains")}.click()`);
  await stale.button("Save new draft");
  await stale.show("Reload before retrying");
  const latest = await reviewer.js('fetch("/api/admin/ai-training?consultant=ai-tarot-rhea").then(r=>r.json()).then(r=>r.detail)');
  const secondPublisher = await tab("author");
  await secondPublisher.select();
  await secondPublisher.button("Approve evaluated version");
  await secondPublisher.until(`Boolean(${secondPublisher.element("Publish local version")})`);
  await secondPublisher.input("Type PUBLISH LOCAL", "PUBLISH LOCAL");
  await secondPublisher.button("Publish local version");
  await secondPublisher.show("Active local version " + latest.head);
  await secondPublisher.js(`(() => {
    const e = document.querySelector('[aria-label="Rollback target"]');
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value").set.call(e, ${JSON.stringify(detail.head)});
    e.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await secondPublisher.input("Type PUBLISH LOCAL", "ROLL BACK LOCAL");
  await secondPublisher.button("Roll back local version");
  await secondPublisher.show("Active local version " + detail.head);
  await secondPublisher.input("Type PUBLISH LOCAL", "ROLL BACK LOCAL");
  await secondPublisher.button("Roll back local version");
  await secondPublisher.show("Rollback requires an independent operator");
  const finalOperator = await tab("reviewer");
  await finalOperator.select();
  await finalOperator.input("Type PUBLISH LOCAL", "ROLL BACK LOCAL");
  await finalOperator.button("Roll back local version");
  await finalOperator.show("Active local version Source baseline");
  check("Previous release and source rollback, stale edit displayed in browser");
  assert.deepEqual(eventErrors, []);
} finally {
  browser.kill();
  await closed;
  await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
}
