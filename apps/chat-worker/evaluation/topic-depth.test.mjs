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
// Owner review 28 Dec 2026: normal answers are plain; details on request. A plain answer's caution line ("not a
// guarantee", "guarantee nahi") is not a forecast; a promised guarantee still is.
const FORECAST = /\b(?:will (?:get|become|succeed)|(?<!not a |no )guarantee(?! nahi)|in 20\d\d|zaroor milegi|pakka)\b/iu;
// The chart terms a plain answer leaves to "chart details".
const JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|ka malik|ruler of|rules your|Chart details|Method)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}/iu;
const questions = (text) => (text.match(/\?/gu) ?? []).length;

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
  for (const text of ["Jo bhi hai, detail mein batao", "jo bhi hai detail me batao", "Jo bhi hai, full detail mein batao please", "sab kuch vistar se batao", "जो भी है, विस्तार से बताइए"]) {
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
  // With no reading yet, a ready chart answers it too (owner decision, 28 Dec 2026); with no chart ready it stays conversation.
  assert.equal(intent("Mujhe naukri badalni chahiye ya nahi?", undefined)?.intent.stage, "decision");
  assert.equal(interpretationIntent("Mujhe naukri badalni chahiye ya nahi?", undefined, true, false, false), null);
  for (const text of ["Should I change my job?", "should i switch my job", "Should I switch jobs?", "should I change jobs", "kya mujhe naukri chhod deni chahiye", "क्या मुझे नौकरी बदलनी चाहिए?"]) {
    assert.equal(intent(text, career)?.intent.stage, "decision", text);
  }
  // Guidance about the topic is not a decision to change it.
  assert.notEqual(intent("Mujhe career ke liye kya karna chahiye?", career)?.intent?.stage, "decision");
  // Boundaries kept: advice, help, someone else, a decline, timing, remedies and a named field.
  assert.equal(intent("tell me about career growth", career), null);
  assert.equal(intent("Without repeating my birth details, tell me about career growth.", career), null);
  // Personal guidance after the reading adds a new chart fact (owner decision, 28 Dec 2026).
  assert.equal(intent("give me career guidance", career)?.intent?.guidance, 1);
  assert.equal(intent("meri behen ka career kaisa rahega", career), null);
  assert.equal(intent("Kundali mat dekho, bas mera career kaisa rahega batao", career), null);
  assert.notEqual(intent("career ke liye upay batao", career)?.intent?.stage, "deep");
  assert.equal(intent("mera career kab achha hoga", career)?.kind, "unsupported");
  assert.notEqual(intent("mera software engineering mein career kaisa rahega", career)?.intent?.stage, "deep");
});

test("intent: plural and misspelt career words are the career topic", () => {
  const overview = { division: 1, topic: "overview", planets: [], degrees: false, tools: ["d1"] };
  const career = { division: 1, topic: "career", planets: [], degrees: false, tools: ["d10", "d1"] };
  const intent = (text, previous) => interpretationIntent(text, previous, true, false, true);
  // A fresh chart-ready room and after an overview: a career reading (D10 and D1).
  for (const text of ["meri jobs kaisi rahengi", "Mujhe jobs ke related dhek ke batao", "how are my careers looking"]) {
    assert.equal(intent(text, undefined)?.intent?.topic, "career", text);
    assert.deepEqual(intent(text, overview)?.intent?.tools, ["d10", "d1"], text);
  }
  // After the career reading: the detail; a switch is the decision.
  assert.equal(intent("Mujhe jobs ke related dhek ke batao", career)?.intent.stage, "deep");
  assert.equal(intent("Should I switch jobs?", career)?.intent.stage, "decision");
  assert.equal(intent("jobs vs business, my chart kya kehta hai?", overview)?.intent?.comparison, "job-vs-business");
  // Someone else's jobs are still never read from the seeker's chart.
  assert.equal(intent("mere bhaiya ki jobs kaisi rahengi", career), null);
});

test("the live thread: every personal turn is read from the verified chart, deeper each time, never the model", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const replies = [];
    for (const message of ["Meri Kundali mein kya important hai?", "Jo bhi hai, detail mein batao",
      "Mujhe career ke related dhek ke batao", "Mujhe career ke related dhek ke batao", "Haan, detail mein batao",
      "mujhe naukri badalni chahiye?"]) {
      const reply = await turn(f, ARJUN, message);
      // The same question again, word for word: one brief line pointing to the answer above (26 Dec 2026 audit).
      if (replies.length === 3) {
        assert.match(reply.text, /^Yeh career ka sawaal aapne abhi upar pucha tha, aur jawab wahin hai\./u, reply.text);
        assert.equal(reply.modelCalls, 0);
        replies.push(reply);
        continue;
      }
      replies.push(reply);
      assert.ok(chartOf(reply), message);
      assert.equal(reply.modelCalls, 0, message);
      assert.doesNotMatch(reply.text, /shubh grah hai/u, message);
      assert.doesNotMatch(reply.text, FORECAST, message);
    }
    const [, everything, career, , detail, decision] = replies;
    assert.match(everything.text, /- Ketu — /u);
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The career answer is a short plain
    // reading with a plain timing trend; the D10 and D1 facts come with "detail mein batao".
    assert.match(career.text, /^\*\*Aapka chart\*\*\nAapki kundali ke hisaab se aapka career /u);
    assert.doesNotMatch(career.text, JARGON);
    assert.match(career.text, /lagbhag agla ek saal[\s\S]*Uske baad[\s\S]*Yeh ishaara hai, guarantee nahi\./u);
    assert.ok(questions(career.text) <= 1, career.text);
    // The detail cites the 10th house, its lord and dignity, the significators, aspects, the D10 and a synthesis.
    assert.match(detail.text, /\*\*Aapka career — detail mein · D1 · Rashi/u);
    assert.match(detail.text, /- House 10 \(kaam aur bahar ki zimmedariyan\): \w+; /u);
    assert.match(detail.text, /- Iska malik \w+: \w+(?:, [^,\n]+)?, house \d+ — /u);
    assert.match(detail.text, /- Is vishay se jude grah: Sun — /u);
    assert.match(detail.text, /poori nazar \(drishti\)/u);
    assert.match(detail.text, /\*\*D10 · Dashamsha[^\n]*\*\*\n- Lagna: \w+/u);
    assert.match(detail.text, /\*\*Sab saath mein dekhein to\*\*\n\w+, jo [^\n]+ se juda grah hai, house \d{1,2} mein hai/u);
    assert.match(detail.text, /inse koi nateeja ya tareekh tay nahi hoti\. Isse ek chhota kadam: /u);
    assert.match(decision.text, /Naukri badalne ke faisle par: Aapki kundali kaam ko /u);
    assert.doesNotMatch(decision.text, JARGON, "the decision answer is plain");
    assert.ok(questions(decision.text) <= 1, decision.text);
    // Every reply is new, and the notes said once in the room are not repeated.
    assert.equal(new Set(replies.map(({ text }) => text)).size, replies.length);
    const all = replies.map(({ text }) => text).join("\n");
    for (const note of ["Yeh aapke chart ki baat hai aur astrology ise aise padhti hai;", "Method: yeh verified Vedic"]) {
      assert.equal(all.split(note).length - 1, 1, note);
    }
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The plain career answer gives no dates,
    // so the dates note may not appear at all; it is never repeated.
    assert.ok(all.split("Yeh tareekhein chart ke calculation se hain, kisi nateeje ka vaada nahi.").length - 1 <= 1);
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
    assert.match(english.text, /\*\*Putting it together\*\*\n\w+, a planet linked with /u);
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
    assert.match(relationships.text, /- House 7 /u);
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
    assert.match(all.text, /Sun \([^)]+\), Mars \([^)]+\) aur Mercury \([^)]+\) ek hi house 11 mein hain, jo dosti aur milkar paane wale goals ka ghar hai\. Ek house mein hone ka matlab yeh nahi ki yeh degree mein bhi paas hain\./u);
    assert.doesNotMatch(all.text, / \/ /u);
    assert.doesNotMatch(all.text, /dono grah/u);
  });
});

test("the detail reading follows the language of the turn that asks for it, whatever the room started in", async () => {
  await offline(async (advance) => {
    tick = advance;
    const ENGLISH = /Putting it together|One small step|Planets linked with this|House 10 \(work|Your career in more detail/u;
    const HINGLISH = /Sab saath mein dekhein to|ek chhota kadam|Is vishay se jude grah|House 10 \(kaam|Aapka career — detail mein/u;
    const HINDI = /सब साथ में देखें तो|एक छोटा कदम|इस विषय से जुड़े ग्रह|घर 10 \(|आपका करियर — विस्तार से/u;
    for (const [first, detail, expected, others] of [
      ["What does my chart say about my career?", "Jo bhi hai, detail mein batao", HINGLISH, [ENGLISH, HINDI]],
      ["मेरी कुंडली से करियर बताइए", "Jo bhi hai, detail mein batao", HINGLISH, [ENGLISH, HINDI]],
      ["Mujhe career ke related dhek ke batao", "Jo bhi hai, full detail mein batao please", HINGLISH, [ENGLISH, HINDI]],
      ["Meri kundali se career batao", "जो भी है, विस्तार से बताइए", HINDI, [ENGLISH, HINGLISH]],
      ["What does my chart say about my career?", "मेरा करियर कैसा रहेगा", HINDI, [ENGLISH, HINGLISH]],
    ]) {
      const f = await setup();
      await turn(f, ARJUN, first);
      const reply = await turn(f, ARJUN, detail);
      assert.ok(chartOf(reply), detail);
      assert.equal(reply.modelCalls, 0, detail);
      // Every line of the reading, the summary and the practical step are in the asking turn's language.
      for (const marker of expected.source.split("|")) assert.match(reply.text, new RegExp(marker, "u"), `${first} → ${detail}: ${marker}`);
      for (const other of others) assert.doesNotMatch(reply.text, other, `${first} → ${detail}`);
    }
    // The deeper layer (the D1 10th lord's D10 house) is read in the asking turn's language.
    const hi = await setup();
    await turn(hi, ARJUN, "मेरी कुंडली से करियर बताइए");
    const hindi = await turn(hi, ARJUN, "मेरा करियर कैसा रहेगा");
    assert.match(hindi.text, /करियर चार्ट \(D10\) में \w+ \(D1 में 10वें घर का मालिक\) घर \d{1,2} /u);
    const hl = await setup();
    await turn(hl, ARJUN, "Meri kundali se career batao");
    assert.match((await turn(hl, ARJUN, "aur batao")).text, /Career chart \(D10\) mein \w+ \(D1 mein 10th house ka malik\) house \d{1,2} /u);
  });
});

test("\"jobs\" in a live room: the career reading, then the switch answered against it", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const reading = await turn(f, ARJUN, "Meri jobs kaisi rahengi, kundali dekh ke batao");
    assert.ok(chartOf(reading));
    assert.equal(reading.modelCalls, 0);
    // Owner review 28 Dec 2026: normal answers are plain; details on request.
    assert.match(reading.text, /^\*\*Aapka chart\*\*\nAapki kundali ke hisaab se aapka career /u);
    assert.doesNotMatch(reading.text, JARGON);
    assert.ok(questions(reading.text) <= 1, reading.text);
    const decision = await turn(f, ARJUN, "Should I switch jobs?");
    assert.equal(decision.modelCalls, 0);
    assert.match(decision.text, /On changing jobs: your chart links work with /u);
    assert.doesNotMatch(decision.text, JARGON, "the decision answer is plain");
    noPrivateValuesToModel(f);
  });
});
