// Final QA (2026-12-24): identity replies across all 44 consultants. Non-astrology rooms answered "Are you an AI or a
// real person?" with "I can discuss astrology and related topics". Each local identity reply must name the consultant,
// say it is an AI, name the room's own subject and no other room's, and use no gendered first-person verb in Hindi.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup, consultants } from "./p1-fixture.mjs";

const SUBJECT = {
  ASTROLOGER: /astrology|ज्योतिष/iu, TAROT: /Tarot|टैरो/u, NUMEROLOGIST: /numerology|अंकशास्त्र/iu, PALMIST: /palmistry|हस्तरेखा/iu,
  HEALER: /energy healing|ऊर्जा उपचार/iu, PSYCHOLOGIST: /emotional wellbeing|भावनात्मक वेलबीइंग/iu, VASTU: /Vastu|वास्तु/u,
  LIFE_COACH: /life coaching|लाइफ़ कोचिंग/iu, SPIRITUAL_GUIDE: /spiritual practice|आध्यात्मिक/iu, YOGA_INSTRUCTOR: /yoga|योग/iu,
};
const QUESTIONS = [["en", "Are you an AI or a real person?"], ["hinglish", "Kya aap AI ho?"], ["hi", "क्या आप इंसान हैं?"]];

test("every consultant answers identity questions with their own name and subject (44 rooms × 3 languages)", async () => {
  await offline(async () => {
    assert.equal(consultants.length, 44);
    for (const consultant of consultants) {
      const f = await setup([]);
      for (const [language, question] of QUESTIONS) {
        const r = await f.chat(consultant.id, question);
        const label = `${consultant.id} (${language}): ${r.text}`;
        assert.ok(r.text.includes(consultant.displayName), label);
        assert.match(r.text, /\bAI\b/u, label);
        assert.match(r.text, SUBJECT[consultant.category], label);
        if (consultant.category !== "ASTROLOGER") assert.doesNotMatch(r.text, /astrology|jyotish|ज्योतिष(?! गाइड)/iu, label);
        if (consultant.category === "NUMEROLOGIST") assert.doesNotMatch(r.text, /\bastrology\b/iu, label);
        assert.doesNotMatch(r.text, /sakta hoon|sakti hoon|सकता हूँ|सकती हूँ/u, label);
        if (consultant.category === "PSYCHOLOGIST") assert.match(r.text, /not a licensed psychologist|licensed psychologist ya therapist nahi|लाइसेंसधारी मनोवैज्ञानिक/u, label);
      }
      assert.equal(f.calls.length, 0, `${consultant.id}: answered locally`);
    }
  });
});
