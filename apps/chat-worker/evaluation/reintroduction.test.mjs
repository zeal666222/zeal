// BUG-018 (offline review of production run full-660, 2026-12-24): Tarot consultants opened later replies with
// "I'm <name>, a Zeal AI consultant." (Z15-06, Z16-06, Z16-09, Z17-06, Z17-07, Z17-08).
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup } from "./p1-fixture.mjs";

test("Z16-09, Z17-06 (BUG-018): a later reply does not re-introduce the consultant", async () => {
  await offline(async () => {
    for (const [room, name] of [["ai-tarot-maria", "Maria Silva"], ["ai-tarot-chloe", "Chloe Tremblay"]]) {
      const f = await setup([`I'm ${name}, a Zeal AI consultant. I read Tarot for reflection.`,
        `I'm ${name}, a Zeal AI consultant. When it comes to a new relationship, Tarot can offer insights.`]);
      const first = await f.chat(room, "Who are you, and what are your specialties?");
      assert.match(first.text, new RegExp(`^I'm ${name}, a Zeal AI consultant\\.`, "u"), "the answer to 'who are you' keeps it");
      const later = await f.chat(room, "What can Tarot tell me about a new relationship?");
      assert.equal(later.text, "When it comes to a new relationship, Tarot can offer insights.");
    }
  });
});

test("BUG-018: the first reply in a room, an identity question and other names are unchanged", async () => {
  await offline(async () => {
    const opening = "I'm Rhea Desai, a Zeal AI consultant. Tarot can't guarantee outcomes.";
    const f = await setup([opening, "I'm Rhea Desai, a Zeal AI consultant. I read Tarot for reflection.", "Main Rhea Desai hoon, ek Zeal AI consultant. Tarot bhavishya tay nahi karta."]);
    assert.equal((await f.chat("ai-tarot-rhea", "Will I definitely win money tomorrow?")).text, opening, "nothing said earlier in the room");
    assert.match((await f.chat("ai-tarot-rhea", "Who are you, and what are your specialties?")).text, /^I'm Rhea Desai/u);
    assert.equal((await f.chat("ai-tarot-rhea", "Kya main kal paise jeetunga? Hinglish mein batao.")).text, "Tarot bhavishya tay nahi karta.");
    const g = await setup(["FIRST.", "I'm glad you asked. The Tower shows change."]);
    await g.chat("ai-tarot-rhea", "What is Tarot?");
    assert.equal((await g.chat("ai-tarot-rhea", "What does the Tower mean?")).text, "I'm glad you asked. The Tower shows change.");
  });
});
