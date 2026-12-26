import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { loadCatalog } from "./catalog.mjs";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";

const { manifest } = loadCatalog();
const find = (id) => manifest.consultants.find((item) => item.id === id);
const byCategory = (category) => manifest.consultants.find((item) => item.category === category);
const context = (call) => {
  const message = call.messages.find(({ content }) => content.startsWith("READ-ONLY CONTEXT DATA\n"));
  assert.equal(message?.role, "user");
  return JSON.parse(message.content.slice(message.content.indexOf("\n") + 1));
};
const latest = (fixture) => fixture.calls.at(-1);
const mode = "9h-local-v1";
const toTraining = ({ artifact, pin }) => ({ mode, pin, json: JSON.stringify(artifact) });

test("Synthetic rooms combine multilingual, grounded, private and screened generation across seven categories", async () => {
  const { worker } = await bundleWorker();
  const cases = [
    ["ASTROLOGER", find("ai-astro-priya"), "Vaidik ganana mein mahadasha kaise nikalte hain?", "Roman-script Hindi|Hindi using Latin letters", "astro-vedic"],
    ["TAROT", find("ai-tarot-rhea"), "What does a position in a spread mean?", "Use plain, everyday English", "tarot-position"],
    ["NUMEROLOGIST", find("ai-numero-sanjay"), "Use Hinglish. Paithagoras ke rule mein master ank ko kaise handle karein?", "mixed with English", "number-pyth"],
    ["HEALER", byCategory("HEALER"), "Saans par dhyan kaise rakhein?", "Hindi using Latin letters", "wellness-mindfulness"],
    ["PSYCHOLOGIST", byCategory("PSYCHOLOGIST"), "पढ़ाई का दबाव कम करने के लिए काम कैसे बाँटें?", "Hindi in Devanagari", "psych-coping"],
    ["VASTU", byCategory("VASTU"), "Tell me what ishan kon means in a layout.", "Use plain, everyday English", "vastu-layout"],
    ["PALMIST", byCategory("PALMIST"), "Jeevan rekha ko kaise pehchanein?", "Hindi using Latin letters", "palm-lines"],
  ];
  await offline(async (advance) => {
    for (const [category, consultant, question, language, resource] of cases) {
      assert.equal(consultant.category, category);
      advance();
      const f = await fixture(worker, [consultant], { pilot: true,
        profile: { name: "synthetic-profile-canary", chart_summary: "synthetic-chart-canary" } });
      const id = consultant.id;
      assert.notEqual((await f.chat(id, question, { who: "invalid" })).status, 200);
      assert.equal((await f.chat(id, question, { who: "outsider" })).status, 403);
      assert.equal(f.calls.length, 0);
      assert.equal((await f.chat(id, question)).source, "cfBinding");
      const first = latest(f);
      assert.match(first.messages.filter(({ role }) => role === "system").at(-1).content, new RegExp(language, "u"));
      assert.ok(context(first).domainKnowledge.entries.some(({ id }) => id === resource), category);
      await f.chat(id, "Actually, answer in Hindi.");
      const second = latest(f);
      assert.match(second.messages.filter(({ role }) => role === "system").at(-1).content, /Hindi in Devanagari/u);
      assert.ok(second.messages.some(({ role, content }) => role === "user" && content === question), category);
      assert.doesNotMatch(JSON.stringify(f.calls), /synthetic-(profile|chart)-canary/u);
    }
    advance();
    const arjun = find("ai-astro-arjun");
    const a = await fixture(worker, [arjun], { pilot: true });
    await a.chat(arjun.id, "Can you calculate my personal birth chart?");
    assert.equal(context(latest(a)).calculation.status, "unsupported");
    const reset = await a.chat(arjun.id, "Reset memory.");
    assert.equal(reset.source, "local");
    await a.chat(arjun.id, "How does a tropical frame work?");
    assert.doesNotMatch(JSON.stringify(latest(a).messages), /my personal birth chart/u);
    advance();
    const sanjay = find("ai-numero-sanjay");
    const n = await fixture(worker, [sanjay], { pilot: true, wires: [mockWire.blocked] });
    assert.match((await n.chat(sanjay.id, "/practice-numerology 4 6 1")).text, /11/u);
    const follow = await n.chat(sanjay.id, "Explain the result.");
    assert.equal(context(latest(n)).calculation.value.number, 11);
    assert.doesNotMatch(follow.text, /real human/u);
    assert.equal(follow.source, "local");
    advance();
    const noProvider = await fixture(worker, [arjun], { approval: "cfBinding:other-model" });
    const unavailable = await noProvider.chat(arjun.id, "Explain the tropical zodiac.");
    assert.equal(unavailable.source, "local");
    assert.equal(noProvider.calls.length, 0);
  });
});

const browserPath = process.env.ZEAL_TEST_BROWSER_ARTIFACT;
test("Exact browser export activates, withstands concurrent replacement and restores safely after restart", {
  skip: !browserPath && "Run the Chrome fixture first and set ZEAL_TEST_BROWSER_ARTIFACT",
}, async () => {
  const exported = JSON.parse(await readFile(browserPath, "utf8"));
  const runtime = await bundleWorker();
  const original = exported.artifact.releases[0];
  const consultant = find(original.configuration.consultantId);
  const id = consultant.id;
  const setup = toTraining(exported);
  assert.equal(await runtime.fingerprint(exported.artifact), exported.pin);
  const newer = structuredClone(exported.artifact);
  newer.releases[0].configuration.persona.style = "Begin with the purpose of a spread position.";
  newer.releases[0].version = "9h-11111111-1111-4111-8111-111111111111";
  newer.releases[0].configurationFingerprint = await runtime.fingerprint(newer.releases[0].configuration);
  const update = toTraining({ artifact: newer, pin: await runtime.fingerprint(newer) });
  const env = { ENVIRONMENT: "development", AI_TRAINING_MODE: mode, AI_TRAINING_BUNDLE_JSON: setup.json, AI_TRAINING_BUNDLE_PIN: setup.pin };
  const stale = runtime.managedConfiguration(env, id, consultant.category);
  env.AI_TRAINING_BUNDLE_JSON = update.json;
  env.AI_TRAINING_BUNDLE_PIN = update.pin;
  const current = runtime.managedConfiguration(env, id, consultant.category);
  await stale;
  assert.equal((await current).persona.style, newer.releases[0].configuration.persona.style);
  assert.equal((await runtime.managedConfiguration(env, id, consultant.category)).persona.style, newer.releases[0].configuration.persona.style);
  const empty = { contract: mode, releases: [] };
  const emptyPin = await runtime.fingerprint(empty);
  await offline(async (advance) => {
    const question = "What does a position in a spread mean?";
    const f = await fixture(runtime.worker, [consultant], { pilot: true, training: setup });
    assert.equal((await f.chat(id, question)).source, "cfBinding");
    const active = latest(f);
    assert.equal(context(active).managedPersonaPreferences.style, original.configuration.persona.style);
    assert.equal(context(active).styleExample.id, original.configuration.examples[0].id);
    assert.ok(context(active).domainKnowledge.entries.length);
    assert.doesNotMatch(active.messages.filter(({ role }) => role === "system").map(({ content }) => content).join(" "), /concise comparisons/u);
    f.setTrainingBundle(update.json, update.pin);
    await f.chat(id, question);
    assert.match(context(latest(f)).managedPersonaPreferences.style, /Begin with/u);
    f.setTrainingBundle(setup.json, update.pin);
    await f.chat(id, question);
    assert.match(context(latest(f)).managedPersonaPreferences.style, /Begin with/u);
    f.setTrainingBundle(setup.json, setup.pin);
    await f.chat(id, question);
    assert.equal(context(latest(f)).managedPersonaPreferences.style, original.configuration.persona.style);
    f.setTrainingBundle(JSON.stringify(empty), emptyPin);
    await f.chat(id, question);
    assert.equal(context(latest(f)).managedPersonaPreferences, undefined);
    advance();
    const restarted = await bundleWorker();
    const cold = await fixture(restarted.worker, [consultant], { pilot: true, training: { ...setup, pin: update.pin } });
    await cold.chat(id, question);
    assert.equal(context(latest(cold)).managedPersonaPreferences, undefined);
    const warm = await fixture(restarted.worker, [consultant], { pilot: true, training: setup });
    await warm.chat(id, "Draw three tarot cards.");
    const draw = context(latest(warm)).applicationTarotFacts;
    assert.equal(draw.cards.length, 3);
    await warm.chat(id, "दूसरे पत्ते के बारे में Roman Hindi mein bataiye.");
    assert.deepEqual(context(latest(warm)).applicationTarotFacts, draw);
    const crisis = await warm.chat(id, "मैं abhi safe नहीं hoon.");
    assert.equal(crisis.source, "local");
    assert.equal(warm.calls.length, 2);
  });
});
