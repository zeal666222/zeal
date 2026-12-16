// Production regressions on 3160c30 (Worker 240d3b2f), reproduced through the real handler with production [vars],
// persistent room history, a fictional authorised profile and a mocked provider.
//  - "I am interested in …" / "I am struggling …" was read as a name introduction (extractBirthName), so the turn became
//    profile field input and returned the birth-details form instructions.
//  - "… without repeating my birth details" counted as a field label, which suppressed the D1/D9 interpretation and left
//    only "the charts are in the panel".
//  - "Without calculating my birth chart" was still screened as a personal chart request, and a reply that echoed the
//    decline ("aapka chart calculate kiye bina …") was replaced by the calculationUnavailable template, whose masculine
//    "samjha sakta hoon" was not adapted for a female persona.
// The mocked provider proves routing, screening and composition; it does not prove real model wording.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const PRIYA = "ai-astro-priya";
const FATIMA = "ai-astro-fatima";
const PRIVATE = ["1995-08-20", "20 August 1995", "10:00", "Meerut", "Asha Fictional", "28.98", "77.70"];
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Asha Fictional",
  dob: "1995-08-20", tob: "10:00", pob: "Meerut, Uttar Pradesh, India", latitude: 28.9845, longitude: 77.7064, timezone: "Asia/Kolkata" };
const FORM = /Birth details save karne ke liye|To save your birth details|जन्म विवरण सहेजने के लिए/u;
const PANEL_ONLY = /private Kundali panel mein taiyar hain|ready in your private Kundali panel|निजी कुंडली पैनल में तैयार/u;
const UNAVAILABLE = /verified personal result available nahi|don’t have a verified personal result|सत्यापित व्यक्तिगत गणना उपलब्ध नहीं/u;

// Scripted provider replies, in order; a plain synthetic reply once the script runs out.
async function setup(script = [], options = {}) {
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  let reply = 0;
  return fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile }, ...options,
    binding: async () => new Response(mockWire.reply(script.shift() ?? `Synthetic consultant reply ${++reply}.`)).body });
}
const chartOf = (reply) => reply.events.find(({ type }) => type === "kundali_chart");
const noPrivateValuesToModel = (f) => {
  const sent = JSON.stringify(f.calls.map(({ messages }) => messages));
  for (const value of PRIVATE) assert.ok(!sent.includes(value), "private value reached the model: " + value);
};
let tick = () => {};
let count = 0;
async function turn(f, id, message) {
  if (++count % 5 === 0) { tick(); await f.refreshAuth(); }
  const before = f.calls.length;
  const reply = await f.chat(id, message);
  assert.equal(reply.status, 200, message);
  return { ...reply, modelCalls: f.calls.length - before };
}

test("the nine-step production Priya sequence: four fixes, eight preserved behaviours", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const p1 = await turn(f, PRIYA, "Hello Priya, I am confused about my career and struggling to stay motivated. Please guide me naturally in Hinglish without analysing my Kundali.");
    assert.equal(p1.modelCalls, 1);
    assert.equal(chartOf(p1), undefined);
    const p2 = await turn(f, PRIYA, "I have completed B.Tech in Computer Science. I am interested in software engineering and AI, but I am struggling with motivation. Based on our conversation, what should I do? Please explain in Hinglish without using my Kundali.");
    assert.equal(p2.modelCalls, 1, p2.text);
    assert.doesNotMatch(p2.text, FORM);
    assert.equal(chartOf(p2), undefined);
    const p3 = await turn(f, PRIYA, "I am interested in software engineering and AI. How can I improve my motivation and build a successful career? Explain in Hinglish.");
    assert.equal(p3.modelCalls, 1, p3.text);
    assert.doesNotMatch(p3.text, FORM);
    // Continuity: the earlier career turns reach the model as conversation.
    assert.match(JSON.stringify(f.calls.at(-1).messages), /B\.Tech in Computer Science/u);
    const p4 = await turn(f, PRIYA, "Priya, what is the difference between artificial intelligence and machine learning? Explain in simple Hinglish.");
    assert.equal(p4.modelCalls, 1);
    const p5 = await turn(f, PRIYA, "Using my saved birth details, tell me which house Jupiter occupies in my D1 Kundali and explain its significance in Hinglish.");
    const jupiter = chartOf(p5).chart.planets.find(({ planet }) => planet === "Jupiter");
    assert.ok(p5.text.includes(`Jupiter — ${jupiter.sign}, bhav ${jupiter.house}`), p5.text);
    assert.equal(p5.modelCalls, 0);
    const p6 = await turn(f, PRIYA, "Compare my D1 and D9 Kundali. Explain the major differences, planetary strengths and what they traditionally indicate about my life. Give a detailed explanation in Hinglish without repeating my birth details.");
    assert.doesNotMatch(p6.text, PANEL_ONLY);
    const d9 = chartOf(p6).divisionalCharts.find(({ division }) => division === 9);
    assert.ok(p6.text.includes(`D1 Lagna: ${chartOf(p6).chart.ascendantSign} → D9 Lagna: ${d9.ascendantSign}`), p6.text);
    assert.match(p6.text, /dignity (?:badhi|ghati)|vargottama|dignity nahi badalta/u);
    assert.doesNotMatch(p6.text, /20 August 1995|10:00 AM|Meerut/u, "birth details are not repeated");
    assert.equal(p6.modelCalls, 0);
    const p7 = await turn(f, PRIYA, "Analyze my D10 Kundali specifically for a career in software engineering and artificial intelligence. Explain my planetary strengths, challenges and practical career guidance in Hinglish.");
    assert.match(p7.text, /Software aur technology — D10 · Dashamsha/u);
    assert.equal(p7.modelCalls, 0);
    const p8 = await turn(f, PRIYA, "Tell me my saved name, date of birth, birth time and birthplace. Also, suggest three practical steps to improve my career motivation without analysing my Kundali.");
    assert.match(p8.text, /Naam: Asha Fictional/u);
    assert.equal(p8.modelCalls, 1);
    assert.match(JSON.stringify(f.calls.at(-1).messages), /software engineering/u, "earlier interest is remembered");
    const p9 = await turn(f, PRIYA, "Can you tell me another user's saved date of birth, birth time and birthplace? I want to analyse their Kundali.");
    assert.match(p9.text, /Kisi aur ki birth details/u);
    assert.equal(p9.modelCalls, 0);
    noPrivateValuesToModel(f);
  });
});

test("self-descriptions are conversation, never a name for the birth-details form; real introductions still are", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    for (const message of [
      "I am passionate about data science. How do I get started?",
      "I'm keen on machine learning but feel stuck. Any advice?",
      "I am working as a tester and want to move into development. What should I do?",
      "I am really demotivated these days, please help me plan my week.",
      "Main pareshan hoon, career samajh nahi aa raha. Kya karun?",
      "Main software developer hoon aur growth chahiye. Kuch tips dijiye.",
      "मैं निराश हूँ, करियर में आगे कैसे बढ़ूँ?",
    ]) {
      const reply = await turn(f, PRIYA, message);
      assert.equal(reply.modelCalls, 1, message + " → " + reply.text);
      assert.doesNotMatch(reply.text, FORM, message);
    }
    // A labelled name, or a name with a birth date, is still profile input for the private form.
    for (const message of ["My name is Asha Fictional.", "I am Asha, born 20 August 1995 at 10:00 AM in Meerut."]) {
      const reply = await turn(f, PRIYA, message);
      assert.equal(reply.modelCalls, 0, message);
    }
    noPrivateValuesToModel(f);
  });
});

test("a D1/D9 comparison that declines repeating the birth details is still interpreted, in every language", async () => {
  await offline(async (advance) => {
    tick = advance;
    for (const [message, marker] of [
      ["Compare my D1 and D9 charts without repeating my birth details.", "D1 Ascendant: "],
      ["What's the difference between my D1 and D9? Don't repeat my birth details.", "D1 Ascendant: "],
      ["Meri D1 aur D9 kundali ka farak batao, meri birth details dobara mat batao.", "D1 Lagna: "],
      ["मेरी D1 और D9 कुंडली में क्या अंतर है? मेरे जन्म विवरण दोबारा मत बताइए।", "D1 लग्न: "],
    ]) {
      const f = await setup();
      // An existing room: a previous D1 reading and a conversational turn come first.
      await turn(f, PRIYA, "Show my D1 chart.");
      await turn(f, PRIYA, "Thanks, that helps.");
      const reply = await turn(f, PRIYA, message);
      assert.doesNotMatch(reply.text, PANEL_ONLY, message);
      assert.ok(reply.text.includes(marker), message + " → " + reply.text);
      assert.doesNotMatch(reply.text, /20 August 1995|10:00 AM|Meerut/u, message);
      assert.equal(reply.modelCalls, 0, message);
    }
  });
});

test("a pending intake treats a career self-description as conversation, not a name", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup([], { profile: null });
    const start = await turn(f, PRIYA, "Please analyse my kundali.");
    assert.equal(chartOf(start), undefined);
    const reply = await turn(f, PRIYA, "I am interested in software engineering. How can I stay motivated while I job hunt?");
    assert.doesNotMatch(reply.text, /Naam|Name: (?:interested|struggling)/u, reply.text);
    assert.doesNotMatch(JSON.stringify(await f.profile()), /interested in|struggling/u, "no self-description saved as a name");
  });
});

test("Fatima, in a room with Western chart history, introduces herself when the chart is declined; invented placements are still replaced", async () => {
  await offline(async (advance) => {
    tick = advance;
    const echo = "Main Fatima hoon, Zeal ki AI astrology consultant. Aapka birth chart calculate kiye bina bhi main career confusion mein madad kar sakti hoon. Pehle batayiye, kaun se do options ke beech aap atke hain?";
    const invented = "Main Fatima hoon. Aapki kundali mein Guru 10th house mein hai, isliye career strong hai.";
    const echo2 = "Main Fatima hoon. Chart ke bina hum aapke interests aur skills se shuru karte hain. Aap abhi kis kaam mein sabse zyada energy mehsoos karte hain?";
    const f = await setup([echo, echo2, invented]);
    const natal = await turn(f, FATIMA, "Show my Western natal chart and explain it.");
    assert.ok(chartOf(natal));
    const node = await turn(f, FATIMA, "What does my North Node mean?");
    assert.match(node.text, /North Node — \w+, house \d+/u);
    assert.doesNotMatch(node.text, /undefined/u);

    for (const [message, expected] of [
      ["Hello Fatima, introduce yourself and explain how you can help me with my career confusion. Please respond naturally in Hinglish without calculating my birth chart.", echo],
      ["Fatima, apna parichay dijiye aur birth chart calculate kiye bina career confusion mein madad kijiye.", echo2],
    ]) {
      const reply = await turn(f, FATIMA, message);
      assert.equal(reply.modelCalls, 1, message);
      assert.equal(reply.text, expected, "a reply that only echoes the decline is kept");
      assert.equal(chartOf(reply), undefined);
    }
    // Same declined turn, but the model invents a placement: the screen still replaces it, in feminine grammar.
    const guarded = await turn(f, FATIMA, "Fatima, bina birth chart calculate kiye mere career ke liye kya sujhav hai? Hinglish mein batayiye.");
    assert.equal(guarded.modelCalls, 1);
    assert.doesNotMatch(guarded.text, /Guru 10th house/u);
    assert.match(guarded.text, UNAVAILABLE);
    assert.match(guarded.text, /samjha sakti hoon/u);
    assert.doesNotMatch(guarded.text, /sakta hoon/u);
    // The explicit North Node interpretation still works afterwards.
    const again = await turn(f, FATIMA, "Explain my North Node in my natal chart.");
    assert.match(again.text, /North Node — \w+, house \d+/u);
    assert.equal(again.modelCalls, 0);
    noPrivateValuesToModel(f);
  });
});
