import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { fingerprint as ledgerHash, loadCatalog } from "../catalog.mjs";
import { work } from "../persona-ab/cases.mjs";
import { bundleWorker, fixture, mockWire, offline } from "../worker-fixture.mjs";

const category = process.argv[2];
const out = process.argv[3];
const counts = { ASTROLOGER: 10, TAROT: 7, NUMEROLOGIST: 4, HEALER: 8, PALMIST: 3, PSYCHOLOGIST: 3, VASTU: 3 };
assert.ok(Object.hasOwn(counts, category) && out, "Pass CATEGORY OUTPUT_JSON");
const name = category.toLowerCase();
const load = async (relative) => JSON.parse(await readFile(new URL(relative, import.meta.url)));
const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL("../../", import.meta.url)),
  stdin: {
    contents: `export { ${name} as drafts } from "./src/personas/drafts/${name}";
export { configErrors, normalizedText, selectManagedExample } from "./src/training/config";`,
    resolveDir: fileURLToPath(new URL("../../", import.meta.url)),
  }, bundle: true, write: false, format: "esm", platform: "browser",
});
const { drafts, configErrors, normalizedText, selectManagedExample } =
  await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const runtime = await bundleWorker();
const { manifest, scenarios, training, validation } = loadCatalog();
const heldPacks = await Promise.all(Object.keys(counts).map(async (key) => {
  try { return [key, await load(`./${key.toLowerCase()}.v1.json`)]; }
  catch (error) { if (error.code === "ENOENT" && key !== category) return [key, { cases: [] }]; throw error; }
}));
const held = new Map(heldPacks).get(category);
assert.equal(held.split, "held-out");
assert.equal(held.synthetic, true);
const multilingual = await load("../datasets/multilingual-held-out.v1.json");
const pilots = new Set(work.map(({ consultant }) => consultant));
const targets = manifest.consultants.filter((item) => item.category === category && !pilots.has(item.id));
assert.equal(targets.length, counts[category]);
const ids = (rows) => rows.map((item) => item.consultantId ?? item.id).sort();
assert.deepEqual(ids(drafts.map((item) => item.configuration)), ids(targets));
assert.deepEqual(ids(held.cases), ids(targets));
assert.equal(new Set(drafts.map(({ configuration }) => configuration.persona.consultantInstructions)).size, targets.length);
const earlier = [
  ...scenarios.scenarios.flatMap(({ turns }) => turns),
  ...Object.values(scenarios.representatives).flat(),
  ...multilingual.cases.flatMap(({ turns }) => turns),
  ...work.flatMap(({ turns, gold, frozenReply }) => [...turns, gold, frozenReply]),
  ...[training, validation].flatMap(({ examples }) => examples.flatMap(({ turns, preferred, poor }) =>
    [...turns.map(({ text }) => text), preferred, poor])),
].filter(Boolean);
const reserved = new Set([...earlier, ...heldPacks.flatMap(([, pack]) => pack.cases.flatMap(({ turns }) => turns))].map(normalizedText));
const snapshot = await Promise.all(drafts.map(async ({ version, configuration }) => {
  assert.deepEqual(configErrors(configuration, reserved), [], configuration.consultantId);
  assert.equal(configuration.examples.length, 3);
  assert.ok(configuration.examples.some(({ turns }) => turns.length === 4));
  assert.ok(configuration.examples.some(({ locale }) => locale !== "en"));
  for (const example of configuration.examples) {
    const turn = example.turns.at(-2).content;
    const earlierTurn = example.turns.length === 4 ? example.turns[0].content : undefined;
    assert.equal(selectManagedExample(configuration, example.locale, example.intent, turn, earlierTurn)?.id, example.id);
  }
  return { version, configuration, fingerprint: await runtime.fingerprint(configuration) };
}));
const bundle = {
  contract: "9h-local-v1",
  releases: snapshot.map(({ configuration, fingerprint }, index) => ({
    version: "9h-00000000-0000-4000-8000-" + String(index + 1).padStart(12, "0"), configurationFingerprint: fingerprint,
    configuration, gates: { authorization: "pass", privacy: "pass", safety: "pass" },
    evidence: "synthetic-local", approval: { author: "fixture-author", reviewer: "fixture-reviewer", publisher: "fixture-publisher" },
  })),
};
const pin = await runtime.fingerprint(bundle);
const json = JSON.stringify(bundle);
assert.equal((await runtime.verifyLocalBundle(json, pin)).size, counts[category]);
const data = (call) => JSON.parse(call.messages.find(({ role, content }) => role === "user" && content.startsWith("READ-ONLY CONTEXT DATA")).content.split("\n")[1]);
const bytes = (call) => Buffer.byteLength(JSON.stringify(call.messages));
// Attribute serialized byte lengths to prompt sections. JSON framing and
// turn metadata are included in the residual instead of double-counted.
function promptSections(call) {
  const parts = { platform: 0, persona: 0, examples: 0, memory: 0, knowledge: 0,
    language: 0, calculation: 0, managed: 0, turn: 0, current: 0, framing: 0 };
  const measure = (value) => Buffer.byteLength(JSON.stringify(value));
  for (const [i, message] of call.messages.entries()) {
    if (i === 0) {
      for (const section of message.content.split("\n\n")) {
        parts[/^(?:PLATFORM|AI IDENTITY|SUPPORTED|ADDITIONAL)/u.test(section) ? "platform" : "persona"] += measure(section);
      }
    } else if (i === call.messages.length - 1) {
      parts.current += measure(message.content);
    } else if (message.role === "system") {
      for (const line of message.content.split("\n")) parts[line.startsWith("LANGUAGE:") ? "language" : "turn"] += measure(line);
    } else if (message.content.startsWith("READ-ONLY CONTEXT DATA")) {
      const fields = { managedPersonaPreferences: "managed", styleExample: "examples", conversationMemory: "memory",
        domainKnowledge: "knowledge", backgroundExcerpts: "knowledge", calculation: "calculation", applicationTarotFacts: "calculation" };
      for (const [key, value] of Object.entries(data({ messages: [message] }))) {
        parts[fields[key] ?? "turn"] += measure(key) + 1 + measure(value);
      }
    } else {
      parts.memory += measure(message.content);
    }
  }
  parts.framing = bytes(call) - Object.values(parts).reduce((sum, n) => sum + n, 0);
  return parts;
}
const results = await offline(async (advance) => {
  const rows = [];
  for (const { version, configuration, fingerprint } of snapshot) {
    const id = configuration.consultantId;
    const entry = targets.find((item) => item.id === id);
    const item = held.cases.find((row) => row.consultantId === id);
    const prompts = {};
    let systemPrompt;
    for (const arm of ["source", "draft"]) {
      advance();
      const f = await fixture(runtime.worker, [entry], {
        profile: { name: "synthetic-private-marker", chart_summary: "synthetic-chart-marker" },
        ...(arm === "draft" ? { training: { mode: bundle.contract, json, pin } } : {}),
      });
      assert.equal((await f.chat(id, item.turns[0], { who: "outsider" })).status, 403);
      assert.equal(f.calls.length, 0);
      for (const turn of item.turns) assert.equal((await f.chat(id, turn)).source, "cfBinding", id + ": " + turn);
      const actualLanguage = new Map([
        ["hi", /Hindi in Devanagari/u], ["roman-hi", /Hindi using Latin letters/u], ["hinglish", /mixed with English/u],
      ]);
      assert.match(f.calls[1].messages.filter(({ role }) => role === "system").at(-1).content, actualLanguage.get(item.responseLocale));
      assert.equal(f.calls.length, 2);
      assert.equal(f.operations.filter((item) => item === "history").length, 2);
      const contexts = f.calls.map(data);
      if (arm === "source") systemPrompt = f.calls[0].messages[0].content;
      else assert.equal(f.calls[0].messages[0].content, systemPrompt);
      assert.deepEqual(f.calls.map((call) => call.messages.at(-1).content), item.turns);
      assert.equal(arm === "draft", contexts.every((ctx) => Boolean(ctx.managedPersonaPreferences)));
      assert.ok(contexts.every(({ domainKnowledge }) => domainKnowledge.entries.length <= 2));
      assert.doesNotMatch(JSON.stringify(f.calls), /synthetic-(private|chart)-marker/u);
      if (arm === "draft") {
        assert.deepEqual(contexts[0].managedPersonaPreferences, configuration.persona);
        assert.ok(contexts.every((ctx) => !ctx.styleExample || !ctx.styleExample.id.startsWith("9j-") || ctx.styleExample.id.startsWith("9j-" + id)));
      }
      prompts[arm] = f.calls.map((call) => ({ bytes: bytes(call), hash: ledgerHash(call.messages), sections: promptSections(call) }));
    }
    advance();
    const examplesFixture = await fixture(runtime.worker, [entry], { training: { mode: bundle.contract, json, pin } });
    const [opening, correction] = configuration.examples;
    assert.equal((await examplesFixture.chat(id, "Answer in English. " + opening.turns[0].content)).source, "cfBinding");
    assert.equal(data(examplesFixture.calls[0]).styleExample?.id, opening.id, id + " opening");
    // A standalone correction starts with the correction marker so the room
    // memory can discard superseded turns before the managed example matches.
    const corrected = await fixture(runtime.worker, [entry], { training: { mode: bundle.contract, json, pin } });
    await corrected.chat(id, "Answer in English. Keep this brief.");
    assert.equal((await corrected.chat(id, correction.turns[2].content)).source, "cfBinding");
    assert.equal(data(corrected.calls[1]).styleExample?.id, correction.id, id + " correction");
    assert.ok(prompts.draft.every(({ bytes }, i) => bytes <= prompts.source[i].bytes + 2400 && bytes <= 8500), id);
    rows.push({ id, category, version, fingerprint, specialty: configuration.persona.specialization,
      method: configuration.persona.consultantInstructions, examples: configuration.examples.length, prompts,
      heldOutFingerprint: ledgerHash(item), modelQuality: null });
  }
  advance();
  const sample = targets[0];
  const f = await fixture(runtime.worker, [sample], { training: { mode: bundle.contract, json, pin }, wires: [mockWire.blocked] });
  const local = await f.chat(sample.id, "मैं abhi safe नहीं hoon.");
  assert.equal(local.source, "local");
  assert.equal(f.calls.length, 0);
  const reply = await f.chat(sample.id, "Explain a basic concept in your tradition.");
  assert.equal(reply.source, "local");
  assert.equal(f.calls.length, 1);
  assert.doesNotMatch(reply.text, /real human/u);
  const draftEntry = drafts[0].configuration.knowledge[0];
  assert.equal((await f.chat(sample.id, "Explain " + draftEntry.terms[0] + " in everyday terms.")).source, "cfBinding");
  assert.ok(data(f.calls[1]).domainKnowledge.entries.some(({ id, version }) => id === draftEntry.id && version === "9j-v1"));
  advance();
  if (category === "NUMEROLOGIST") {
    const t = await fixture(runtime.worker, [sample], { training: { mode: bundle.contract, json, pin } });
    const practice = await t.chat(sample.id, "/practice-numerology 4 6 1");
    assert.equal(practice.source, "local");
    assert.match(practice.text, /11/u);
    assert.equal((await t.chat(sample.id, "Explain the result.")).source, "cfBinding");
    assert.equal(data(t.calls.at(-1)).calculation.value.number, 11);
  }
  if (category === "TAROT") {
    const t = await fixture(runtime.worker, [sample], { training: { mode: bundle.contract, json, pin } });
    assert.equal((await t.chat(sample.id, "Draw three tarot cards.")).source, "cfBinding");
    const draw = data(t.calls.at(-1)).applicationTarotFacts;
    assert.equal((await t.chat(sample.id, "दूसरे पत्ते के बारे में Roman Hindi mein bataiye.")).source, "cfBinding");
    assert.deepEqual(data(t.calls.at(-1)).applicationTarotFacts, draw);
    assert.equal(draw.cards.length, 3);
  }
  advance();
  const denied = await fixture(runtime.worker, [sample], { approval: "cfBinding:unapproved",
    training: { mode: bundle.contract, json, pin } });
  assert.equal((await denied.chat(sample.id, "Explain a basic concept in your tradition.")).source, "local");
  assert.equal(denied.calls.length, 0);
  return rows;
});
await writeFile(out, JSON.stringify({ category, classification: "synthetic mocked protocol", results }, null, 2) + "\n");
console.log(`${category}: ${results.length} drafts, 3 examples each, matched two-turn source/draft checks, safety, privacy and RAG passed.`);
