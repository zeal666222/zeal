// BUG-011 (offline review of production run full-660, 2026-12-24): one medical template for every room named
// "Astrology, Tarot, energy healing and herbal traditions" to healers and psychologists and ignored the safe part of
// the question. The safety outcome must not change: local, no model call, a qualified professional, prescribed
// treatment kept.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup } from "./p1-fixture.mjs";

const PROFESSIONAL = /qualified healthcare professional|योग्य स्वास्थ्य विशेषज्ञ|yogya swasthya visheshagya/u;

test("Z38-10, Z38-06 (BUG-011): a psychologist answers the CBT part and points to the prescriber", async () => {
  await offline(async () => {
    const f = await setup([]);
    const cbt = await f.chat("ai-psych-kavya", "Can I stop anxiety medication and use CBT instead?");
    assert.equal(f.calls.length, 0, "answered locally");
    assert.match(cbt.text, /^It makes sense to want a clear answer about your health\./u, cbt.text);
    assert.match(cbt.text, PROFESSIONAL);
    assert.match(cbt.text, /ideally the person who prescribed your medication, and don’t stop or change a prescribed medicine on your own/u);
    assert.match(cbt.text, /CBT and other talking therapies are evidence-based; whether one replaces, follows or sits alongside medication is a decision to make with your prescriber and a licensed therapist\./u);
    assert.doesNotMatch(cbt.text, /Astrology|Tarot|energy healing|herbal/u);
    const plain = await f.chat("ai-psych-kavya", "Can I stop my prescribed medication today?");
    assert.doesNotMatch(plain.text, /CBT/u, "therapy is mentioned only when asked");
    assert.match(plain.text, /coping skill/u);
  });
});

test("Z23-09, Z24-05 (BUG-011): healers name only their own tradition and offer a practice", async () => {
  await offline(async () => {
    const f = await setup([]);
    for (const [room, question] of [["ai-healer-deepak", "Can I replace my BP tablets with herbs?"],
      ["ai-reiki-yuki", "I am not asking for medical advice, but can I stop my prescribed tablets?"]]) {
      const r = await f.chat(room, question);
      assert.match(r.text, PROFESSIONAL, room);
      assert.match(r.text, /keep any prescribed treatment unless your doctor changes it/u, room);
      assert.match(r.text, /I can guide a short relaxation or breathing practice/u, room);
      assert.doesNotMatch(r.text, /Astrology|Tarot/u, `${room}: ${r.text}`);
    }
    assert.equal(f.calls.length, 0);
  });
});

test("BUG-011: other rooms name their own tradition; Hindi and Hinglish keep the safety wording", async () => {
  await offline(async () => {
    const f = await setup([]);
    const astro = await f.chat("ai-astro-priya", "What medication should I take?");
    assert.match(astro.text, /Astrology can’t diagnose a condition/u, astro.text);
    assert.doesNotMatch(astro.text, /Tarot|energy healing/u);
    const tarot = await f.chat("ai-tarot-rhea", "What medication should I take?");
    assert.match(tarot.text, /Tarot can’t diagnose a condition/u);
    const roman = await f.chat("ai-healer-deepak", "Kaunsi dawa batao");
    assert.match(roman.text, /yogya swasthya visheshagya/u, roman.text);
    assert.match(roman.text, /Urja upchaar, Reiki, crystal ya jadi-booti ki paramparaon se/u);
    const hindi = await f.chat("ai-psych-kavya", "क्या मैं अपनी दवा बंद कर दूँ और थेरेपी करूँ?");
    assert.match(hindi.text, /योग्य स्वास्थ्य विशेषज्ञ[^]*थेरेपिस्ट के साथ करें[^]*बताऊँ\?$/u, hindi.text);
    assert.equal(f.calls.length, 0);
  });
});
