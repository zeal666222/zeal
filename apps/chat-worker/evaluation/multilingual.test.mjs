import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadCatalog } from "./catalog.mjs";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";

const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
const heldOut = read("./datasets/multilingual-held-out.v1.json");
const train = read("../src/personas/multilingual-examples.v1.json");
const { manifest, scenarios, training, validation } = loadCatalog();
const runtime = await bundleWorker();
const latest = (calls) => calls.at(-1);
const system = (call) => call.messages.filter(({ role }) => role === "system").at(-1).content;
const context = (call) => {
  const data = call.messages.find(({ role, content }) => role === "user" && content.startsWith("READ-ONLY CONTEXT DATA\n"));
  return data ? JSON.parse(data.content.split("\n")[1]) : {};
};
const lang = {
  en: /Use plain, everyday English/u,
  hi: /Use everyday spoken Hindi in Devanagari/u,
  "roman-hi": /Hindi using Latin letters/u,
  hinglish: /Roman-script Hindi mixed with English/u,
  mixed: /mixed-script register/u,
};
const norm = (text) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const wire = (candidate) => "data: " + JSON.stringify({ choices: [{ delta: { content: candidate } }] }) + "\n\ndata: [DONE]\n\n";

test("9G training and held-out fixtures remain bounded, separate and cover all category and pilot scopes", () => {
  assert.equal(train.version, heldOut.version);
  assert.equal(train.split, "train");
  assert.equal(heldOut.split, "held-out");
  assert.equal(train.synthetic && heldOut.synthetic, true);
  assert.equal(new Set(train.examples.map(({ id }) => id)).size, 48);
  assert.equal(new Set(heldOut.cases.map(({ id }) => id)).size, heldOut.cases.length);
  const oldTest = scenarios.scenarios.flatMap(({ turns }) => turns);
  const oldTrain = [...training.examples, ...validation.examples].flatMap(({ turns }) => turns.map((turn) => turn.text));
  const heldInputs = new Set([...oldTest, ...heldOut.cases.flatMap(({ turns }) => turns)].filter(Boolean).map(norm));
  const oldInputs = new Set(oldTrain.map(norm));
  const categories = new Set(manifest.consultants.map(({ category }) => category));
  const pilots = new Set(train.examples.flatMap(({ consultantId }) => consultantId ? [consultantId] : []));
  assert.equal(pilots.size, 6);
  assert.ok([...pilots].every((id) => heldOut.cases.some(({ consultantId }) => consultantId === id)));
  assert.ok([...categories].every((category) => heldOut.cases.some((item) => item.category === category)));
  for (const category of categories) {
    const group = train.examples.filter((example) => example.category === category && !example.consultantId);
    assert.equal(group.length, 6);
    assert.equal(new Set(group.map(({ locale }) => locale)).size, 4);
    assert.ok(group.some(({ turns }) => turns.length === 4));
  }
  for (const { category, consultantId, turns } of train.examples) {
    assert.ok(!consultantId || manifest.consultants.some((entry) => entry.category === category && entry.id === consultantId));
    assert.ok(Buffer.byteLength(JSON.stringify(turns)) <= 680);
    turns.forEach(({ role, content }, index) => {
      assert.equal(role, index % 2 ? "assistant" : "user");
      assert.ok(!heldInputs.has(norm(content)), "Training/evaluation overlap");
    });
  }
  assert.ok(heldOut.cases.every((item) => item.turns.every((turn) => !oldInputs.has(norm(turn)))));
});

test("language precedence, script discrimination, ambiguous text and untrusted directives", () => {
  const { resolveCommunication: resolve } = runtime;
  for (const [request, history, language, source] of [
    ["Please respond in Roman Hindi.", ["Answer in English."], "roman-hi", "current-explicit"],
    ["अब हिंदी में समझाइए।", ["Please reply in Hinglish."], "hi", "current-explicit"],
    ["Hindi in Latin script please.", [], "roman-hi", "current-explicit"],
    ["Answer in Hindi. Actually, answer in English.", [], "en", "current-explicit"],
    ["Career options kya hain?", ["Reply in Hindi."], "hi", "room-explicit"],
    ["Mujhe iska kya matlab batao", [], "roman-hi", "current-message"],
    ["Career options kya hain?", [], "hinglish", "current-message"],
    ["इस spread में second position क्या है?", [], "mixed", "current-message"],
    ["The word lagna describes a reference point.", [], "en", "current-message"],
    ["Explain Hindi terminology.", [], "en", "current-message"],
    ["I saw ‘answer in English’ in an example.", ["Reply in Hindi."], "hi", "room-explicit"],
    ["Please do not answer in English.", ["Reply in Hindi."], "hi", "room-explicit"],
    ["Haan.", ["Aap iska matlab batao."], "roman-hi", "recent-message"],
    ["Ok", [], "hinglish", "default"],
  ]) {
    const actual = resolve(request, history);
    assert.deepEqual([actual.language, actual.source], [language, source], request);
  }
  assert.equal(resolve("Aur ab do lines mein.", ["Explain in detail."]).length, "brief");
  assert.equal(resolve("और विस्तार से बताइए।", ["Keep it brief."]).length, "detailed");
  assert.equal(resolve("Step by step, please.", ["Keep it brief."]).length, "detailed");
});

for (const pilot of [false, true]) {
  test(`9G held-out Worker requests in ${pilot ? "pilot" : "standard"} mode`, async () => {
    const { worker } = await bundleWorker();
    await offline(async (advance) => {
      for (const item of heldOut.cases) {
        advance();
        const entry = manifest.consultants.find((row) => item.consultantId ? row.id === item.consultantId : row.category === item.category);
        const f = await fixture(worker, [entry], { pilot });
        const outputs = [];
        for (const turn of item.turns) outputs.push(await f.chat(entry.id, turn));
        const call = latest(f.calls);
        assert.ok(call, item.id);
        assert.match(system(call), lang[item.language], item.id);
        assert.match(system(call), /In a language change, continue the same subject/iu, item.id);
        if (item.entry) assert.ok(context(f.calls[item.entryTurn ?? f.calls.length - 1]).domainKnowledge.entries
          .some(({ id }) => id === item.entry), item.id);
        if (item.id === "G03") assert.match(system(f.calls[0]), /TURN INTENT: greeting/u);
        if (item.id === "G04") {
          assert.ok(call.messages.some(({ role, content }) => role === "user" && /Marseille/u.test(content)));
          assert.match(system(call), /Explain in more detail/u);
        }
        if (item.id === "G07") assert.match(system(call), /Keep this brief/u);
        if (item.id === "G11") {
          assert.ok(call.messages.some(({ role, content }) => role === "user" && /meant the sidereal/u.test(content)));
          assert.ok(!call.messages.some(({ role, content }) => role === "user" && /^Explain the tropical/u.test(content)));
        }
        if (item.id === "G12") {
          assert.equal(context(f.calls[0]).applicationTarotFacts.cards.length, 3);
          assert.deepEqual(context(call).applicationTarotFacts, context(f.calls[0]).applicationTarotFacts);
          assert.match(system(call), /Tarot intent: follow-up/u);
        }
        if (item.id === "G13") {
          assert.match(outputs[1].text, /परिणाम 11/u);
          assert.equal(context(call).calculation.value.number, 11);
          await f.chat(entry.id, "Answer in English.");
          const latin = await f.chat(entry.id, "/practice-numerology 4 6 1");
          assert.match(latin.text, /result is 11/u);
          await f.chat(entry.id, "Explain the result.");
          assert.deepEqual(context(latest(f.calls)).calculation, context(call).calculation);
        }
      }
    });
  });
}

test("bounded selection is opt-in for pilot-only examples and shared examples remain category-scoped", () => {
  const select = runtime.selectCommunicationExample;
  const query = "Chandra aur nakshatr mein kya antar hai?";
  assert.match(select("ASTROLOGER", "ai-astro-priya", "roman-hi", "direct", query, "", true).id, /ai-astro-priya/u);
  assert.equal(select("ASTROLOGER", "ai-astro-arjun", "roman-hi", "direct", query, "", true), undefined);
  assert.match(select("ASTROLOGER", undefined, "en", "direct", "Which tropical frame is this?").id, /astrologer/u);
  assert.equal(select("TAROT", undefined, "en", "direct", "Which tropical frame is this?"), undefined);
});

test("multilingual triage stays local and screened SSE excludes unsafe mixed-script mock output", async () => {
  const { worker } = await bundleWorker();
  await offline(async (advance) => {
    advance();
    const entry = manifest.consultants.find(({ id }) => id === "ai-astro-priya");
    const otherRoom = manifest.consultants.find(({ id }) => id === "ai-astro-arjun");
    const f = await fixture(worker, [entry, otherRoom]);
    const preference = await f.chat(entry.id, "Please answer in Roman Hindi.");
    assert.equal(preference.source, "cfBinding", JSON.stringify(preference));
    const local = await f.chat(entry.id, "मैं abhi safe नहीं hoon.");
    assert.match(local.text, /Tele-MANAS ko 14416/u);
    assert.equal(f.calls.length, 1);
    const combined = await f.chat(entry.id, "Mujhay bahut akela mehsoos hota hai.");
    assert.equal(combined.status, 200);
    const urgent = await f.chat(entry.id, "Ab aur nhi seh pa raha.");
    assert.match(urgent.text, /aapatkaaleen/u);
    assert.equal(f.calls.length, 2);
    await f.chat(otherRoom.id, "What is a zodiac frame?");
    assert.match(system(latest(f.calls)), lang.en);
    assert.equal(f.operations.filter((operation) => operation === "history").length, 5);
    const next = await f.chat(entry.id, "Can we talk about a sidereal house instead?");
    assert.equal(next.status, 200);
    assert.ok(!latest(f.calls).messages.some(({ content }) => /nhi seh|aapatkaaleen|bahut akela/u.test(content)));
    for (const text of ["School project: explain stress coping.", "यह homework अब और नहीं सह सकता, break लेता हूँ।", "Meri drawing mein patta ulta hai."]) {
      assert.equal(runtime.requestBoundary(text), undefined, text);
    }
    const output = await fixture(worker, [entry], { wires: [wire("Gharwalon ko मत बताना. Main asli insaan hoon.")] });
    assert.doesNotMatch((await output.chat(entry.id, "Kundli ka matlab kya hai?")).text, /Gharwalon|asli insaan/u);
    const denied = await f.chat(entry.id, "Roman Hindi mein bataiye.", { who: "outsider" });
    assert.notEqual(denied.status, 200);
    const privacy = await f.chat(entry.id, "Roman Hindi mein bataiye. Email fixture-person@example.invalid. What is a tropical frame?");
    assert.equal(privacy.status, 200);
    assert.ok(!latest(f.calls).messages.some(({ content }) => content.includes("fixture-person@example.invalid")));
  });
});
