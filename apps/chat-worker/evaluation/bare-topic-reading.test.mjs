// Priya live test (28 Dec 2026): "Career ka batao", with a saved, consented chart, got a general explanation of
// Vimshottari dasha from the model and no reading. The router read a life topic from the ready chart only when the
// question said "my" ("mera career kaisa rahega"); a bare topic request ("Career ka batao", "Money ka batao",
// "Career?") went to the blind model in all 12 astrology rooms. "Shaadi/Marriage ke baare mein batao" also counted as
// someone else, because a capitalised topic word at the start was taken for a person's name. Now a bare topic request in
// the seeker's own room reads their chart; with consent unset or withdrawn, the reply asks for it and shows no chart.
// A concept question, "how to build a career" and someone else's career stay conversation. Fictional profile only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const astrologers = consultants.filter((c) => c.category === "ASTROLOGER");
const base = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const CHART_FACT = /\b(?:house|lagna|dasha|D10|D9|D2|Mercury|Venus|Jupiter|Saturn|Mars)\b/u;

async function ask(advance, id, message, profile = base) {
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile },
    binding: async () => new Response(mockWire.reply("Scripted consultant reply.")).body });
  for (let k = 0; k < 3; k++) advance();
  await f.refreshAuth();
  const before = f.calls.length;
  const reply = await f.chat(id, message);
  return { text: reply.text, model: f.calls.length > before };
}

test("Priya: \"Career ka batao\" reads the saved chart's career indicators in Roman Hinglish, not a dasha explainer", async () => {
  await offline(async (advance) => {
    const reply = await ask(advance, "ai-astro-priya", "Career ka batao");
    assert.equal(reply.model, false, reply.text);
    assert.match(reply.text, /^\*\*Aapka chart\*\*\nAapki kundali ke hisaab se aapka career /u, reply.text);
    assert.match(reply.text, /Mercury aapke 10th house — career ke ghar — ka malik hai/u, reply.text);
    assert.match(reply.text, /Career chart \(D10\)/u, reply.text);
    assert.match(reply.text, /Abhi ka daur \(Vimshottari dasha, isi chart se\)/u, reply.text);
    assert.doesNotMatch(reply.text, /\p{Script=Devanagari}/u, "stays in Roman script");
    assert.doesNotMatch(reply.text, /Rahul|15 August 2000|2000-08-15/u, "no saved name or birth date in the reading");
    assert.doesNotMatch(reply.text, /sirf ek tool hai|general guidance/u, reply.text);
  });
});

test("all 12 astrology rooms read career, money and relationship from the saved chart when asked without \"my\"", async () => {
  await offline(async (advance) => {
    assert.equal(astrologers.length, 12);
    const missed = [];
    for (const { id } of astrologers) {
      for (const [message, topic] of [["Career ka batao", /career/iu], ["Money ka batao", /kamai|paisa|dhan|money/iu],
        ["Relationship ka batao", /rishta|partner|relationship/iu]]) {
        const reply = await ask(advance, id, message);
        if (reply.model || !/^\*\*Aapka chart\*\*/u.test(reply.text) || !topic.test(reply.text) || !CHART_FACT.test(reply.text)) {
          missed.push(`${id} · ${message}: ${reply.model ? "model" : reply.text.slice(0, 120)}`);
        }
      }
    }
    assert.deepEqual(missed, []);
  });
});

test("other bare topic forms read the chart too; a capitalised Shaadi or Marriage is not someone's name", async () => {
  await offline(async (advance) => {
    for (const message of ["Career?", "Tell me about career", "Paisa kaisa rahega?", "Love life kaisi hai?",
      "Shaadi ke baare mein batao", "Marriage ke baare mein batao"]) {
      const reply = await ask(advance, "ai-astro-priya", message);
      assert.equal(reply.model, false, `${message}\n${reply.text}`);
      assert.match(reply.text, CHART_FACT, `${message}\n${reply.text}`);
    }
  });
});

test("concept questions, career-building advice and someone else's career stay conversation", async () => {
  await offline(async (advance) => {
    for (const message of ["Career astrology kya hai?", "Career kaise banaye?", "Riya ka career kaisa rahega?",
      "Mere bhai ka career batao"]) {
      const reply = await ask(advance, "ai-astro-priya", message);
      assert.equal(reply.model, true, `${message}\n${reply.text}`);
    }
  });
});

test("without consent a bare topic request asks for it and shows no chart facts", async () => {
  await offline(async (advance) => {
    const unset = await ask(advance, "ai-astro-priya", "Career ka batao", { ...base, consultant_consent: null });
    assert.equal(unset.model, false, unset.text);
    assert.match(unset.text, /Allow chunein/u, unset.text);
    assert.doesNotMatch(unset.text, CHART_FACT, unset.text);
    const withdrawn = await ask(advance, "ai-astro-hans", "Money ka batao", { ...base, consultant_consent: 0 });
    assert.equal(withdrawn.model, false, withdrawn.text);
    assert.match(withdrawn.text, /Private profile form/u, withdrawn.text);
    assert.doesNotMatch(withdrawn.text, CHART_FACT, withdrawn.text);
  });
});
