// Live (25 Dec, Arjun, Hinglish): after a career reading, "Mujhe career ke related dhek ke batao" and "Jo bhi hai, detail
// mein batao" reached the model, which never sees chart values and answered "agar aapki kundli mein 10th house mein koi
// shubh grah hai…". Causes: "dhek" was not read as "dekh"; ", detail mein" broke the "jo bhi hai" pattern; a topic
// already read counted as conversation; "naukri badalni chahiye?" repeated the whole D10 reading. These tests pin the
// local routing and the deeper reading built from the verified chart. The model is a scripted fixture (no inference).
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom, interpretationIntent } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const ARJUN = "ai-astro-arjun";
const PRIVATE = ["2000-08-15", "15 August 2000", "10:30", "Delhi", "Rahul Fictional", "28.61", "77.20"];
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
// The live generic reply, scripted: it must never reach the seeker for a personal chart question.
const GENERIC = "Aapke career ke liye 10th house ka bahut mahatva hota hai. Agar aapki kundli mein 10th house mein koi shubh grah hai, to safalta badhti hai.";
const FORECAST = /\b(?:will (?:get|become|succeed)|guarantee|in 20\d\d|zaroor milegi|pakka)\b/iu;

async function setup() {
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  return fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile },
    binding: async () => new Response(mockWire.reply(GENERIC)).body });
}
let tick = () => {};
async function turn(f, id, message) {
  tick(); await f.refreshAuth();
  const before = f.calls.length;
  const reply = await f.chat(id, message);
  assert.equal(reply.status, 200, message);
  return { ...reply, modelCalls: f.calls.length - before };
}
const chartOf = (reply) => reply.events.find(({ type }) => type === "kundali_chart");
const noPrivateValuesToModel = (f) => {
  for (const call of f.calls) for (const value of PRIVATE) assert.equal(JSON.stringify(call.messages).includes(value), false, value);
};

test("intent: the live strings route to the chart from every reading state", () => {
  const overview = { division: 1, topic: "overview", planets: [], degrees: false, tools: ["d1"] };
  const career = { division: 1, topic: "career", planets: [], degrees: false, tools: ["d10", "d1"] };
  const areas = { division: 1, topic: "relationships", topics: ["relationships", "wealth"], planets: [], degrees: false, tools: ["d1"], stage: "areas" };
  const deep = { ...career, asksDetail: true, stage: "deep" };
  const intent = (text, previous) => interpretationIntent(text, previous, true, false, true);
  // "dhek", "dhekh", "dekh" all ask to have the chart looked at.
  for (const text of ["Mujhe career ke related dhek ke batao", "mujhe career dhekh ke batao", "MUJHE CAREER KE REALTED DEKHKE BATAO"]) {
    assert.equal(intent(text, overview)?.kind, "interpret", text);
    assert.equal(intent(text, career)?.intent.stage, "deep", text);
  }
  assert.equal(intent("mera career kaisa rahega", career)?.intent.stage, "deep");
  // "Jo bhi hai" with a detail qualifier moves the reading on: overview → every placement; a topic → its detail.
  for (const text of ["Jo bhi hai, detail mein batao", "jo bhi hai detail me batao", "sab kuch vistar se batao", "जो भी है, विस्तार से बताइए"]) {
    const after = intent(text, overview);
    assert.equal(after?.kind, "interpret", text);
    assert.equal(after.intent.planets.length, 9, text);
    assert.equal(intent(text, career)?.intent.stage, "deep", text);
  }
  assert.equal(intent("aur batao", career)?.intent.stage, "deep");
  // After the detail: the remaining life areas, then the D9.
  assert.equal(intent("aur batao", deep)?.intent.stage, "areas");
  // A career decision with a reading in the room is answered against it; without one it stays conversation.
  for (const previous of [career, areas, overview, deep]) {
    assert.equal(intent("mujhe naukri badalni chahiye?", previous)?.intent.stage, "decision");
  }
  assert.equal(intent("Mujhe naukri badalni chahiye ya nahi?", undefined), null);
  for (const text of ["Should I change my job?", "should i switch my job", "kya mujhe naukri chhod deni chahiye", "क्या मुझे नौकरी बदलनी चाहिए?"]) {
    assert.equal(intent(text, career)?.intent.stage, "decision", text);
  }
  // Guidance about the topic is not a decision to change it.
  assert.notEqual(intent("Mujhe career ke liye kya karna chahiye?", career)?.intent?.stage, "decision");
  // Boundaries kept: advice, help, someone else, a decline, timing, remedies and a named field.
  assert.equal(intent("tell me about career growth", career), null);
  assert.equal(intent("Without repeating my birth details, tell me about career growth.", career), null);
  assert.equal(intent("give me career guidance", career), null);
  assert.equal(intent("meri behen ka career kaisa rahega", career), null);
  assert.equal(intent("Kundali mat dekho, bas mera career kaisa rahega batao", career), null);
  assert.notEqual(intent("career ke liye upay batao", career)?.intent?.stage, "deep");
  assert.equal(intent("mera career kab achha hoga", career)?.kind, "unsupported");
  assert.notEqual(intent("mera software engineering mein career kaisa rahega", career)?.intent?.stage, "deep");
});

test("the live thread: every personal turn is read from the verified chart, deeper each time, never the model", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const replies = [];
    for (const message of ["Meri Kundali mein kya important hai?", "Jo bhi hai, detail mein batao",
      "Mujhe career ke related dhek ke batao", "Mujhe career ke related dhek ke batao", "mujhe naukri badalni chahiye?"]) {
      const reply = await turn(f, ARJUN, message);
      replies.push(reply);
      assert.ok(chartOf(reply), message);
      assert.equal(reply.modelCalls, 0, message);
      assert.doesNotMatch(reply.text, /shubh grah hai/u, message);
      assert.doesNotMatch(reply.text, FORECAST, message);
    }
    const [, everything, career, detail, decision] = replies;
    assert.match(everything.text, /- Ketu — /u);
    assert.match(career.text, /\*\*D10 · Dashamsha/u);
    // The detail cites the 10th house, its lord and dignity, the significators, aspects, the D10 and a synthesis.
    assert.match(detail.text, /\*\*Aapka career — detail mein · D1 · Rashi/u);
    assert.match(detail.text, /- Bhav 10 \(kaam aur sarvajanik zimmedariyan\): \w+; /u);
    assert.match(detail.text, /- Iske swami \w+: \w+(?:, (?:uchch|swarashi|neech))?, bhav \d+ — /u);
    assert.match(detail.text, /- Karak grah: Sun — /u);
    assert.match(detail.text, /Parashari drishti/u);
    assert.match(detail.text, /\*\*D10 · Dashamsha[^\n]*\*\*\n- Lagna: \w+/u);
    assert.match(detail.text, /\*\*Sab saath mein\*\*\n10ve bhav ke swami \w+ bhav \d+ mein hain, isliye parampara aapke career ko /u);
    assert.match(detail.text, /inse koi nateeja ya tareekh tay nahi hoti\. Ek practical kadam: /u);
    assert.match(decision.text, /\*\*Naukri badalne ka faisla — aapki kundali ke saath\*\*/u);
    // Every reply is new, and the notes said once in the room are not repeated.
    assert.equal(new Set(replies.map(({ text }) => text)).size, replies.length);
    const all = replies.map(({ text }) => text).join("\n");
    for (const note of ["Yeh ganana ya parampara ke results hain.", "Isse career ka outcome tay nahi hota.", "Method: yeh verified Vedic"]) {
      assert.equal(all.split(note).length - 1, 1, note);
    }
    noPrivateValuesToModel(f);
  });
});

test("detail readings in English, Hindi, a Western room and for relationships", async () => {
  await offline(async (advance) => {
    tick = advance;
    const en = await setup();
    await turn(en, ARJUN, "What does my chart say about my career?");
    const english = await turn(en, ARJUN, "Look at my career again and tell me in detail");
    assert.match(english.text, /\*\*Your career in more detail · D1 · Rashi/u);
    assert.match(english.text, /\*\*Reading it together\*\*\nWith the 10th-house lord /u);
    const hi = await setup();
    await turn(hi, ARJUN, "मेरी कुंडली से करियर बताइए");
    const hindi = await turn(hi, ARJUN, "मेरा करियर कैसा रहेगा");
    assert.match(hindi.text, /\*\*आपका करियर — विस्तार से · /u);
    const western = await setup();
    await turn(western, "ai-astro-emma", "What does my chart say about my career?");
    const natal = await turn(western, "ai-astro-emma", "how is my career looking, tell me more");
    assert.match(natal.text, /\*\*Your career in more detail · Western natal/u);
    // Western rooms use Western house classes, and Parashari aspects and vargas belong to the Vedic chart only.
    assert.doesNotMatch(natal.text, /Parashari|kendra|D10/u);
    assert.match(natal.text, /angular|succedent|cadent/u);
    const love = await setup();
    await turn(love, ARJUN, "Meri kundali se relationships batao");
    const relationships = await turn(love, ARJUN, "aur batao");
    assert.match(relationships.text, /\*\*Aapke rishte — detail mein · D1/u);
    assert.match(relationships.text, /- Bhav 7 /u);
    assert.match(relationships.text, /\*\*D9 · Navamsha/u);
    for (const reply of [english, hindi, natal, relationships]) {
      assert.ok(chartOf(reply));
      assert.equal(reply.modelCalls, 0);
      assert.doesNotMatch(reply.text, FORECAST);
    }
  });
});

test("planets sharing a house are read together, without a repeated shared-house line", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    await turn(f, ARJUN, "Meri Kundali mein kya important hai?");
    const all = await turn(f, ARJUN, "Jo bhi hai, detail mein batao");
    // The fixture chart has Sun, Mars and Mercury in house 11.
    assert.match(all.text, /Sun \([^)]+\), Mars \([^)]+\) aur Mercury \([^)]+\) ek hi bhav 11 mein hain; saath padhein to yeh dosti aur saajhe lakshya par sochne ka ishara dete hain\. Ek bhav mein hone se anshon par aadharit yuti tay nahi hoti\./u);
    assert.doesNotMatch(all.text, / \/ /u);
    assert.doesNotMatch(all.text, /dono grah/u);
  });
});
