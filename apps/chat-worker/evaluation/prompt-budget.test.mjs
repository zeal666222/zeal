// Long rooms and long messages ran every category over the 8192-byte input ceiling (evaluation/persona-ab,
// maxInputBytes): up to 10,207 bytes with production settings and the knowledge graph. Every request is now fitted to
// INPUT_TARGET_BYTES (8192 minus a 512-byte margin) by leaving out older history and background first. The safety and
// persona prompt, the turn rules, the application facts and the seeker's current message are never cut, so only a long
// message can use the margin. The model is a scripted fixture; nothing leaves this machine.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionModel, productionVars } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const { manifest } = loadCatalog();
const CEILING = 8192;
const TARGET = CEILING - 512;
const CONTEXT = "READ-ONLY CONTEXT DATA\n";
const bytes = (messages) => Buffer.byteLength(JSON.stringify(messages));
const contextOf = (messages) => {
  const message = messages.find(({ role, content }) => role === "user" && content.startsWith(CONTEXT));
  return message ? JSON.parse(message.content.slice(CONTEXT.length)) : {};
};
const historyOf = (messages) => messages.slice(1, messages.findLastIndex(({ role }) => role === "system"));

function graphDb() {
  const db = new DatabaseSync(":memory:");
  for (const file of ["001_schema.sql", "003_consultant_identity.sql", "008_consultant_knowledge_graph.sql",
    "009_consultant_graph_roster.sql", "010_consultant_graph_release.sql"]) {
    db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
  }
  return db;
}

const LONG = {
  en: "I want to explain my situation properly before you answer. I have been working at the same company for almost four years. My manager keeps telling me a promotion is coming, but every review cycle it gets postponed for a different reason. Meanwhile a friend has offered me a role at a smaller firm with more responsibility but less security, and my family is worried because we just took a home loan. I feel stuck between loyalty, money and wanting to grow, and I keep going round in circles at night. How should I think about this decision, what should I weigh first, and what small step could I take this week to get more clarity without rushing into anything?",
  hi: "जवाब देने से पहले मैं अपनी स्थिति ठीक से समझाना चाहता हूँ। मैं लगभग चार साल से एक ही कंपनी में काम कर रहा हूँ। मेरे मैनेजर हर बार कहते हैं कि प्रमोशन आने वाला है, लेकिन हर रिव्यू में किसी न किसी कारण से टल जाता है। इसी बीच एक दोस्त ने छोटी कंपनी में ज़्यादा ज़िम्मेदारी वाला काम ऑफ़र किया है, पर वहाँ सुरक्षा कम है, और परिवार चिंतित है क्योंकि हमने अभी होम लोन लिया है। मुझे इस फैसले के बारे में कैसे सोचना चाहिए, और इस हफ़्ते कौन सा छोटा कदम उठाऊँ?",
};
const PRIOR = {
  en: ["Hi, I have a question about work and stress.", "It has been going on for a few months now.", "Can you explain that last point a bit more?"],
  hi: ["नमस्ते, मेरा काम और तनाव के बारे में एक सवाल है।", "यह कुछ महीनों से चल रहा है।", "आखिरी बात थोड़ा और समझाइए?"],
};
const TAROT_DRAW = { en: "Please draw three cards for my career question.", hi: "कृपया मेरे करियर के सवाल के लिए तीन कार्ड निकालिए।" };
const reply = (language, n) => language === "hi"
  ? `यह उत्तर संख्या ${n} है। ` + "आपकी स्थिति में धैर्य और स्पष्ट सोच दोनों मदद करेंगे, और एक छोटा व्यावहारिक कदम उठाना उपयोगी होगा। ".repeat(3)
  : `This is reply number ${n}. ` + "In your situation both patience and clear thinking help, and one small practical step is useful. ".repeat(6);

// Three exchanges with full-length replies, then a long message: 44 consultants × en/hi × unset/9d1-v1/9j-v1.
const runs = [];
await offline(async (advance) => {
  for (const entry of manifest.consultants) {
    for (const language of ["en", "hi"]) {
      for (const version of [undefined, "9d1-v1", "9j-v1"]) {
        const prior = entry.category === "TAROT" ? [TAROT_DRAW[language], ...PRIOR[language].slice(1)] : PRIOR[language];
        const turns = [...prior, LONG[language]];
        const replies = turns.map((_, n) => reply(language, n + 1));
        const f = await fixture(worker, manifest.consultants, { roomClass: ChatRoom, model: productionModel(), graphDb: graphDb(),
          vars: { ...productionVars(), AI_CHAT_PERSONA_PILOT_VERSION: version }, wires: replies.map(mockWire.reply) });
        const answers = [];
        for (const text of turns) {
          advance(); advance(); await f.refreshAuth();
          answers.push(await f.chat(entry.id, text));
        }
        runs.push({ label: `${entry.id}/${language}/${version ?? "off"}`, entry, language, turns, replies, answers, calls: f.calls });
      }
    }
  }
});

test("44 consultants × long history and long messages × three persona settings stay under the 8192-byte ceiling", () => {
  assert.equal(runs.length, 44 * 2 * 3);
  for (const { label, calls } of runs) {
    assert.equal(calls.length, 4, label);
    for (const [index, { messages }] of calls.entries()) assert.ok(bytes(messages) <= CEILING, `${label} call ${index}: ${bytes(messages)} bytes`);
  }
  // English rooms keep the full 512-byte margin; only a long Hindi message (3 bytes a letter) may use part of it.
  for (const { label, language, calls } of runs) if (language === "en") assert.ok(bytes(calls[3].messages) <= TARGET, label);
});

test("the seeker's message, the safety and persona prompt, the turn rules and the application facts are never cut", () => {
  for (const { label, entry, turns, calls } of runs) {
    for (const [index, { messages }] of calls.entries()) {
      assert.equal(messages.at(-1).content, turns[index], label);
      // Per-turn notes are appended to the system prompt; every persona section before them is the same in each call.
      const persona = (content) => content.slice(0, content.indexOf("\n\nCONVERSATION\n"));
      assert.equal(persona(messages[0].content), persona(calls[0].messages[0].content), label);
      for (const section of ["AI IDENTITY", "SUPPORTED CAPABILITIES", "CATEGORY EXPERTISE", "INDIVIDUAL STYLE", "CONVERSATION"]) {
        assert.ok(messages[0].content.includes("\n\n" + section + "\n"), `${label}: ${section}`);
      }
      assert.match(messages.findLast(({ role }) => role === "system").content, /^TURN INTENT: /u, label);
      const history = historyOf(messages);
      assert.ok(history.length === 0 || history[0].role === "user", label);
    }
    assert.ok(calls[0].messages[0].content.startsWith("PLATFORM SAFETY AND PRIVACY\n"), label);
    assert.match(calls[0].messages[0].content, /These rules take priority over persona/u, label);
    const spread = contextOf(calls[0].messages).applicationTarotFacts;
    if (entry.category === "TAROT") assert.equal(spread?.cards?.length, 3, label);
    // Every Tarot draw or follow-up turn carries the same spread, whole (other turns never had one).
    for (const { messages } of calls) {
      if (/Tarot intent: (?:draw|follow-up)\./u.test(messages.findLast(({ role }) => role === "system").content)) {
        assert.deepEqual(contextOf(messages).applicationTarotFacts, spread, label);
      }
    }
  }
});

test("only a request that still needs room loses optional context, and the latest exchange always stays", () => {
  for (const { label, turns, replies, calls } of runs) {
    // The second turn is short: its history is the whole first exchange, nothing trimmed.
    // (Room memory already shortens each stored message to 680 bytes; the budget adds nothing here.)
    const second = historyOf(calls[1].messages).map(({ content }) => content);
    assert.equal(second.length, 2, label);
    assert.equal(second[0], turns[0], label);
    assert.ok(replies[0].startsWith(second[1].replace(/…$/u, "")) && Buffer.byteLength(second[1]) > 600, label);
    const last = calls[3].messages;
    const history = historyOf(last);
    // The latest exchange (possibly shortened) is always the one just before the long message.
    assert.ok(turns[2].startsWith(history.at(-2).content.replace(/…$/u, "")), label);
    assert.ok(replies[2].startsWith(history.at(-1).content.replace(/…$/u, "")), label);
    if (bytes(last) > TARGET) {
      // Over the target only once every optional part is gone.
      const context = contextOf(last);
      for (const key of ["domainKnowledge", "backgroundExcerpts", "styleExample"]) assert.ok(!(key in context), `${label}: ${key}`);
      // The consultant's graph knowledge goes only when keeping it would pass the ceiling (persona allowance included).
      assert.equal(history.length, 2, label);
      assert.ok(history.every(({ content }) => Buffer.byteLength(content) <= 160), label);
    }
  }
});

test("reply behaviour is unchanged: every turn is answered with the model's own text", () => {
  for (const { label, replies, answers } of runs) {
    for (const [index, answer] of answers.entries()) {
      assert.equal(answer.status, 200, label);
      assert.equal(answer.source, "cfBinding", label);
      assert.equal(answer.text.trim(), replies[index].trim(), label);
    }
  }
});

test("no pilot or draft persona adds more than the 448-byte allowance the budget sets aside for it", () => {
  const system = new Map(runs.map(({ label, calls }) => [label, Buffer.byteLength(JSON.stringify(calls[0].messages[0]))]));
  let largest = 0;
  for (const { label, entry, language } of runs) {
    const growth = system.get(label) - system.get(`${entry.id}/${language}/off`);
    largest = Math.max(largest, growth);
    assert.ok(growth <= 448, `${label}: +${growth} bytes`);
  }
  assert.ok(largest > 300, String(largest));
});
