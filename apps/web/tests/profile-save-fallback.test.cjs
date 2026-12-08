const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");

function loadProfileAction(supabase, revalidatePath = () => {}) {
  const exports = {};
  const source = readFileSync(resolve(__dirname, "../actions/profile.ts"), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, {
    exports,
    process,
    require(name) {
      if (name === "@zeal/database/server") return { createServerClientFromCookies: async () => supabase };
      if (name === "@supabase/ssr") return { createServerClient: () => assert.fail("Expected shared session client") };
      if (name === "next/headers") return { cookies: async () => ({ getAll: () => [], set: () => {} }) };
      if (name === "next/cache") return { revalidatePath };
      if (name === "zod") return require("zod");
      throw new Error(`Unexpected dependency: ${name}`);
    },
    console: { error() {} },
  });
  return exports.updateProfileAction;
}

const rpcFailures = {
  "the RPC is missing": { data: null, error: { code: "PGRST202", message: "function not found" } },
  "PostgREST returns an unwrapped ID type mismatch": {
    data: null, error: { code: "42883", message: "operator does not exist: text = uuid" },
  },
  "the RPC uses the wrong ID type": {
    data: { success: false, error: "INTERNAL", message: "operator does not exist: text = uuid" },
    error: null,
  },
};

for (const [scenario, response] of Object.entries(rpcFailures)) {
  test(`profile saving falls back to the authenticated row update when ${scenario}`, async () => {
    let savedPatch;
    const updatedUser = { id: "user-1", name: "Shourya", username: "shourya" };
    const supabase = {
      auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
      rpc: async () => response,
      from(table) {
        assert.equal(table, "User");
        return {
          update(patch) {
            savedPatch = patch;
            return {
              eq(_column, id) {
                assert.equal(id, "user-1");
                return {
                  select() {
                    return { single: async () => ({ data: updatedUser, error: null }) };
                  },
                };
              },
            };
          },
        };
      },
    };
    const updateProfileAction = loadProfileAction(supabase);
    const form = new FormData();
    form.set("name", "Shourya");
    form.set("username", "shourya");
    form.set("bio", "Updated bio");
    form.set("avatar", "");

    const result = await updateProfileAction(null, form);

    assert.equal(result.ok, true);
    const { updatedAt, ...fields } = savedPatch;
    assert.ok(Number.isFinite(Date.parse(updatedAt)));
    assert.deepEqual(fields, {
      name: "Shourya",
      username: "shourya",
      bio: "Updated bio",
      avatar: "",
    });
    assert.equal(result.user.id, updatedUser.id);
    assert.equal(result.user.name, updatedUser.name);
  });
}

test("unrelated RPC failures never fall back to a direct write", async () => {
  const responses = [
    { data: null, error: { code: "42883", message: "function public.avatar_audit() does not exist" } },
    { data: null, error: { code: "42501", message: "operator does not exist: text = uuid" } },
    { data: { success: false, error: "VALIDATION", message: "Invalid website" }, error: null },
  ];
  for (const response of responses) {
    const action = loadProfileAction({
      auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
      rpc: async () => response,
      from() { assert.fail("Unexpected direct update"); },
    });
    const form = new FormData();
    form.set("bio", "Draft");
    assert.equal((await action(null, form)).ok, false);
  }
});

test("an RPC save separates omitted fields from clears and returns an authenticated read-back", async () => {
  const action = loadProfileAction({
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    rpc: async (name, args) => {
      assert.equal(name, "update_profile");
      assert.deepEqual({ ...args }, {
        p_name: null, p_username: null, p_bio: "Draft", p_website: null, p_location: null, p_avatar: "",
      });
      return { data: { success: true, user: { id: "user-1" } }, error: null };
    },
    from(table) {
      assert.equal(table, "User");
      return {
        select: () => ({
          eq(column, id) {
            assert.equal(column, "id");
            assert.equal(id, "user-1");
            return { single: async () => ({ data: { id, bio: "Draft", avatar: "" } }) };
          },
        }),
      };
    },
  });
  const form = new FormData();
  form.set("bio", "Draft");
  form.set("avatar", "");
  const result = await action(null, form);
  assert.equal(result.ok, true);
  assert.equal(result.user.bio, "Draft");
});

test("an RPC write with a denied read-back reports the database failure", async () => {
  const action = loadProfileAction({
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    rpc: async () => ({ data: { success: true, user: { id: "user-1" } }, error: null }),
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: null, error: { code: "42501", message: "permission denied" } }),
        }),
      }),
    }),
  });
  const form = new FormData();
  form.set("bio", "Draft");
  const result = await action(null, form);
  assert.equal(result.ok, false);
  assert.equal(result.code, "PROFILE_READ_BACK_FAILED");
  assert.equal(result.databaseCode, "42501");
  assert.match(result.error, /saved.*permission denied/);
});

test("a denied fallback write reports failure and skips revalidation", async () => {
  const action = loadProfileAction({
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    rpc: async () => rpcFailures["the RPC is missing"],
    from: () => ({
      update: () => ({
        eq: () => ({
          select: () => ({
            single: async () => ({ data: null, error: { code: "42501", message: "permission denied" } }),
          }),
        }),
      }),
    }),
  }, () => assert.fail("Failed writes must not revalidate the profile"));
  const form = new FormData();
  form.set("bio", "Draft");
  assert.equal((await action(null, form)).code, "PROFILE_WRITE_DENIED");
});
