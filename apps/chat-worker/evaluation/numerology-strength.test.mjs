// Amara live test (28 Dec 2026): "Mere naam aur date of birth se meri ek strong quality kya ho sakti hai?" was answered
// by the saved-detail recall ("Aapki saved date of birth 15 August 2000 hai."), with no numerology result, and the next
// question ("how do I use this quality at work?") got generic goal-setting advice about no quality at all. Now the
// question is a numerology reading: Life Path from the saved birth date, Expression from the saved name, then one
// traditional strength in plain words; the follow-up builds on that same strength. With no saved name, the birth-date
// number is given and the name is asked for only for the name number. A consented profile is permission (as for the
// astrologers); an unset one still asks for this reply. Fictional profile only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const numerologists = consultants.filter((c) => c.category === "NUMEROLOGIST");
const base = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const DOB = /15 August 2000|2000-08-15|15\/08\/2000|August 15|15 अगस्त 2000|saved date of birth|date of birth .*hai/iu;
const hindi = (c) => c.supportedLanguages.includes("Hindi");
const ASK = "Mere naam aur date of birth se meri ek strong quality kya ho sakti hai?";
const USE = "Is quality ko kaam mein kaise use karun?";

async function conversation(advance, id, turns, profile = base) {
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile },
    binding: async () => new Response(mockWire.reply("Scripted consultant reply.")).body });
  const replies = [];
  for (const message of turns) {
    for (let k = 0; k < 3; k++) advance();
    await f.refreshAuth();
    const before = f.calls.length;
    const reply = await f.chat(id, message);
    replies.push({ message, text: reply.text, model: f.calls.length > before });
  }
  return replies;
}

test("Amara: a strong quality from name and birth date is calculated and explained; the follow-up uses that quality", async () => {
  await offline(async (advance) => {
    const [quality, work] = await conversation(advance, "ai-numero-amara", [ASK, USE]);
    assert.equal(quality.model, false, quality.text);
    assert.doesNotMatch(quality.text, DOB, `never the birth date as the answer:\n${quality.text}`);
    assert.match(quality.text, /^\*\*Private numerology\*\*\nPythagorean\n- Life Path — 16 → 7\n- Expression — 68 → 14 → 5\n/u, quality.text);
    assert.match(quality.text, /\*\*Ek strong quality · 7\*\*\nParampara mein aapke Life Path number 7 ko analysis aur gehri soch se joda jaata hai\. Simple words mein: /u, quality.text);
    assert.doesNotMatch(quality.text, /ijazat|Use my saved profile/u, "a consented profile is not asked again");
    // The follow-up is about that quality, not generic goal-setting.
    assert.equal(work.model, false, work.text);
    assert.match(work.text, /^Aapke number 7 se judi quality hai analysis aur gehri soch\. Kaam mein ise aise use kijiye:/u, work.text);
    assert.match(work.text, /jismein analysis aur gehri soch ki saaf zaroorat ho/u, work.text);
    assert.doesNotMatch(work.text, DOB, work.text);
  });
});

test("no saved name: the birth-date number and its strength are given, and the name is asked for only for the name number", async () => {
  await offline(async (advance) => {
    const noName = { ...base, name: null };
    const [quality, work] = await conversation(advance, "ai-numero-amara", [ASK, USE], noName);
    assert.equal(quality.model, false, quality.text);
    assert.doesNotMatch(quality.text, DOB, quality.text);
    assert.match(quality.text, /- Life Path — 16 → 7/u, quality.text);
    assert.doesNotMatch(quality.text, /Expression/u, "no name number without a name");
    assert.match(quality.text, /\*\*Ek strong quality · 7\*\*/u, quality.text);
    assert.match(quality.text, /saved profile mein naam nahi hai, isliye sirf birth date wala number dikhaya gaya hai\. Naam ka number bhi chahiye to apna naam likhiye\./u, quality.text);
    assert.match(work.text, /^Aapke number 7 se judi quality hai analysis aur gehri soch\./u, work.text);
    // Asked from the name alone: nothing to calculate yet, so the reply says what the birth date allows and asks for the name.
    const [nameOnly] = await conversation(advance, "ai-numero-amara", ["Mere naam se meri strong quality kya hai?"], noName);
    assert.equal(nameOnly.model, false, nameOnly.text);
    assert.doesNotMatch(nameOnly.text, DOB, nameOnly.text);
    assert.match(nameOnly.text, /naam ka number abhi nahi nikal sakta\. Saved birth date se Life Path nikaala ja sakta hai; ya naam ka number jaanne ke liye apna naam likhiye\./u, nameOnly.text);
  });
});

test("consent not yet given: this reply asks first, then the confirmed reply gives the strength", async () => {
  await offline(async (advance) => {
    const [asked, confirmed] = await conversation(advance, "ai-numero-amara", [ASK, "Use my saved profile for this numerology reading"],
      { ...base, consultant_consent: null });
    assert.match(asked.text, /Use my saved profile for this numerology reading/u, asked.text);
    assert.doesNotMatch(asked.text, DOB, asked.text);
    assert.match(confirmed.text, /- Life Path — 16 → 7/u, confirmed.text);
    // The confirmation is typed in English, so the reply follows it.
    assert.match(confirmed.text, /\*\*One strong quality · 7\*\*\nTraditionally, 7 as your Life Path is linked with analysis and depth of thought\./u, confirmed.text);
    assert.doesNotMatch(confirmed.text, DOB, confirmed.text);
  });
});

test("all numerologists: the strength question is a numerology reading in the room's language, never the birth date", async () => {
  await offline(async (advance) => {
    for (const c of numerologists) {
      const question = hindi(c) ? ASK : "What is one strong quality of mine from my name and date of birth?";
      const [quality, work] = await conversation(advance, c.id, [question,
        hindi(c) ? USE : "How can I use this quality at work?"]);
      const where = `${c.id}:\n${quality.text}\n---\n${work.text}`;
      assert.equal(quality.model, false, where);
      assert.doesNotMatch(quality.text, DOB, where);
      assert.match(quality.text, /- Life Path — 16 → 7/u, where);
      assert.match(quality.text, /\*\*(?:Ek strong quality|One strong quality|एक मज़बूत खूबी) · 7\*\*/u, where);
      assert.equal(work.model, false, where);
      assert.match(work.text, /analysis aur gehri soch|analysis and depth of thought|विश्लेषण और गहरी सोच/u, where);
    }
  });
});

test("a plain question about the saved birth date is still answered as recall", async () => {
  await offline(async (advance) => {
    const [recall] = await conversation(advance, "ai-numero-amara", ["Meri date of birth kya hai?"]);
    assert.match(recall.text, /15 August 2000/u, recall.text);
  });
});
