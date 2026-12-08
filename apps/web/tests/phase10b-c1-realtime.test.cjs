const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");

function load(file, stubs, env = {}) {
  const target = { exports: {} };
  const { outputText } = transpileModule(readFileSync(resolve(__dirname, "..", file), "utf8"), {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  new Function("require", "module", "exports", "process", outputText)(
    (key) => Object.hasOwn(stubs, key) ? stubs[key] : require(key), target, target.exports, { env },
  );
  return target.exports;
}

test("realtime public endpoint denies missing, expired and authenticated client requests", async () => {
  for (const [session, expected] of [
    [{ data: { user: null } }, 401],
    [{ data: { user: { id: "stale" } }, error: { code: "bad_jwt" } }, 401],
    [{ data: { user: { id: "fixture-subscriber" } } }, 403],
  ]) {
    const auth = load("lib/auth/server.ts", {
      "@zeal/database/server": { createClient: async () => ({ auth: { getUser: async () => session } }) },
    });
    const { POST } = load("app/api/realtime/publish/route.ts", {
      "@/lib/auth": auth,
      "@supabase/supabase-js": { createClient: assert.fail },
    });
    const result = await POST(new Request("http://fixture.invalid", { method: "POST" }));
    assert.equal(result.status, expected);
  }
});

test("trusted notifications keep their topic and retry a transient publish failure", async () => {
  let attempts = 0;
  const signal = { notificationId: "fixture" };
  const { serverPublish } = load("lib/realtime/server.ts", {
    "@supabase/supabase-js": { createClient: () => ({
      rpc(name, args) {
        assert.equal(name, "publish_server_event");
        assert.deepEqual(args, { p_topic: "user:fixture:notifications", p_event: "notification", p_payload: signal });
        return {
          abortSignal(deadline) {
            assert(deadline instanceof AbortSignal);
            attempts++;
            return attempts === 1 ? { error: { code: "temporary" } } : { data: true };
          },
        };
      },
    }) },
  }, { NEXT_PUBLIC_SUPABASE_URL: "http://fixture.invalid", SUPABASE_SERVICE_ROLE_KEY: "synthetic" });

  assert.equal(await serverPublish("user:fixture:notifications", "notification", signal, { retryDelayMs: 0 }), true);
  assert.equal(attempts, 2);
});
