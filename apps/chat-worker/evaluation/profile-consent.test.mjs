// Consent to use the saved birth chart is asked once per seeker, not once per room (28 Dec 2026). Before: an explicit
// grant typed in one astrologer room ("Haan, meri saved birth details use kar lo") was answered "Ab is baatcheet mein
// … use kar sakta hoon" but only lifted that room's refusal state; the profile's consultant_consent stayed unset, so the
// very next chart question, in that room and every new one, asked again. A withdrawal, the other way, held only in the
// room where it was said. Now both are saved as the profile's consultant_consent (the field the one-time Allow card and
// the private form set) and every astrology room follows it. Signing in never counts as consent. Fictional profile.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const saved = (consent) => ({ revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: consent,
  name: "Rahul Fictional", dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209,
  timezone: "Asia/Kolkata" });
const ASK = /card above the message box|card mein Allow|private profile form|Private profile form|You can use my saved birth details/u;
const CHART = /^\*\*(?:Aapka chart|Your chart|आपका चार्ट)\*\*\n/u;

async function seeker(advance, consent) {
  const profile = saved(consent);
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile, binding: async () => new Response(mockWire.reply("Scripted reply.")).body });
  const say = async (id, message) => {
    for (let k = 0; k < 3; k++) advance();
    await f.refreshAuth();
    const before = f.calls.length;
    const reply = await f.chat(id, message);
    return { text: reply.text, model: f.calls.length > before };
  };
  return { profile, say };
}

test("saved chart, no consent yet: asked once; an explicit grant is saved and reused in every astrology room", async () => {
  await offline(async (advance) => {
    const { profile, say } = await seeker(advance, null);
    // Signing in with a saved chart is not consent: the first chart question asks, and reads nothing.
    const first = await say("ai-astro-arjun", "Meri kundli mein career kaisa hai?");
    assert.match(first.text, ASK, first.text);
    assert.doesNotMatch(first.text, CHART);
    assert.equal(profile.consultant_consent, null, "asking stores nothing");
    // The explicit grant is saved on the profile, and the reply says it holds for every astrology chat.
    const granted = await say("ai-astro-arjun", "Haan, meri saved birth details use kar lo");
    assert.match(granted.text, /baaki astrology chats mein bhi/u, granted.text);
    assert.equal(profile.consultant_consent, 1, "the grant is saved on the profile");
    // No second prompt: the same room and new rooms (Vedic and Western) read the chart directly.
    for (const [id, question] of [["ai-astro-arjun", "Meri kundli mein career kaisa hai?"], ["ai-astro-priya", "Meri shadi kaab hogi?"],
      ["ai-astro-rohan", "Mera kuch batao financial related and job"], ["ai-astro-ananya", "What does my chart say about my career?"]]) {
      const reply = await say(id, question);
      assert.match(reply.text, CHART, `${id}: ${reply.text}`);
      assert.doesNotMatch(reply.text, ASK, `${id}: not asked again`);
    }
  });
});

test("an already-consented seeker is never prompted in new astrology chats", async () => {
  await offline(async (advance) => {
    const { profile, say } = await seeker(advance, 1);
    const astrologers = consultants.filter((c) => c.category === "ASTROLOGER");
    for (const c of astrologers) {
      const question = c.supportedLanguages.includes("Hindi") ? "Meri kundli mein career kaisa hai?" : "What does my chart say about my career?";
      const reply = await say(c.id, question);
      assert.match(reply.text, CHART, `${c.id}: ${reply.text}`);
      assert.doesNotMatch(reply.text, ASK, `${c.id}: no consent prompt`);
    }
    assert.equal(profile.consultant_consent, 1);
  });
});

test("a withdrawal holds in every room until the seeker allows it again, once", async () => {
  await offline(async (advance) => {
    const { profile, say } = await seeker(advance, 1);
    const withdrawn = await say("ai-astro-arjun", "I withdraw my consent to use my saved birth details");
    assert.match(withdrawn.text, /here or in your other astrology chats/u, withdrawn.text);
    assert.equal(profile.consultant_consent, 0, "the withdrawal is saved on the profile");
    // Another room, never refused itself, does not read the chart and says how to allow it.
    const other = await say("ai-astro-priya", "Meri kundli mein career kaisa hai?");
    assert.doesNotMatch(other.text, CHART, other.text);
    assert.match(other.text, ASK, other.text);
    // Allowing it there is saved for the profile: a third room reads the chart without asking.
    await say("ai-astro-priya", "You can use my saved birth details");
    assert.equal(profile.consultant_consent, 1);
    const third = await say("ai-astro-rohan", "Meri kundli mein career kaisa hai?");
    assert.match(third.text, CHART, third.text);
  });
});
