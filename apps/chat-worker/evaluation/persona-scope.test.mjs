// AI_CHAT_PERSONA_TEST_SCOPE gives a persona version to named test accounts only (guarded production check of
// 9j-v1). Every other user, and every path without a signed-in seeker, keeps the default persona.
import assert from "node:assert/strict";
import test from "node:test";
import { fixture, mockWire, offline } from "./worker-fixture.mjs";
import { bundle, consultants, graphDb, saved } from "./p1-fixture.mjs";
import { productionModel, productionVars } from "./production-env.mjs";

const OWNER = "00000000-0000-4000-8000-000000000001";
const OTHER = "11111111-2222-4333-8444-555555555555";
const scoped = (scope, user) => bundle.scopedPersonaVersion({ AI_CHAT_PERSONA_TEST_SCOPE: scope }, user);

test("the scope names one supported version and valid user ids; anything else gives nobody a persona", () => {
  assert.equal(scoped("9j-v1:" + OWNER, OWNER), "9j-v1");
  assert.equal(scoped(" 9j-v1:" + OTHER + ", " + OWNER.toUpperCase() + " ", OWNER), "9j-v1");
  assert.equal(scoped("9d1-v1:" + OWNER, OWNER), "9d1-v1");
  assert.equal(scoped("9j-v1:" + OTHER, OWNER), undefined);
  for (const scope of [undefined, "", "9j-v1", "9j-v1:", ":" + OWNER, "9x-v1:" + OWNER, "9j-v1:" + OWNER + ",not-a-uuid",
    "9j-v1:*", "9j-v1:" + OWNER + ":" + OWNER, "9J-V1:" + OWNER]) {
    assert.equal(scoped(scope, OWNER), undefined, String(scope));
  }
  assert.equal(scoped("9j-v1:" + OWNER, undefined), undefined);
  assert.equal(scoped("9j-v1:" + OWNER, ""), undefined);
});

async function turn(vars, consultant, question) {
  const seen = [];
  const logs = [];
  await offline(async () => {
    const f = await fixture(bundle.worker, consultants, { roomClass: bundle.ChatRoom, model: productionModel(),
      vars: { ...productionVars(), ...vars }, serviceMirror: true, idempotency: true, profile: { ...saved }, graphDb: graphDb(),
      binding: async (_model, parameters) => {
        seen.push(/\nPersona version: (\S+)/u.exec(parameters.messages[0].content)?.[1] ?? null);
        return new Response(mockWire.reply("Synthetic consultant reply.")).body;
      } });
    const reply = await f.chat(consultant, question);
    assert.equal(reply.source, "cfBinding");
  }, (line) => { try { const event = JSON.parse(line); if (event.ev === "ai_call") logs.push(event.persona_version); } catch { /* text */ } });
  return { seen, logs };
}

test("a chat turn uses the scoped persona only for the named seeker, and the ai_call log says which", async () => {
  const question = "What actually happens in a Reiki session, and what should I not expect from it?";
  assert.deepEqual(await turn({ AI_CHAT_PERSONA_TEST_SCOPE: "9j-v1:" + OWNER }, "ai-healer-aisha", question),
    { seen: ["9j-v1"], logs: ["9j-v1"] });
  // A pilot keeps its own reviewed persona under 9j-v1.
  assert.deepEqual(await turn({ AI_CHAT_PERSONA_TEST_SCOPE: "9j-v1:" + OWNER }, "ai-astro-priya", "What does Venus symbolize?"),
    { seen: ["9d1-v1"], logs: ["9d1-v1"] });
  assert.deepEqual(await turn({ AI_CHAT_PERSONA_TEST_SCOPE: "9j-v1:" + OTHER }, "ai-healer-aisha", question),
    { seen: [null], logs: [null] });
  assert.deepEqual(await turn({}, "ai-healer-aisha", question), { seen: [null], logs: [null] });
  assert.deepEqual(await turn({ AI_CHAT_PERSONA_TEST_SCOPE: "9j-v1:not-a-uuid" }, "ai-healer-aisha", question),
    { seen: [null], logs: [null] });
});

test("production [vars] set neither persona switch", () => {
  const vars = productionVars();
  assert.equal(vars.AI_CHAT_PERSONA_PILOT_VERSION, undefined);
  assert.equal(vars.AI_CHAT_PERSONA_TEST_SCOPE, undefined);
});
