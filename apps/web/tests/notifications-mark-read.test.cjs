const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");

function loadService(error) {
  const moduleInstance = { exports: {} };
  const source = readFileSync(resolve(__dirname, "../lib/notifications/service.ts"), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  new Function("require", "module", "exports", outputText)((key) => {
    if (key === "@zeal/database/server") {
      return {
        createAdminClient: () => ({
          from: () => {
            const query = {
              update: () => query,
              eq: () => query,
              then: (resolve, reject) => Promise.resolve({ error }).then(resolve, reject),
            };
            return query;
          },
        }),
      };
    }
    if (key === "@/lib/emails") return { sendEmail: async () => {} };
    if (key === "@/lib/emails/templates") return { emailTemplates: {} };
    if (key === "@/lib/realtime/server") return { serverPublish: async () => {} };
    return require(key);
  }, moduleInstance, moduleInstance.exports);
  return moduleInstance.exports.NotificationService;
}

test("notification read updates surface database failures", async () => {
  const service = loadService({ message: "database unavailable" });
  await assert.rejects(service.markAsRead("notification-id", "user-id"), /database unavailable/);
  await assert.rejects(service.markAllAsRead("user-id"), /database unavailable/);
});
