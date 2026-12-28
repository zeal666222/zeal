// Amara live test (28 Dec 2026): a Roman Hinglish question got a relevant reply with one Devanagari word in it
// ("apne वर्तमान aur sapne ke job…"). A Roman-script conversation now gets the whole reply in Roman script; Devanagari
// conversations are unchanged. Fictional profile only; the provider is mocked.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const DEVANAGARI = /[ऀ-ॿ]/u;
const ASK = "Analysis aur gehri soch ko job change decide karne mein kaise use karun? Ek simple step batao.";
const LIVE_REPLY = "Job change decide karne mein analysis aur gehri soch ka upyog karne ka ek chhota step yeh hai: apne वर्तमान aur sapne ke job ke beech ke strengths aur weaknesses ko likh kar dekhein. Isse aapko apne career goals aur expectations ko saaf tarike se samajhne mein madad milegi.";

async function reply(id, message, scripted) {
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile },
    binding: async () => new Response(mockWire.reply(scripted)).body });
  const r = await f.chat(id, message);
  return { text: r.text, model: f.calls.length > 0 };
}

test("Amara: a Roman Hinglish question gets the whole reply in Roman script (वर्तमान → vartamaan)", async () => {
  await offline(async () => {
    const r = await reply("ai-numero-amara", ASK, LIVE_REPLY);
    assert.equal(r.model, true, "the model answered this question");
    assert.doesNotMatch(r.text, DEVANAGARI, r.text);
    assert.match(r.text, /apne vartamaan aur sapne ke job ke beech ke strengths aur weaknesses ko likh kar dekhein\./u, r.text);
    // Nothing else in the reply changes.
    assert.ok(r.text.includes("Isse aapko apne career goals aur expectations ko saaf tarike se samajhne mein madad milegi."), r.text);
  });
});

test("other Roman-script rooms get the same; a Devanagari conversation keeps Devanagari", async () => {
  await offline(async () => {
    const roman = await reply("ai-healer-deepak", "Kaam ke stress mein mann shaant rakhne ke liye ek simple step batao.",
      "Ek simple step: apne लक्ष्य aur current kaam ki list banaiye, aur har hafte ek chhota kadam लिखिए.");
    assert.doesNotMatch(roman.text, DEVANAGARI, roman.text);
    assert.match(roman.text, /apne lakshya aur current kaam ki list banaiye, aur har hafte ek chhota kadam likhie\./u, roman.text);
    const hindi = await reply("ai-numero-amara", "नौकरी बदलने का फैसला कैसे करूँ? एक आसान कदम बताइए।",
      "एक आसान कदम: अपनी वर्तमान नौकरी और नई नौकरी की खूबियाँ और कमियाँ लिखिए।");
    assert.match(hindi.text, /वर्तमान नौकरी/u, hindi.text);
  });
});
