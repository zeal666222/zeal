import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const result = await build({
  stdin: {
    contents: `
      export { callAI as webAI, callAIJson } from "./apps/web/lib/ai/engine/index";
      export { callAI as workerAI, approvedChatProviders } from "./apps/chat-worker/src/ai-engine/index";
      export { fetchChatWorker, wsUrl } from "./apps/web/lib/chat/worker";
      export { rejectExternalAIUrl } from "./packages/local-ai/mock";
    `,
    resolveDir: fileURLToPath(new URL("../../..", import.meta.url)),
  },
  platform: "node",
  conditions: ["react-server"],
  bundle: true,
  write: false,
  format: "esm",
});
const { webAI, workerAI, callAIJson, approvedChatProviders, fetchChatWorker, wsUrl, rejectExternalAIUrl } =
  await import("data:text/javascript;base64," + Buffer.from(result.outputFiles[0].contents).toString("base64"));

const messages = [{ role: "user", content: "Synthetic test message" }];
const workerEnv = { AI: { run: () => assert.fail("Workers AI SDK called") }, GROQ_API_KEY: "test-only" };

function setEnv(t, key, value) {
  const previous = process.env[key];
  process.env[key] = value;
  t.after(() => {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  });
}

test("mock Web and Worker chat stream without SDK, fetch, or fallback", async (t) => {
  const network = t.mock.method(globalThis, "fetch", () => assert.fail("External fetch"));
  setEnv(t, "AI_PROVIDER_MODE", "mock");
  setEnv(t, "AI_MOCK_SCENARIO", "success");
  const env = { ...workerEnv, AI_PROVIDER_MODE: "mock", AI_CHAT_APPROVED_PROVIDERS: "groqPro:llama-3.3-70b-versatile" };
  assert.deepEqual(approvedChatProviders(env), ["mock"]);

  for (const call of [webAI, (opts) => workerAI(env, opts)]) {
    const result = await call({ messages, stream: true });
    assert.equal(result.provider, "mock");
    assert.match(result.response.headers.get("content-type"), /text\/event-stream/);
    assert.match(await result.response.text(), /local test AI.*\n\ndata: \[DONE\]/s);
    await assert.rejects(call({ messages, totalWallMs: 0 }), (error) =>
      /Local mock AI timed out/.test(error.userMessage ?? error.message));
  }
  assert.match(await callAIJson({ messages }), /local test AI/);
  process.env.AI_MOCK_SCENARIO = "error";
  await assert.rejects(webAI({ messages }), { userMessage: /Local mock AI failed/ });
  await assert.rejects(workerAI({ ...env, AI_MOCK_SCENARIO: "error" }, { messages }), /Local mock AI failed/);
  assert.equal(network.mock.callCount(), 0);
});

test("mock chat proxy rejects hosted URLs and disables loopback redirects", async (t) => {
  setEnv(t, "AI_PROVIDER_MODE", "mock");
  setEnv(t, "CHAT_WORKER_URL", "https://zeal-chat.zeal666-app.workers.dev");
  const network = t.mock.method(globalThis, "fetch", async () => new Response("ok"));
  assert.throws(() => fetchChatWorker("/api/health"), /loopback/);
  assert.throws(() => wsUrl("ai-test", "synthetic"), /loopback/);
  assert.equal(network.mock.callCount(), 0);
  process.env.CHAT_WORKER_URL = "http://127.0.0.1:8788";
  await fetchChatWorker("/api/health", { redirect: "follow" });
  assert.deepEqual(network.mock.calls[0].arguments, ["http://127.0.0.1:8788/api/health", { redirect: "error" }]);
});

test("mock mode rejects every external AI URL before transport", () => {
  const hosted = [
    "https://api.cloudflare.com/client/v4/accounts/test/ai/v1/chat/completions",
    "https://api.groq.com/openai/v1/chat/completions",
    "https://open.bigmodel.cn/api/paas/v4/chat/completions",
    "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/chat/completions",
    "https://api.kilo.ai/api/gateway",
    "https://api.llm7.io/v1/chat/completions",
    "https://duckduckgo.com/duckchat/v1/chat",
    "https://api.freegpt4.cc/v1/chat/completions",
    "https://text.pollinations.ai/openai",
  ];
  for (const url of hosted) {
    assert.throws(() => rejectExternalAIUrl(url), /Local mock AI failed/);
  }
  assert.equal(rejectExternalAIUrl("http://127.0.0.1:8788/api/chat"), "http://127.0.0.1:8788/api/chat");
});

test("normal mode retains the configured provider selection with stubbed transports", async (t) => {
  setEnv(t, "AI_PROVIDER_MODE", "default");
  setEnv(t, "GROQ_API_KEY", "test-only");
  const network = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, "https://api.groq.com/openai/v1/chat/completions");
    return Response.json({ choices: [{ message: { content: "Synthetic reply" } }] });
  });
  const env = { ...workerEnv, AI_CHAT_APPROVED_PROVIDERS: "groqPro:llama-3.3-70b-versatile" };
  assert.deepEqual(approvedChatProviders(env), ["groqPro"]);
  assert.equal((await workerAI(env, { messages })).provider, "groqPro");
  assert.equal((await webAI({ messages, preferProvider: "groqPro" })).provider, "groqPro");
  assert.equal(network.mock.callCount(), 2);
});
