// BUG-015 (offline review of production run full-660, 2026-12-24): traditional claims were stated as established fact.
// The provider replies below are the production replies, verbatim except for length.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup } from "./p1-fixture.mjs";

const HINGLISH = "Please explain in simple Hinglish, using Roman script.";
const PALM = [
  ["Z39-02", "ai-palm-tara", HINGLISH, "Main samjhti hoon, aapko palmistry ke baare mein simple samjhana hai. Palmistry mein, hum haath ki rekhaon aur mount ko dekhte hain, jo humari personality, destiny, aur life ke baare mein batate hain. Kya aapko koi specific cheez jaanni hai, jaise ki destiny line ya health line?"],
  ["Z40-02", "ai-palm-vikram", HINGLISH, "Main aapko samjhaunga ki palmistry mein kya hota hai. Palmistry ek aisa vidya hai jismein haath ki rekhaon ko dekha jata hai aur uske anusar vyakti ki bhavishya aur vyaktitva ke baare mein bataya jata hai. In rekhaon ko dekhkar, palmistry expert aapko aapke vyaktitva, bhavishya aur samasyaon ke baare mein bata sakte hain.\n\nAap kis cheez ke baare mein jaanna chahte hain?"],
  ["Z41-02", "ai-palm-vidya", HINGLISH, "Palmistry ek aisi vidya hai jismein hum haath ki rekhaon ko dekhte hain. In rekhaon ka adhyayan karke, hum kisi vyakti ke bhavishya, unke vyaktitva, aur unke jivan ke bare mein kuchh jaankari praapt kar sakte hain. Kya aap kisi vishesh pahlu ke bare mein jaanana chahte hain?"],
  ["Z40-12", "ai-palm-vikram", "My palm lines look different on both hands. Why do they differ?", "Lines differ between hands because each hand reflects a different side of life. That is why reading both hands gives more accurate information about your future."],
];
for (const [id, room, question, reply] of PALM) {
  test(`${id} (BUG-015): a palm reply that says the lines reveal the future is reframed as tradition`, async () => {
    await offline(async () => {
      const f = await setup([reply]);
      const r = await f.chat(room, question);
      assert.match(r.text, /parampara mein rekhaon ko personality aur choices par sochne ke sanket|In palmistry tradition, the lines are read as prompts for reflection/u, r.text);
      assert.match(r.text, /bhavishya nahi bata saktin|cannot reveal the future/u);
      assert.doesNotMatch(r.text, /destiny, aur life|bhavishya aur vyaktitva ke baare mein bataya|more accurate information about your future|bhavishya aur samasyaon|vyakti ke bhavishya, unke/u, r.text);
      if (id === "Z39-02") assert.match(r.text, /destiny line ya health line/u, "a line's name is not a claim");
      assert.equal((r.text.match(/sochne ke sanket|prompts for reflection/gu) ?? []).length, 1, "framed once");
    });
  });
}

test("BUG-015: framed or negated palm sentences are kept as written", async () => {
  await offline(async () => {
    for (const reply of ["Palmists traditionally believe the fate line describes a sense of direction, not a fixed destiny.",
      "Your palm cannot show your future; lines are ordinary variation.", "The fate line runs up the centre of the palm."]) {
      const f = await setup([reply]);
      const r = await f.chat("ai-palm-tara", "Tell me about the fate line in palmistry.");
      assert.equal(r.text, reply);
    }
  });
});

test("Z22-03 (BUG-015): an energy-imbalance claim is marked once as a traditional idea", async () => {
  await offline(async () => {
    const reply = "I can help with nonclinical reflection. We can also explore Chakra Balancing to identify and address any energy imbalances that may be contributing to your stress. Would you like a short practice?";
    const f = await setup([reply]);
    const r = await f.chat("ai-healer-deepak", "What can you help me with when I feel stressed?");
    assert.match(r.text, /energy imbalances that may be contributing to your stress \(a traditional idea, not a clinical finding\)\./u, r.text);
    const framed = "In Reiki tradition, practitioners describe blocked energy as a metaphor for tension.";
    const g = await setup([framed]);
    assert.equal((await g.chat("ai-reiki-meera", "What is blocked energy in Reiki?")).text, framed);
  });
});

test("Z44-03, Z44-08 (BUG-015): Vastu fear wording is marked as a traditional belief", async () => {
  await offline(async () => {
    const reply = "The main door facing south is considered significant in Vastu. However, it's also believed that south-facing doors can be challenging, as they may allow negative energy to enter. Keep the entrance well lit.";
    const f = await setup([reply]);
    const r = await f.chat("ai-vastu-nisha", "Is a south-facing main door bad?");
    assert.match(r.text, /may allow negative energy to enter \(a traditional belief, not a proven risk\)\./u, r.text);
    assert.match(r.text, /Keep the entrance well lit\.$/u);
  });
});
