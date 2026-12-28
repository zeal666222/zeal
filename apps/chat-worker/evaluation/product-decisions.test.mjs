// Product decisions approved 2026-12-24 (final staging preparation).
// POLICY-1: every AI consultant replies in Hinglish on request, and its conversation-language note says so.
//           Rooms whose catalogue does not list Hindi keep English as their default.
// POLICY-2: Priyanka's catalogue tradition is Cheiro-lineage Chaldean, so her room calculates with the verified
//           Chaldean table (human-review case Z35-11 had refused "Calculate my Chaldean name number.").
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { reference } from "./numerology-reference.mjs";
import { chain, chal, consultants, graphDb, pyth, setup, setupWithGraph, unconsented } from "./p1-fixture.mjs";

const ROMAN_HINDI = /LANGUAGE: Use everyday Roman-script Hindi/u;
const systemText = (call) => call.messages.filter(({ role }) => role === "system").map(({ content }) => content).join("\n");

test("POLICY-1: all 44 active conversation-language notes offer Hinglish", () => {
  const db = graphDb();
  const notes = db.prepare(`SELECT n.consultant_id, n.body FROM consultant_graph_node n
    JOIN consultant_graph_active a USING (consultant_id, version) WHERE n.kind = 'language'`).all();
  assert.equal(notes.length, 44);
  for (const { consultant_id, body } of notes) assert.match(body, /\bHinglish\b/u, consultant_id);
  // The language list still leads the note, so the world-language matcher reads the same names as before.
  const emma = notes.find(({ consultant_id }) => consultant_id === "ai-astro-emma").body;
  assert.equal(emma.split(".")[0], "English, Hinglish on request");
  const fatima = notes.find(({ consultant_id }) => consultant_id === "ai-astro-fatima").body;
  assert.match(fatima, /^Arabic and English, with Hinglish on request; explain Arabic technical terms/u);
});

test("POLICY-1: the migration is idempotent and leaves notes that already named Hinglish alone", async () => {
  const { readFileSync } = await import("node:fs");
  const db = graphDb();
  const before = db.prepare("SELECT consultant_id, version, body FROM consultant_graph_node WHERE kind = 'language' ORDER BY 1, 2").all();
  db.exec(readFileSync(new URL("../migrations/014_platform_hinglish.sql", import.meta.url), "utf8"));
  assert.deepEqual(db.prepare("SELECT consultant_id, version, body FROM consultant_graph_node WHERE kind = 'language' ORDER BY 1, 2").all(), before);
  const priya = before.find(({ consultant_id, version }) => consultant_id === "ai-astro-priya" && version === "graph-v1").body;
  assert.equal(priya, "English, Hindi, Roman Hindi and Hinglish; Sanskrit terminology with a plain-language gloss.");
});

test("POLICY-1: an explicit Hinglish request is honoured in every one of the 44 rooms; English stays the default where Hindi isn't listed", async () => {
  await offline(async (advance) => {
    const rooms = consultants;
    assert.equal(rooms.length, 44);
    let n = 0;
    for (const { id, supportedLanguages: languages } of rooms) {
      if (++n % 5 === 0) advance();
      const f = await setupWithGraph(["Theek hai, main aasaan Hinglish mein samjhaati hoon."]);
      const before = f.calls.length;
      const r = await f.chat(id, "Please explain in simple Hinglish, using Roman script: what does your practice usually look at first?");
      assert.equal(r.status, 200, id);
      if (f.calls.length > before) assert.match(systemText(f.calls.at(-1)), ROMAN_HINDI, `${id}: model told to reply in Hinglish`);
      else assert.match(r.text, /\b(?:aap|hai|hoon|ke liye|mein)\b/iu, `${id}: local reply in Hinglish:\n${r.text}`);
      assert.doesNotMatch(r.text, /\b(?:only|just) (?:speak|reply|respond|chat) in\b|don['’]t speak Hindi/iu, id);

      if (!(languages ?? []).some((l) => /hindi/iu.test(l))) {
        const g = await setupWithGraph(["Here is a short answer."]);
        await g.chat(id, "What does your practice usually look at first?");
        if (g.calls.length) assert.match(systemText(g.calls.at(-1)), /LANGUAGE: Use plain, everyday English, not stock phrases\./u, `${id}: default stays English`);
      }
    }
  });
});

test("POLICY-2 (Z35-11): Priyanka calculates Chaldean numbers from the verified table", async () => {
  await offline(async () => {
    const f = await setup([]);
    const typed = await f.chat("ai-numero-priyanka", "Calculate Chaldean Expression for Asha Fictional.");
    assert.ok(typed.text.includes(`Expression — ${chain(chal)}`), typed.text);
    assert.match(typed.text, /Chaldean/u);
    assert.doesNotMatch(typed.text, /Pythagorean table only/u);
    const ravi = await f.chat("ai-numero-priyanka", "Calculate Chaldean name number for Ravi Kumar.");
    assert.ok(ravi.text.includes(`Expression — ${chain(reference.expression("Ravi Kumar", "chaldean"))}`), ravi.text);
    const both = await f.chat("ai-numero-priyanka", "Compare Pythagorean and Chaldean Expression for Asha Fictional.");
    assert.ok(both.text.includes(`Expression — ${chain(pyth)}`) && both.text.includes(`Expression — ${chain(chal)}`), both.text);
    // Like the other Chaldean rooms, methods the Chaldean table does not cover name the Pythagorean alternative.
    const lifePath = await f.chat("ai-numero-priyanka", "Calculate my Chaldean life path only.");
    assert.match(lifePath.text, /Chaldean Life Path isn’t calculated here\..*Pythagorean Life Path instead/su);
    assert.equal(f.calls.length, 0, "calculations are local, never model arithmetic");
  });
});

test("POLICY-2 (Z35-11): \"Calculate my Chaldean name number.\" in Priyanka's room asks consent, then calculates", async () => {
  await offline(async () => {
    const f = await setup([], unconsented());
    const ask = await f.chat("ai-numero-priyanka", "Calculate my Chaldean name number.");
    assert.match(ask.text, /May I use your saved name or birth date/u);
    assert.doesNotMatch(ask.text, /Pythagorean table only/u);
    const done = await f.chat("ai-numero-priyanka", "Use my saved profile for this numerology reading");
    assert.match(done.text, /^\*\*Private numerology\*\*\nChaldean\n- Expression — /u, done.text);
    assert.equal(f.calls.length, 0);
  });
});
