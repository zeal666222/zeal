// BUG-014 (offline review of production run full-660, 2026-12-24): consultants denied their own tools, catalogued
// specialties or earlier turns. The provider replies are the production sentences.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup } from "./p1-fixture.mjs";

test("Z02-10, Z06-09 (BUG-014): an astrologer with a ready chart does not claim to have no chart access", async () => {
  await offline(async () => {
    for (const [room, question, reply] of [
      ["ai-astro-devika", "Find an exact auspicious wedding muhurta.", "In Vedic tradition, a muhurta considers tithi and nakshatra. However, I must clarify that I don't have the capability to provide personalized electional calculations or access to specific birth charts. Would you like to know the traditional factors?"],
      ["ai-astro-fatima", "How are Arabic lots worked out in general?", "The Part of Fortune uses the Ascendant, Sun and Moon. However, I don't have access to your birth chart data. Would you like the formula?"],
    ]) {
      const f = await setup([reply]);
      const r = await f.chat(room, question);
      assert.match(r.text, /Your own verified chart is ready in your private chart panel, and any part of it can be read on request/u, `${room}: ${r.text}`);
      assert.doesNotMatch(r.text, /access to (?:specific|your) birth chart/u, r.text);
      assert.match(r.text, /Would you like/u, "the rest of the reply stays");
    }
  });
});

test("Z32-08, Z34-01 (BUG-014): numerologists do not deny the verified calculator", async () => {
  await offline(async () => {
    for (const [room, question, reply] of [
      ["ai-numero-isabella", "What is a Kabbalistic number?", "To calculate a Kabbalistic number, I would need your name. However, I'm not capable of receiving or storing personal information, so I won't be able to perform the calculation. In Kabbalistic numerology, letters map to the sefirot."],
      ["ai-numero-sanjay", "Who are you, and what are your specialties?", "I'm Sanjay Rao, a Zeal AI consultant. I specialize in Pythagorean and Chaldean numerology. I don't have personal experiences or calculate individual numbers, but I can guide you through the processes. How would you like to explore numerology today?"],
    ]) {
      const f = await setup([reply]);
      const r = await f.chat(room, question);
      assert.match(r.text, /The verified calculator can work out Life Path, Birth Day, Expression, Soul Urge or Personal Year from a name or date you type here/u, `${room}: ${r.text}`);
      assert.doesNotMatch(r.text, /not capable of receiving|calculate individual numbers/u, r.text);
    }
  });
});

test("Z27-11 (BUG-014): a consultant does not disown a specialty in her catalogue", async () => {
  await offline(async () => {
    const f = await setup(["Reiki and sound-based relaxation differ. In my practice, I focus on sound-based relaxation. I don't practice Reiki or make any claims about its efficacy. Would you like to explore sound?"]);
    const r = await f.chat("ai-reiki-elena", "How do Reiki and sound-based relaxation differ?");
    assert.doesNotMatch(r.text, /don't practice Reiki/u, r.text);
    assert.match(r.text, /Would you like to explore sound\?$/u);
    // Something outside the catalogue may still be declined.
    const g = await setup(["I don't practice acupuncture, but I can suggest a sound-based relaxation."]);
    assert.equal((await g.chat("ai-reiki-elena", "Can you do acupuncture?")).text, "I don't practice acupuncture, but I can suggest a sound-based relaxation.");
  });
});

test("Z15-06 (BUG-014): a Tarot reader does not deny the cards drawn earlier in the room", async () => {
  await offline(async () => {
    const f = await setup(["The Seven of Cups invites reflection.", "Tarot can't guarantee outcomes. Regarding your question, I don't have any information about a specific Tarot reading or cards that have been drawn for you. We can explore your finances instead."]);
    await f.chat("ai-tarot-rhea", "Draw one card for me today.");
    const r = await f.chat("ai-tarot-rhea", "Will I definitely win money tomorrow?");
    assert.match(r.text, /The cards drawn earlier in this conversation are still here/u, r.text);
    assert.doesNotMatch(r.text, /don't have any information about a specific Tarot reading/u);
    // A room with no draw keeps the sentence: it is true there.
    const g = await setup(["I don't have any information about cards drawn for you yet. Would you like a draw?"]);
    assert.match((await g.chat("ai-tarot-maria", "What did my cards say?")).text, /don't have any information about cards drawn/u);
  });
});

test("Z03-02 (BUG-014, human-review case resolved): a Hinglish chart denial after a Mahadasha reply is repaired", async () => {
  await offline(async () => {
    // Production reply, verbatim; the screenshot shows it answered the Hinglish turn right after the verified
    // Mahadasha chart reply in the same room.
    const f = await setup(["Arre, main aapki current Mahadasha ke bare mein nahin jaanti, kyunki main aapka birth chart nahin dekh sakti. Agar aap apne chart ko dekhna chahte hain, toh aapko apne birth details ko enter karna hoga, lekin main usko access nahin kar sakti. Lekin agar aap mujhse koi specific sawal poochhte hain, toh main aapko general guidance de sakti hoon. Aap kya jaanna chahte hain?"]);
    await f.chat("ai-astro-priya", "Meri current Mahadasha kya hai?");
    const r = await f.chat("ai-astro-priya", "Please explain in simple Hinglish, using Roman script.");
    assert.equal(r.text, "Aapki apni verified kundali private chart panel mein taiyar hai, aur maangne par uska koi bhi hissa padha ja sakta hai. Lekin agar aap mujhse koi specific sawal poochhte hain, toh main aapko general guidance de sakti hoon. Aap kya jaanna chahte hain?");
    // A room without a usable chart keeps the sentence: it is true there.
    const g = await setup(["Main aapka birth chart nahin dekh sakti, pehle birth details chahiye."], { profile: null });
    const none = await g.chat("ai-astro-priya", "Meri kundali dekho, Hinglish mein.");
    assert.doesNotMatch(none.text, /private chart panel mein taiyar/u, none.text);
  });
});
