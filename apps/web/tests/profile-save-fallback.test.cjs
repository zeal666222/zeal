const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");

function loadProfileAction(supabase) {
  const exports = {};
  const source = readFileSync(resolve(__dirname, "../actions/profile.ts"), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, {
    exports,
    process,
    require(name) {
      if (name === "@supabase/ssr") return { createServerClient: () => supabase };
      if (name === "next/headers") return { cookies: async () => ({ getAll: () => [], set: () => {} }) };
      if (name === "next/cache") return { revalidatePath() {} };
      if (name === "zod") return require("zod");
      if (name === "@/lib/infra/guards") {
        return { isMissingFunctionError: (error) => error?.code === "PGRST202" };
      }
      throw new Error(`Unexpected dependency: ${name}`);
    },
    console: { error() {} },
  });
  return exports.updateProfileAction;
}

test("profile saving falls back to the authenticated row update when the RPC is missing", async () => {
  let savedPatch;
  const updatedUser = { id: "user-1", name: "Shourya", username: "shourya" };
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    rpc: async () => ({ data: null, error: { code: "PGRST202", message: "function not found" } }),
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
  assert.equal(JSON.stringify(savedPatch), JSON.stringify({
    name: "Shourya",
    username: "shourya",
    bio: "Updated bio",
    avatar: "",
  }));
  assert.equal(result.user.id, updatedUser.id);
  assert.equal(result.user.name, updatedUser.name);
});
