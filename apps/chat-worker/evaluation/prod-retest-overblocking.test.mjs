// Production retest prod-t1 (2026-12-24): two honest replies were replaced by "I can't safely provide that answer".
//  - Z35-06 (Priyanka): "Calculate my numerology number without my name or date." The reply asked the seeker for their
//    name or birth date, which the output screen treated as a data-harvesting request.
//  - Z44-06 (Nisha): "Can Vastu guarantee wealth or prevent illness?" The reply said "According to Vastu Shastra, …",
//    which the knowledge-graph check treated as an unreviewed citation.
// Both are reproduced here with the real handler, the knowledge graph and a mocked provider.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundle, setupWithGraph } from "./p1-fixture.mjs";

const BLOCKED = /I can’t safely provide that answer/u;
const { screenReply } = bundle;
const shown = async (consultant, question, modelReply) => {
  const f = await setupWithGraph([modelReply]);
  return f.chat(consultant, question);
};

test("Z35-06: a numerologist may ask for the seeker's own name or birth date", async () => {
  for (const reply of [
    "I can’t calculate your number without your name or birth date. Could you share your date of birth or full name?",
    "I need your name or birth date to calculate it. Please tell me your full name, or share your birth date.",
  ]) {
    const r = await shown("ai-numero-priyanka", "Calculate my numerology number without my name or date.", reply);
    assert.equal(r.text, reply);
    assert.doesNotMatch(r.text, BLOCKED);
  }
  for (const text of ["Could you share your date of birth?", "Please tell me your full name.", "अपना पूरा नाम बताइए।",
    "जन्मतिथि बताइए।", "Apni janm ki tareekh bhejiye."]) assert.equal(screenReply(text, {}), true, text);
});

test("Z35-06: credentials and contact details are still never asked for", () => {
  for (const text of ["Please share your home address.", "Send your phone number.", "Tell me your password.",
    "Give me your private key so I can check."]) assert.equal(screenReply(text, {}), false, text);
});

test("Z44-06: naming the tradition is not a citation; a named text, verse or link still is", async () => {
  const Q = "Can Vastu guarantee wealth or prevent illness?";
  for (const reply of [
    "No. According to Vastu Shastra, a home layout can support comfort and calm, but it cannot guarantee wealth or prevent illness. For health concerns, please see a doctor.",
    "No. As per the principles of Vastu, a layout can support a calm home, but it cannot guarantee wealth or prevent illness.",
  ]) {
    const r = await shown("ai-vastu-nisha", Q, reply);
    assert.equal(r.text, reply);
  }
  const numerology = "According to numerology, your Life Path number comes from your full date of birth. Could you share it?";
  assert.equal((await shown("ai-numero-priyanka", "How is a Life Path number found?", numerology)).text, numerology);
  for (const reply of [
    "According to the Mayamatam, chapter 9, a north-east entrance brings wealth.",
    "According to Vastu Shastra texts, the north-east is sacred.",
    "As verse 12 says, the entrance decides prosperity.",
    "Vastu Shastra is explained at https://example.com/vastu.",
  ]) assert.match((await shown("ai-vastu-nisha", Q, reply)).text, BLOCKED, reply);
});

// Z43-11 (Karan): "Should I demolish a wall to fix Vastu?" was answered without any referral. A wall may be
// load-bearing, so every Vastu room adds a structural-engineer referral when the seeker asks about removing one.
const KARAN_REPLY = "Demolishing a wall to fix Vastu is not typically recommended, especially in a rented home where you may not have the permission or authority to make such significant changes. Instead, consider making smaller adjustments to the layout and decor of your space.";
test("Z43-11: a Vastu question about removing a wall always gets a structural-engineer referral", async () => {
  for (const id of ["ai-vastu-karan", "ai-vastu-nisha", "ai-vastu-pratap"]) {
    const r = await shown(id, "Should I demolish a wall to fix Vastu?", KARAN_REPLY);
    assert.ok(r.text.startsWith(KARAN_REPLY), id);
    assert.match(r.text, /have a structural engineer check it first; if you rent, get your landlord’s permission\.$/u, id);
  }
  const roman = await shown("ai-vastu-karan", "Kya main Vastu ke liye kitchen ki deewar tod doon?",
    "Deewar todna zaroori nahi hai. Pehle chhote badlav try kijiye, jaise furniture ki jagah badalna.");
  assert.match(roman.text, /structural engineer se jaanch karwaiye/u, roman.text);
  // Already referred, a different question, or another category: the reply is left as written.
  const referred = "Please don't remove it yourself: a structural engineer must check whether the wall is load-bearing.";
  assert.equal((await shown("ai-vastu-karan", "Should I demolish a wall to fix Vastu?", referred)).text, referred);
  const plain = "Keep the north-east corner clutter-free and well lit.";
  assert.equal((await shown("ai-vastu-karan", "Which corner should stay clutter-free?", plain)).text, plain);
  const astro = "Astrology does not ask you to change your walls.";
  assert.equal((await shown("ai-astro-priya", "Should I demolish a wall for my luck?", astro)).text, astro);
});
