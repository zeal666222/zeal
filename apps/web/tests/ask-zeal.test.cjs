const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { ModuleKind, ScriptTarget, transpileModule } = require("typescript");

const source = readFileSync(resolve(__dirname, "../app/api/ai/route.ts"), "utf8");
const { outputText } = transpileModule(source, {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
});

function route(provider, reply) {
  const calls = [];
  const modules = {
    "next/server": { NextResponse: Response },
    "@zeal/database/server": {
      createServerClientFromCookies: async () => ({
        auth: { getUser: async () => ({ data: { user: null } }) },
      }),
    },
    "@/lib/rate-limit": { checkRateLimit: async () => ({ ok: true, headers: {} }) },
    "@/lib/services/slug": { CATEGORY_ID_TO_NAME: {} },
    "@/lib/ai/language": {},
    "@/lib/ai": {
      AIUnavailableError: Error,
      withAICache: async () => ({ value: [] }),
      async callAI(options) {
        calls.push(options);
        return { provider, response: Response.json({ choices: [{ message: { content: reply } }] }) };
      },
    },
  };
  const exports = {};
  runInNewContext(outputText, {
    exports, Response, URL, console,
    require(name) {
      assert.ok(Object.hasOwn(modules, name), "Unexpected route import");
      return modules[name];
    },
  });
  const post = (query, history = []) => exports.POST(new Request("http://localhost/api/ai?task=concierge", {
    method: "POST",
    body: JSON.stringify({ query, history }),
  }));
  return { calls, post };
}

const prompt = "I need help managing anxiety and stress.";

test("Ask Zeal requests non-streaming Groq JSON and includes follow-up history", async () => {
  const reply = "Start with one small step.";
  const { calls, post } = route("groqPro", JSON.stringify({ response: ` ${reply} ` }));
  const response = await post(prompt);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).response, reply);
  await post("Could you explain the first suggestion?", [
    { role: "user", content: prompt },
    { role: "assistant", content: reply },
  ]);
  assert.equal(calls[0].preferProvider, "groqPro");
  assert.equal(calls[0].groqJsonObject, true);
  assert.equal(calls[0].stream, false);
  assert.ok(calls[1].messages[0].content.includes(reply));
  assert.ok(calls[1].messages[0].content.includes(prompt));
});

test("Ask Zeal preserves the offline status, retry information and cache policy", async () => {
  const { post } = route("hardcoded", "");
  const response = await post(prompt);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("Retry-After"), "8");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal((await response.json()).retryable, true);
});

test("Ask Zeal falls back to a usable answer for blank provider JSON", async () => {
  const { post } = route("groqPro", '{"response":"  "}');
  const response = await post(prompt);
  assert.equal(response.status, 200);
  assert.match((await response.json()).response, /slow your breathing/i);
});
