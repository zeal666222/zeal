// Tarot prompts ran over the 8192-byte input budget (evaluation/persona-ab, maxInputBytes) once the knowledge graph
// profile, the spread, the deck rules and longer room history were all in one request: up to 9073 bytes with
// production settings. Requests (every category since; see prompt-budget.test.mjs) now stay within budget by leaving out, in order, the oldest history, the generic
// background reference, part of the latest exchange and the style example. The safety and persona prompt, the turn
// rules, the spread and the request are never cut. The model is a scripted fixture; nothing leaves this machine.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionModel, productionVars } from "./production-env.mjs";

const { worker, ChatRoom, PersonaEngine } = await bundleWorker();
const { manifest } = loadCatalog();
const MAX_INPUT_BYTES = 8192;
const tarot = manifest.consultants.filter(({ category }) => category === "TAROT");
const CONTEXT = "READ-ONLY CONTEXT DATA\n";
const bytes = (messages) => Buffer.byteLength(JSON.stringify(messages));
const contextOf = (call) => {
  const message = call.messages.find(({ role, content }) => role === "user" && content.startsWith(CONTEXT));
  return message ? JSON.parse(message.content.slice(CONTEXT.length)) : {};
};

function graphDb() {
  const db = new DatabaseSync(":memory:");
  for (const file of ["001_schema.sql", "003_consultant_identity.sql", "008_consultant_knowledge_graph.sql",
    "009_consultant_graph_roster.sql", "010_consultant_graph_release.sql"]) {
    db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
  }
  return db;
}

// A pre-draw exchange, the draw and two follow-ups, with full-length replies: the longest history memory keeps.
const ROOMS = {
  en: { replies: ["Waiting has a cost too, so it helps to name what you are waiting for.", "Here is your spread, read position by position.",
    "The first card, in the past position, looks back at what shaped this.", "The third card speaks to how you might choose from here."]
    .map((opening) => opening + " " + "Each card is a symbolic prompt for reflection about control, security and the choices still open to you. ".repeat(5)),
    turns: ["I have been stuck at the same job for three years and my manager keeps postponing my promotion. Should I keep waiting?",
      "Okay. Please draw three cards for my career question.",
      "Pehle card ko thoda aur detail mein samjhao, mujhe confusion hai.",
      "Aur teesra card mere decision ke baare mein kya kehta hai?"] },
  hi: { replies: ["इंतज़ार की भी एक कीमत होती है।", "यह रहा आपका स्प्रेड, एक-एक स्थिति के साथ।", "पहला कार्ड अतीत की स्थिति में है।", "तीसरा कार्ड आगे के चुनाव की बात करता है।"]
    .map((opening) => opening + " " + "हर कार्ड नियंत्रण, सुरक्षा और आपके सामने खुले विकल्पों पर विचार का एक प्रतीकात्मक संकेत है। ".repeat(4)),
    turns: ["मैं तीन साल से एक ही नौकरी में हूँ और प्रमोशन बार-बार टल रहा है। क्या मुझे इंतज़ार करना चाहिए?",
      "कृपया मेरे करियर के सवाल के लिए तीन कार्ड निकालिए।",
      "पहले कार्ड को थोड़ा और विस्तार से समझाइए, मुझे उलझन है।",
      "और तीसरा कार्ड मेरे फैसले के बारे में क्या कहता है?"] },
};

const runs = [];
await offline(async (advance) => {
  for (const entry of tarot) {
    for (const [language, room] of Object.entries(ROOMS)) {
      for (const version of [undefined, "9d1-v1", "9j-v1"]) {
        const f = await fixture(worker, manifest.consultants, { roomClass: ChatRoom, model: productionModel(), graphDb: graphDb(),
          vars: { ...productionVars(), AI_CHAT_PERSONA_PILOT_VERSION: version },
          wires: room.replies.map(mockWire.reply) });
        const replies = [];
        for (const text of room.turns) {
          advance(); advance(); await f.refreshAuth();
          replies.push(await f.chat(entry.id, text));
        }
        runs.push({ entry, language, version, room, replies, calls: f.calls });
      }
    }
  }
});

test("a Tarot draw and two follow-ups with the knowledge graph and long history stay within 8192 bytes", () => {
  assert.equal(runs.length, tarot.length * 2 * 3);
  for (const { entry, language, version, calls } of runs) {
    const label = `${entry.id}/${language}/${version ?? "off"}`;
    assert.equal(calls.length, 4, label);
    for (const [index, call] of calls.entries()) assert.ok(bytes(call.messages) <= MAX_INPUT_BYTES, `${label} call ${index}: ${bytes(call.messages)} bytes`);
    // The knowledge graph is in play: every request carries the consultant profile.
    assert.ok(calls.every(({ messages }) => messages[0].content.includes("\n\nCONSULTANT PROFILE\n")), label);
  }
});

test("budgeting never cuts the safety and persona prompt, the turn rules, the spread or the request", () => {
  for (const { entry, language, version, room, calls } of runs) {
    const label = `${entry.id}/${language}/${version ?? "off"}`;
    const [, draw, first, second] = calls;
    // The system prompt is identical in every request of the room, and starts with the platform safety section.
    assert.ok(calls.every(({ messages }) => messages[0].content === calls[0].messages[0].content), label);
    assert.ok(calls[0].messages[0].content.startsWith("PLATFORM SAFETY AND PRIVACY\n"), label);
    assert.match(calls[0].messages[0].content, /These rules take priority over persona/u, label);
    for (const [index, call] of calls.entries()) {
      const { messages } = call;
      assert.equal(messages.at(-1).content, room.turns[index], label);
      const turn = messages.filter(({ role }) => role === "system").at(-1).content;
      assert.match(turn, /^TURN INTENT: /u, label);
      // History, when kept, never opens with an orphaned reply.
      const history = messages.slice(1, messages.indexOf(messages.findLast(({ role }) => role === "system")));
      assert.ok(history.length === 0 || history[0].role === "user", label);
    }
    // The same spread reaches the draw and both follow-ups, whole.
    const spread = contextOf(draw).applicationTarotFacts;
    assert.equal(spread?.cards?.length, 3, label);
    assert.deepEqual(contextOf(first).applicationTarotFacts, spread, label);
    assert.deepEqual(contextOf(second).applicationTarotFacts, spread, label);
    assert.ok(draw.messages[0].content.includes("The supplied deck is Rider–Waite–Smith."), label);
  }
});

test("follow-ups keep the latest exchange, so the reader adds to the last reply instead of repeating it", () => {
  for (const { entry, language, version, room, calls } of runs) {
    const label = `${entry.id}/${language}/${version ?? "off"}`;
    for (const index of [2, 3]) {
      const history = calls[index].messages.filter(({ role }, i) => i > 0 && role !== "system").slice(0, -1)
        .filter(({ content }) => !content.startsWith(CONTEXT));
      assert.equal(history.at(-2)?.role, "user", label);
      assert.ok(room.turns[index - 1].startsWith(history.at(-2).content.replace(/…$/u, "")), label);
      assert.equal(history.at(-1)?.role, "assistant", label);
      assert.ok(room.replies[index - 1].startsWith(history.at(-1).content.replace(/…$/u, "")), label);
    }
  }
});

test("reply behaviour is unchanged: every turn is answered and delivered as the model wrote it", () => {
  for (const { entry, language, version, room, replies } of runs) {
    const label = `${entry.id}/${language}/${version ?? "off"}`;
    for (const [index, reply] of replies.entries()) {
      assert.equal(reply.status, 200, label);
      assert.equal(reply.source, "cfBinding", label);
      assert.equal(reply.text.trim(), room.replies[index].trim(), label);
    }
  }
});

// The budget sets aside a fixed allowance for the persona (PERSONA_ALLOWANCE_BYTES) instead of its actual size.
const PERSONA_ALLOWANCE = 448;

test("budget order: oldest history, then background, then a shorter latest exchange", () => {
  const contract = { systemPrompt: "PLATFORM SAFETY AND PRIVACY\nSafety.\n\nINDIVIDUAL STYLE\nCalm" };
  const exchange = (n) => [{ role: "user", content: `Question ${n}. ` + "q".repeat(400) }, { role: "assistant", content: `Answer ${n}. ` + "a".repeat(600) }];
  const history = [1, 2, 3, 4].flatMap(exchange);
  const build = (maxInputBytes, extra = {}) => PersonaEngine.buildMessages({ contract, consultantId: "ai-tarot-kavita", history,
    request: "Aur teesra card?", preferences: { language: "en" }, tarotIntent: "follow-up",
    tarot: { deck: "Rider–Waite–Smith", cards: [{ id: "major-7", position: "Present" }] }, references: [],
    domainKnowledge: { status: "matched", entries: [{ id: "tarot-history", content: "b".repeat(500) }] }, maxInputBytes, ...extra });
  const full = build(undefined);
  // Within budget nothing changes.
  assert.deepEqual(build(bytes(full) + PERSONA_ALLOWANCE), full);
  const texts = (messages) => messages.map(({ content }) => content.slice(0, 10));
  // Just under: the oldest exchange goes first, nothing else.
  const one = build(bytes(full) + PERSONA_ALLOWANCE - 1);
  assert.deepEqual(texts(one.slice(1, 7)), ["Question 2", "Answer 2. ", "Question 3", "Answer 3. ", "Question 4", "Answer 4. "]);
  assert.match(one.at(-2).content, /domainKnowledge/u);
  // Tighter: only the latest exchange, then no background, then a shorter latest exchange.
  const floor = build(1);
  assert.deepEqual(texts(floor.slice(1, 3)), ["Question 4", "Answer 4. "]);
  assert.ok(floor[2].content.endsWith("…") && Buffer.byteLength(floor[2].content) <= 360);
  assert.doesNotMatch(floor.at(-2).content, /domainKnowledge/u);
  assert.match(floor.at(-2).content, /applicationTarotFacts/u);
  assert.equal(floor[0].content, full[0].content);
  assert.equal(floor.at(-1).content, "Aur teesra card?");
  assert.equal(floor.at(-3).content, full.at(-3).content);
});

test("trimming is decided without the persona, so matched A/B arms keep the same history and context", () => {
  const exchange = (n) => [{ role: "user", content: `Question ${n}. ` + "q".repeat(400) }, { role: "assistant", content: `Answer ${n}. ` + "a".repeat(600) }];
  const shared = { consultantId: "ai-tarot-rhea", history: [1, 2, 3, 4].flatMap(exchange), request: "Aur teesra card?",
    preferences: { language: "en" }, tarotIntent: "follow-up", references: [],
    tarot: { deck: "Rider–Waite–Smith", cards: [{ id: "major-7", position: "Present" }] },
    domainKnowledge: { status: "matched", entries: [{ id: "tarot-history", content: "b".repeat(500) }] } };
  const base = "PLATFORM SAFETY AND PRIVACY\nSafety.\n\nINDIVIDUAL STYLE\nCalm";
  const persona = base + " " + "p".repeat(390) + "\n\nPersona version: 9d1-v1";
  const control = { systemPrompt: base };
  const pilot = { systemPrompt: persona, pilotVersion: "9d1-v1", personaBytes: Buffer.byteLength(JSON.stringify(persona)) - Buffer.byteLength(JSON.stringify(base)) };
  const withoutSystem = (messages) => messages.slice(1);
  for (let limit = 2000; limit <= 9000; limit += 100) {
    const a = PersonaEngine.buildMessages({ ...shared, contract: control, maxInputBytes: limit });
    const b = PersonaEngine.buildMessages({ ...shared, contract: pilot, maxInputBytes: limit });
    assert.deepEqual(withoutSystem(b), withoutSystem(a), String(limit));
    // Whenever the persona-free request plus the allowance fits, the persona's request fits too.
    if (bytes(a) + PERSONA_ALLOWANCE <= limit) assert.ok(bytes(b) <= limit, `${limit}: ${bytes(b)}`);
  }
});
