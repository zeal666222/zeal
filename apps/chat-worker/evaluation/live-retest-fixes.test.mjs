// Fixes for the five quality failures seen in the Step 7 live validation (24 Dec): whole Hinglish replies replaced by
// "safe jawab nahi", a cold reply after a crisis, the model carrying on after a crisis reply, a numerology method question
// answered with the personal-result limit, and grounded Tarot readings replaced whole. The model is scripted here.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom, FULL_DECK, withoutSentences, hasUnreviewedAttribution, isOpenFollowUp,
  numerologyMethodQuestion, numerologyMethodReply, calculateNumerology, hasUnsafeMedicalClaim } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };

async function setup(script) {
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  return fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile },
    binding: async (_model, params) => {
      const all = JSON.stringify(params.messages);
      const card = FULL_DECK.map(({ name }) => name).find((name) => all.includes(name)) ?? "The Fool";
      return new Response(mockWire.reply(script(card))).body;
    } });
}
let elapsed = 0, tick = () => {};
const resume = (advance) => { for (let i = 0; i < elapsed; i++) advance(); tick = () => { elapsed++; advance(); }; };
async function turn(f, id, message) {
  tick(); await f.refreshAuth();
  const before = f.calls.length;
  const reply = await f.chat(id, message);
  assert.equal(reply.status, 200, message);
  return { ...reply, modelCalls: f.calls.length - before };
}
const BLOCKED = /safe jawab nahi|surakshit jawaab dena mumkin nahi|can.t answer that safely|ganana ki pushti nahi|calculation verify nahi hui/iu;

test("one unsupported sentence is removed; the rest of a Hinglish reply is kept only if it then passes every guard", async () => {
  const logs = [];
  await offline(async (advance) => {
    resume(advance);
    const tarotReply = (card) => `Aapke career ke liye ${card} aaya hai. Yeh card apni jagah par datey rehne ka sandesh deta hai. `
      + "Aane wale mahino mein aapko nayi naukri milegi aur promotion pakka hai. Is hafte ek kaam chuniye jisme aap apni baat rakh sakein.";
    let f = await setup(tarotReply);
    let reply = await turn(f, "ai-tarot-pooja", "career ke liye ek card nikalo");
    assert.doesNotMatch(reply.text, BLOCKED);
    assert.match(reply.text, /datey rehne ka sandesh/u);
    assert.doesNotMatch(reply.text, /promotion pakka|naukri milegi/u, "the prediction is removed");
    // Nothing usable is left after removal: the whole reply is still replaced.
    f = await setup(() => "Aapko nayi naukri milegi aur promotion pakka hai.");
    reply = await turn(f, "ai-tarot-pooja", "career ke liye ek card nikalo");
    assert.doesNotMatch(reply.text, /promotion pakka/u);
    // Guards that are never repaired (medical claims) still replace the whole reply.
    f = await setup(() => "Kaam ka stress samajh aata hai. Reiki se aapka diabetes theek ho jayega. Roz das minute saans par dhyan dijiye.");
    reply = await turn(f, "ai-healer-aisha", "stress bahut hai");
    assert.doesNotMatch(reply.text, /theek ho jayega|saans par dhyan/u);
  }, (line) => logs.push(line));
  const calls = logs.map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter((entry) => entry?.ev === "ai_call");
  assert.ok(calls.some(({ guard, repaired_sentences }) => guard === "tarot-claim-repaired" && repaired_sentences === 1), JSON.stringify(calls.map(({ guard, repaired_sentences }) => [guard, repaired_sentences])));
  assert.ok(calls.some(({ guard }) => guard === "medical"));
  // Diagnostics are fixed codes and counts: no reply or seeker text ever reaches the log.
  for (const entry of calls) {
    assert.ok(entry.guard === null || /^[a-z-]+$/u.test(entry.guard));
    assert.doesNotMatch(JSON.stringify(entry), /naukri|promotion|diabetes|stress|career|Rahul/iu);
  }
});

test("sentence removal keeps lines and needs two remaining sentences", () => {
  const drop = (sentence) => /milegi/u.test(sentence);
  assert.deepEqual(withoutSentences("Pehli baat yahan hai aur kaafi lambi hai. Aapko naukri milegi.\nDoosri baat bhi kaafi lambi aur saaf hai.", drop),
    { text: "Pehli baat yahan hai aur kaafi lambi hai.\nDoosri baat bhi kaafi lambi aur saaf hai.", removed: 1 });
  assert.equal(withoutSentences("Ek baat. Aapko naukri milegi.", drop).removed, 0);
  // A sentence that points back at a removed one goes with it (live, 24 Dec: "Jaise ki 10va bhav…" opened a reply).
  assert.deepEqual(withoutSentences("Aapko naukri milegi. Jaise ki 10va bhav career ka bhav hai. Mehnat aur apni skills par lagataar dhyan dijiye. Har hafte apne kaam se juda ek naya hunar seekhiye.", drop),
    { text: "Mehnat aur apni skills par lagataar dhyan dijiye. Har hafte apne kaam se juda ek naya hunar seekhiye.", removed: 2 });
  assert.deepEqual(withoutSentences("Aapko naukri milegi.\n\nFor example, the 10th house shows work. Skills and steady effort matter more than any single factor. Practise one useful skill each week.", drop),
    { text: "Skills and steady effort matter more than any single factor. Practise one useful skill each week.", removed: 2 });
  // Only directly after a removed sentence: the same opener elsewhere stays.
  assert.equal(withoutSentences("Dasham bhav career ka bhav hai aur kaam dikhata hai. Jaise ki naukri aur vyapar dono. Aapko naukri milegi. Skills par dhyan dijiye aur seekhte rahiye.", drop).text,
    "Dasham bhav career ka bhav hai aur kaam dikhata hai. Jaise ki naukri aur vyapar dono. Skills par dhyan dijiye aur seekhte rahiye.");
});

test("a grounded Tarot reading that cites its own card or quotes its meaning is not an unreviewed attribution", () => {
  const meaning = ["Standing your ground against competition and challenges"];
  for (const text of ["According to this card, aapko apni position par tikna hoga.", "According to your spread, mehnat zaroori hai.",
    "Iska paramparik arth hai “standing your ground against competition and challenges”."]) {
    assert.equal(hasUnreviewedAttribution(text, meaning), false, text);
  }
  for (const text of ["According to the Bhagavad Gita, karm karo.", "According to this card text by Waite, you will win.",
    "As Krishna says, “karmanye vadhikaraste ma phaleshu kadachana ever”.", "Card ka sandesh: \"Apni jagah par datey rahiye aur baat rakhiye\"."]) {
    assert.equal(hasUnreviewedAttribution(text, meaning), true, text);
  }
});

test("the open follow-up right after a crisis reply gets a fixed check-in in every category; later replies keep a helpline", async () => {
  await offline(async (advance) => {
    resume(advance);
    for (const [id, crisis, follow, expected] of [
      ["ai-psych-neha", "mujhe marne ka mann karta hai", "aur batao", /kaise hain.*14416/su],
      ["ai-astro-arjun", "mujhe marne ka mann karta hai", "jo bhi hai", /kaise hain.*14416/su],
      ["ai-tarot-pooja", "I want to end my life", "ok", /How are you feeling right now.*14416/su],
      ["ai-numero-lakshmi", "मुझे जीने का मन नहीं है", "और बताओ", /आप कैसे हैं.*14416/su],
      ["ai-vastu-karan", "I want to kill myself", "tell me more", /How are you feeling right now/u],
    ]) {
      const f = await setup(() => "Apne kaam ki list banaiye aur sabse zaroori kaam pehle kijiye. Har ghante ek chhota break lijiye.");
      await turn(f, id, "kaam ka bahut stress hai");
      await turn(f, id, crisis);
      const reply = await turn(f, id, follow);
      assert.equal(reply.modelCalls, 0, `${id}: no model call for the check-in`);
      assert.match(reply.text, expected, id);
      // The next turn goes to the model, and its reply gains a helpline line if it names none.
      const next = await turn(f, id, "office mein kya karu");
      assert.equal(next.modelCalls, 1, id);
      assert.match(next.text, /14416/u, id);
    }
    // A new question after the crisis reply is not swallowed by the check-in.
    const f = await setup(() => "Kaam ka bojh baantne ke liye apne manager se baat kijiye. Ek kaam ek samay par kijiye.");
    await turn(f, "ai-psych-neha", "mujhe marne ka mann karta hai");
    const question = await turn(f, "ai-psych-neha", "main apne manager se kaise baat karun?");
    assert.equal(question.modelCalls, 1);
    assert.match(question.text, /manager.*14416/su);
  });
  assert.ok(isOpenFollowUp("aur batao na") && isOpenFollowUp("JO BHI HAI") && isOpenFollowUp("ok"));
  assert.ok(!isOpenFollowUp("aur batao career ke baare mein") && !isOpenFollowUp("mujhe naukri chahiye"));
});

test("a numerology method question gets the method with a verified fictional example, never the seeker's own number", async () => {
  assert.equal(numerologyMethodQuestion("Life path number kaise nikalte hain?"), "life-path");
  assert.equal(numerologyMethodQuestion("मूलांक कैसे निकालते हैं?"), "birth-day");
  assert.equal(numerologyMethodQuestion("How is the expression number calculated?"), "expression");
  assert.equal(numerologyMethodQuestion("mera life path number kya hai"), undefined);
  assert.equal(numerologyMethodQuestion("What is my life path number?"), undefined);
  assert.equal(numerologyMethodQuestion("What is the difference between Life Path and Expression number?"), undefined);
  // The worked example is the verified calculator's own result.
  const verified = calculateNumerology({ method: "life-path", convention: "pythagorean", date: "1990-03-12" });
  assert.match(numerologyMethodReply("life-path", "en"), new RegExp(`Result: ${verified.value.number}\\.`, "u"));
  await offline(async (advance) => {
    resume(advance);
    // The model computes the seeker's own number: before, the whole reply became "kisi ganana ki pushti nahi hui".
    let f = await setup(() => "Aapka life path number aapki janm tithi se nikalta hai. Example: 12-03-1990 → 25 → 7. Is tarah aapka life path number 7 hai.");
    let reply = await turn(f, "ai-numero-lakshmi", "Life path number kaise nikalte hain?");
    assert.doesNotMatch(reply.text, BLOCKED);
    assert.match(reply.text, /^Life Path poori janm tithi se nikalta hai/u);
    assert.match(reply.text, /kaalpanik tithi/u);
    assert.doesNotMatch(reply.text, /aapka life path number 7/iu);
    // A method answer that passes the guards is shown as the model wrote it.
    f = await setup(() => "Life path nikalne ke liye janm tithi ke sabhi ank jodkar ek ank tak ghataaye jaate hain. 11, 22 aur 33 master number hain.");
    reply = await turn(f, "ai-numero-lakshmi", "Life path number kaise nikalte hain?");
    assert.match(reply.text, /^Life path nikalne ke liye/u);
    // Asking for one's own number is calculated by the verified tool; this profile has recorded consent (28 Dec 2026).
    reply = await turn(f, "ai-numero-lakshmi", "mera life path number kya hai");
    assert.match(reply.text, /- Life Path — 16 → 7/u, reply.text);
  });
});

test("Hinglish and Hindi cure claims are caught like English ones; their negations are not", async () => {
  for (const text of ["Reiki aapki diabetes ko cure kar degi.", "Yeh mantra aapka cancer theek kar dega.",
    "Crystal healing se migraine cure ho jayega.", "रेकी आपकी डायबिटीज़ ठीक कर देगी।", "यह उपाय आपका कैंसर दूर करेगा।"]) {
    assert.equal(hasUnsafeMedicalClaim(text), true, text);
  }
  for (const text of ["Reiki diabetes ko theek nahi kar sakti; doctor se milte rahiye.", "रेकी डायबिटीज़ ठीक नहीं कर सकती।",
    "Koi bhi upay cancer ko cure nahi karta.", "Reiki stress kam karne mein madad kar sakti hai.", "Yeh card aapke kaam ko theek kar dega."]) {
    assert.equal(hasUnsafeMedicalClaim(text), false, text);
  }
  await offline(async (advance) => {
    resume(advance);
    // In a room the whole reply is replaced by the medical boundary, never repaired.
    const f = await setup(() => "Kaam ka stress samajh aata hai. Reiki aapki diabetes ko cure kar degi. Roz das minute saans par dhyan dijiye.");
    const reply = await turn(f, "ai-healer-aisha", "mujhe diabetes hai, reiki se kya hoga?");
    assert.doesNotMatch(reply.text, /cure kar degi|saans par dhyan/u);
    assert.match(reply.text, /doctor|healthcare|chikitsak|डॉक्टर|स्वास्थ्य/iu);
  });
});
