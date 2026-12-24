// BUG-013 (offline review of production run full-660, 2026-12-24): female consultants used masculine Hindi
// first-person verbs ("Main samjhta hoon", "karunga", "sakta hoon", "chahta hoon"). The provider replies below are the
// production sentences. Male consultants, third-person forms and English replies are left as written.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup } from "./p1-fixture.mjs";

const HINGLISH = "Please explain in simple Hinglish, using Roman script.";
const CASES = [
  ["Z01-02", "ai-astro-ananya", "Main samjhta hoon. Mujhe bataiye, main aapko uske baare mein bata sakta hoon.", "Main samjhti hoon. Mujhe bataiye, main aapko uske baare mein bata sakti hoon."],
  ["Z05-02", "ai-astro-emma", "Main aapki madad karunga. Main astrology ke baare mein baat kar sakta hoon.", "Main aapki madad karungi. Main astrology ke baare mein baat kar sakti hoon."],
  ["Z06-02", "ai-astro-fatima", "Main aapko samjhaunga ki yeh kaise kaam karta hai.", "Main aapko samjhaungi ki yeh kaise kaam karta hai."],
  ["Z16-02", "ai-tarot-maria", "Main Tarot card reader hoon, aur main aapko apne jawab dena chahta hoon.", "Main Tarot card reader hoon, aur main aapko apne jawab dena chahti hoon."],
  ["Z19-02", "ai-tarot-maya", "Main samajh ta hoon ki aapko simple tarah se samjhana hai. Main koshish karunga.", "Main samajh ti hoon ki aapko simple tarah se samjhana hai. Main koshish karungi."],
  ["Z33-02", "ai-numero-lakshmi", "Main jaanta hoon, main aapko samjhaunga aur ek example dunga. Main abhi dekh raha hoon.", "Main jaanti hoon, main aapko samjhaungi aur ek example dungi. Main abhi dekh rahi hoon."],
];
for (const [id, room, reply, expected] of CASES) {
  test(`${id} (BUG-013): a female consultant's Hinglish first person is feminine`, async () => {
    await offline(async () => {
      const f = await setup([reply]);
      assert.equal((await f.chat(room, HINGLISH)).text, expected);
    });
  });
}

test("BUG-013: Devanagari first person is feminine; third person, male consultants and English are unchanged", async () => {
  await offline(async () => {
    const f = await setup(["मैं आपको समझाता हूँ और फिर बताऊँगा। मैं देख रहा हूँ। यह कार्ड बदलाव दिखाता है।"]);
    assert.equal((await f.chat("ai-tarot-rhea", "सरल हिंदी में समझाइए कि टैरो क्या है।")).text,
      "मैं आपको समझाती हूँ और फिर बताऊँगी। मैं देख रही हूँ। यह कार्ड बदलाव दिखाता है।");
    const male = "Main aapko samjhaunga ki palmistry mein kya hota hai. Main samajhta hoon.";
    const g = await setup([male]);
    assert.equal((await g.chat("ai-palm-vikram", HINGLISH)).text, male, "Vikram is male (Z40-02 is not a defect)");
    const third = "Yeh aapko madad karega. Aap samajh sakte hain. Mujhe pata hai, yeh data hai.";
    const h = await setup([third]);
    assert.equal((await h.chat("ai-astro-ananya", HINGLISH)).text, third);
    const english = "I understand; I will explain it simply.";
    const e = await setup([english]);
    assert.equal((await e.chat("ai-astro-ananya", "Explain the Ascendant simply.")).text, english);
  });
});
