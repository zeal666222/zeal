// Consultant response style across the catalogue. A career question to any of the 12 astrology consultants with a
// verified chart tool is answered as one consultation: a direct opening, plain-language sections each followed by the
// facts they rest on, one practical step, one question back and a compact chart detail, never as separate placement
// lists. Each consultant keeps a voice of their own (a method note, the step and the question). Model-backed turns keep
// each consultant's own persona prompt and the shared answer-first rules. The model is a scripted fixture (no
// inference): these tests pin the local replies and the request the model would receive, not model prose.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const VEDIC = ["ai-astro-arjun", "ai-astro-priya", "ai-astro-devika", "ai-astro-rohan", "ai-astro-swati"];
const WESTERN = ["ai-astro-emma", "ai-astro-ananya", "ai-astro-isabel", "ai-astro-kenji", "ai-astro-carlos", "ai-astro-hans", "ai-astro-fatima"];
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const PRIVATE = ["2000-08-15", "15 August 2000", "10:30", "Delhi", "Rahul Fictional", "28.61", "77.20"];
const NO_DUMP = /Your placements|Traditional (?:Jyotish|Western) interpretation|invites reflection|\*\*(?:D10 · Dashamsha|D1 · Rashi|Western natal)[^*]*\*\*|\*\*For your question\*\*/u;

async function room(f, consultantId, messages) {
  const out = [];
  for (const message of messages) {
    f.tick(); await f.refreshAuth();
    const before = f.calls.length;
    const reply = await f.chat(consultantId, message);
    assert.equal(reply.status, 200, `${consultantId}: ${message}`);
    out.push({ text: reply.text, calls: f.calls.slice(before) });
  }
  return out;
}
async function setup(tick) {
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile },
    binding: async () => new Response(mockWire.reply("A scripted reply for the style test.")).body });
  return Object.assign(f, { tick });
}

test("all 12 chart-tool astrologers answer a career question as one consultation, each in their own voice", async () => {
  await offline(async (advance) => {
    const voices = new Map();
    for (const id of [...VEDIC, ...WESTERN]) {
      const f = await setup(advance);
      const [, { text, calls }] = await room(f, id, ["Confirm: you can use my saved birth details", "Can you look at my career from my chart?"]);
      assert.equal(calls.length, 0, id);
      for (const value of PRIVATE) assert.equal(text.includes(value), false, `${id}: ${value}`);
      assert.doesNotMatch(text, NO_DUMP, id);
      const parts = text.split("\n\n");
      // A direct opening line, not a heading or a list.
      assert.match(parts[0], /^\*\*Your chart\*\*\nReading your chart, your career grows best through /u, id);
      // Plain paragraphs: no section headings and no "Chart basis" lines between them.
      assert.match(text, / rules your 10th house, the house of career/u, id);
      assert.deepEqual(text.match(/^\*\*[^*\n]+\*\*$/gmu), ["**Your chart**", "**Chart details**"], id);
      assert.doesNotMatch(text, /Chart basis/u, id);
      assert.equal((text.match(/One small step for now:/gu) ?? []).length, 1, id);
      const detail = parts.findIndex((part) => part.startsWith("**Chart details**"));
      assert.ok(detail > 2, id);
      assert.match(parts[detail - 1], /^[^\n]+\?$/u, `${id}: one question just before the chart detail`);
      assert.match(parts[detail - 2], /^One small step for now: /u, id);
      assert.doesNotMatch(text, /\b(?:will (?:get|become|succeed)|guarantee|definitely)\b/iu, id);
      if (VEDIC.includes(id)) {
        assert.match(text, /- D10 · Dashamsha · Sidereal \(Lahiri\) · Whole-sign houses: /u, id);
        assert.match(text, /Jupiter's main period, with Saturn's sub-period until 20 Jun 2027/u, id);
      } else {
        // Western rooms read the natal chart only: no varga, no Vimshottari, no Vedic combustion.
        assert.match(text, /- Western natal · Tropical · (?:Placidus|Whole-sign) houses: /u, id);
        assert.doesNotMatch(text, /D10|Vimshottari|mahadasha|combust|Parashari/u, id);
      }
      voices.set(id, { step: parts[detail - 2], question: parts[detail - 1] });
    }
    // Twelve consultants, twelve questions; steps differ except where the shared default step fits two voices' methods.
    assert.equal(new Set([...voices.values()].map(({ question }) => question)).size, 12);
    assert.ok(new Set([...voices.values()].map(({ step }) => step)).size >= 11);
  });
});

test("a consultant's voice adds no chart claim: the same facts and dates in every Vedic room", async () => {
  await offline(async (advance) => {
    const facts = (text) => text.slice(text.indexOf("**Chart detail**"), text.indexOf("\n\n", text.indexOf("**Chart detail**")));
    const details = new Set();
    for (const id of VEDIC) {
      const f = await setup(advance);
      const [, { text }] = await room(f, id, ["Confirm: you can use my saved birth details", "Can you look at my career from my chart?"]);
      details.add(facts(text));
    }
    assert.equal(details.size, 1);
  });
});

test("every consultant's model request keeps its own persona and the answer-first, one-step, one-question rules", async () => {
  // The shared turn rules are not changed here: the pinned 9j-v1 A/B plan fingerprints the full prompts.
  await offline(async (advance) => {
    const personas = new Set();
    for (const consultant of consultants) {
      const f = await setup(advance);
      const [{ calls }] = await room(f, consultant.id, ["I feel stuck in my work lately. What could help me move forward?"]);
      assert.ok(calls.length >= 1, consultant.id);
      const messages = calls.at(-1).messages;
      const system = messages.filter(({ role }) => role === "system").map(({ content }) => content).join("\n");
      personas.add(messages[0].content);
      assert.ok(system.includes(consultant.displayName.split(" ")[0]), `${consultant.id}: own name`);
      assert.match(system, /at most one (?:short|genuinely necessary) follow-up/u, consultant.id);
      assert.match(system, /(?:offer a request-specific|offer one concrete) next step when useful/u, consultant.id);
      for (const value of PRIVATE) assert.equal(JSON.stringify(messages).includes(value), false, `${consultant.id}: ${value}`);
    }
    assert.equal(personas.size, consultants.length);
  });
});
