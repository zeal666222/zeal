// Consultant response style across the catalogue. A career question to any of the 12 astrology consultants with a
// verified chart tool is answered as one consultation: a direct opening, plain-language sections, one practical step and
// one question back, never as separate placement lists (owner review 28 Dec 2026: the chart terms are for "chart details"). Each consultant keeps a voice of their own (a method note, the step and the question). Model-backed turns keep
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
// Owner review 28 Dec 2026: normal answers are plain; details on request.
const JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|ka malik|ruler of|rules your|ascendant|rising sign)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}/iu;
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
      // Owner review 28 Dec 2026: normal answers are plain; details on request. "Look at my career from my chart" is a
      // personal career question: plain paragraphs with no ruler, house, D10, period dates or chart-details block.
      assert.doesNotMatch(text, JARGON, `${id}: no chart terms in a normal answer\n${text}`);
      assert.deepEqual(text.match(/^\*\*[^*\n]+\*\*$/gmu), ["**Your chart**"], id);
      assert.doesNotMatch(text, /Chart basis|\*\*Chart details\*\*|^Method:/mu, id);
      assert.equal((text.match(/One small step for now:/gu) ?? []).length, 1, id);
      // One practical step, then one question, which ends the answer.
      assert.match(parts.at(-1), /^[^\n?]+\?$/u, `${id}: one question at the end`);
      assert.equal((text.match(/\?/gu) ?? []).length, 1, `${id}: one question\n${text}`);
      assert.match(parts.at(-2), /^One small step for now: \S[^\n]{20,}$/u, `${id}: a practical step\n${text}`);
      assert.doesNotMatch(text, /\b(?:will (?:get|become|succeed)|(?<!not a )guarantee|definitely)\b/iu, id);
      if (VEDIC.includes(id)) {
        // The coming time as a plain trend, with its caution.
        assert.match(text, /As for the coming time, work asks for steady effort and patience for roughly the next year/u, id);
        assert.match(text, /This is an indication, not a guarantee\./u, id);
      } else {
        // Western rooms read the natal chart only: no periods or coming-time trend.
        assert.doesNotMatch(text, /D10|Vimshottari|mahadasha|combust|Parashari|coming time|next year/u, id);
        assert.match(text, /Take this as a tendency, not a guarantee\./u, id);
      }
      voices.set(id, { step: parts.at(-2), question: parts.at(-1) });
    }
    // Twelve consultants, twelve questions; steps differ except where the shared default step fits two voices' methods.
    assert.equal(new Set([...voices.values()].map(({ question }) => question)).size, 12);
    assert.ok(new Set([...voices.values()].map(({ step }) => step)).size >= 11);
  });
});

test("a consultant's voice adds no chart claim: the same facts and dates in every Vedic room", async () => {
  await offline(async (advance) => {
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The chart content is now the reading and
    // the coming-time paragraphs (the voice is the step and the question), so those must match in every Vedic room.
    const facts = (text) => text.split("\n\n").slice(0, 2).join("\n\n");
    const details = new Set();
    for (const id of VEDIC) {
      const f = await setup(advance);
      const [, { text }] = await room(f, id, ["Confirm: you can use my saved birth details", "Can you look at my career from my chart?"]);
      details.add(facts(text));
    }
    assert.equal(details.size, 1, [...details].join("\n----\n"));
    assert.match([...details][0], /roughly the next year/u);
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
