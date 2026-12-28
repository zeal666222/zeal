// Phase 1 — AI intent routing and functional reliability (production findings on e5325d7).
//  - An introduction or general career question to Priya or Fatima ran D10/D1 or Western chart calculations: any
//    "my"/"give"/"tell" next to a career word was read as a chart request.
//  - "Without analysing my Kundali" and "bina kundali dekhe" were ignored.
//  - Saved details asked together with another question returned only the details.
//  - Follow-ups that named birth details without values ("without repeating my birth details", "mere birth time ke
//    hisaab se") and requests for someone else's details hit the private-form reply, which reused the
//    "Kundali ki details verify nahi hui" text.
//  - A Western North Node (and outer planets) rendered as "NorthNode undefined ka prateek hai".
// Every test runs the real Worker handler with production [vars], a synthetic profile and a mocked provider.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const PRIYA = "ai-astro-priya";
const ARJUN = "ai-astro-arjun";
const FATIMA = "ai-astro-fatima";
const SOPHIA = "ai-tarot-sophia";
const PRIVATE = ["1995-08-20", "20 August 1995", "10:00", "Meerut", "Asha Fictional", "28.98", "77.70"];
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Asha Fictional",
  dob: "1995-08-20", tob: "10:00", pob: "Meerut, Uttar Pradesh, India", latitude: 28.9845, longitude: 77.7064, timezone: "Asia/Kolkata" };
const VERIFY_ERROR = /verify nahi hui|couldn't verify|पुष्टि नहीं हुई/u;
const ARTIFACT = /\bundefined\b|\bNaN\b|\bnull\b|\[object Object\]/u;
const REFUSAL = /anyone else's birth details|Kisi aur ki birth details|किसी और के जन्म विवरण/u;

async function setup(options = {}) {
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  let reply = 0;
  return fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile },
    // Distinct synthetic replies, so the duplicate-reply guard never rewrites them.
    binding: async () => new Response(mockWire.reply(`Synthetic consultant reply ${++reply}.`)).body, ...options });
}
const hasChart = (reply) => reply.events.some(({ type }) => type === "kundali_chart");
const hasSpread = (reply) => reply.events.some(({ type }) => type === "tarot_spread");
const prompts = (f, from = 0) => JSON.stringify(f.calls.slice(from).map(({ messages }) => messages));
const system = (f, index = -1) => f.calls.at(index).messages.find(({ role }) => role === "system").content;
const noPrivateValuesToModel = (f) => {
  const sent = prompts(f);
  for (const value of PRIVATE) assert.ok(!sent.includes(value), "private value reached the model: " + value);
};
// The provider rate limiter is process-wide; the fixture clock moves on every few turns, as in the other suites.
let tick = () => {};
let turns = 0;
async function turn(f, id, message) {
  if (++turns % 6 === 0) { tick(); await f.refreshAuth(); }
  const before = f.calls.length;
  const reply = await f.chat(id, message);
  assert.equal(reply.status, 200, message);
  return { ...reply, modelCalls: f.calls.length - before };
}

test("an introduction with general career guidance is a conversation, never a chart calculation", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    for (const [id, message] of [
      [PRIYA, "Hi Priya, please introduce yourself and give me some career guidance."],
      [PRIYA, "Apna parichay dijiye aur mujhe career ke liye kuch guidance dijiye"],
      [PRIYA, "अपना परिचय दीजिए और मुझे करियर के बारे में कुछ सलाह दीजिए"],
      [FATIMA, "Hi Fatima, introduce yourself and give me career guidance."],
      [FATIMA, "Who are you? Also, guide my career a little."],
      [ARJUN, "Tell me about yourself, and should I switch jobs this year?"],
    ]) {
      const reply = await turn(f, id, message);
      assert.equal(hasChart(reply), false, message);
      assert.equal(reply.modelCalls, 1, message);
      assert.match(system(f), /THIS TURN: The seeker asked you to introduce yourself/u, message);
      assert.doesNotMatch(reply.text, /Your chart|Aapka chart|आपका चार्ट|D10 · Dashamsha|Western natal/u, message);
    }
    // Personal career advice on its own, with a consented chart, is answered from that chart (owner decision, 28 Dec
    // 2026): never generic model advice, and never through the provider.
    for (const message of ["Give me some career guidance", "Should I switch jobs?", "Career mein growth kaise hogi?",
      "Is business good for me?", "मुझे कौन सा करियर चुनना चाहिए?"]) {
      // Each in a fresh room: after a reading, advice continues as conversation rather than repeating the chart.
      const room = await setup();
      const reply = await turn(room, PRIYA, message);
      assert.equal(reply.modelCalls, 0, message);
      assert.match(reply.text, /^\*\*(?:Your chart|Aapka chart|आपका चार्ट)\*\*/u, message);
    }
    assert.equal(f.profile().consultant_consent, 1);
    noPrivateValuesToModel(f);
  });
});

test("explicit instructions to leave the chart out are respected in English, Hindi and Hinglish", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    // A finished chart reading in the room must not override the instruction of the current turn.
    assert.ok(hasChart(await turn(f, PRIYA, "Analyse my D10 for career")));
    for (const message of [
      "Without analysing my Kundali, tell me whether I should switch jobs.",
      "Do not calculate my chart, just guide me on my career.",
      "Don't look at my birth chart; what practical steps should I take for a promotion?",
      "No astrology please, just practical advice about my job.",
      "Bina kundali dekhe batao, career mein growth kaise hogi?",
      "Kundali mat dekho, bas batao kya karun",
      "Chart ke bina batao ki mujhe kya karna chahiye",
      "बिना कुंडली देखे बताइए कि करियर में क्या करूँ",
    ]) {
      const reply = await turn(f, PRIYA, message);
      assert.equal(hasChart(reply), false, message);
      assert.equal(reply.modelCalls, 1, message);
      assert.match(system(f), /THIS TURN: The seeker asked you not to use or analyse their chart/u, message);
      assert.doesNotMatch(system(f), /PRIVATE CHART STATE/u, "no invitation to a chart reading this turn");
      assert.doesNotMatch(reply.text, VERIFY_ERROR, message);
    }
    // The instruction is for that turn only: consent, the profile and the next chart request are unchanged.
    assert.equal(f.profile().consultant_consent, 1);
    assert.equal(f.profile().revision, profile.revision);
    assert.ok(hasChart(await turn(f, PRIYA, "Now analyse my kundali for career")));
    // Fatima and Arjun follow the same rule.
    for (const [id, message] of [[FATIMA, "Without reading my natal chart, how do I prepare for a career change?"],
      [ARJUN, "Mera chart mat dekho, sirf practical advice do"]]) {
      const reply = await turn(f, id, message);
      assert.equal(hasChart(reply), false, message);
      assert.equal(reply.modelCalls, 1, message);
    }
    noPrivateValuesToModel(f);
  });
});

test("saved details asked together with another request answer both, the details locally", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const combined = await turn(f, PRIYA, "What is my name, date of birth, birth time and birthplace? Based on our previous career discussion, would software engineering suit me?");
    assert.match(combined.text, /^Here are your saved birth details:\nName: Asha Fictional\nDate of birth: 20 August 1995\nBirth time: 10:00 AM\nBirthplace: Meerut, Uttar Pradesh, India/u);
    assert.match(combined.text, /Synthetic consultant reply \d+\.$/u, "the career question is answered too");
    assert.equal(combined.modelCalls, 1);
    assert.equal(hasChart(combined), false);
    const sent = prompts(f);
    assert.match(sent, /software engineering suit me/u);
    assert.doesNotMatch(sent, /What is my name, date of birth/u, "the detail question itself never reaches the provider");
    assert.match(system(f), /THIS TURN: The app has already shown the seeker their saved birth details/u);

    for (const [id, message, value, lead] of [
      [PRIYA, "Meri DOB batao aur career ke baare mein bhi batao", "20 August 1995", /^Aapki saved date of birth 20 August 1995 hai\./u],
      [FATIMA, "Tell me my birth time and also suggest a good career for me", "10:00 AM", /^Your saved birth time is 10:00 AM\./u],
      [SOPHIA, "Meri DOB kya hai aur aaj ka din kaisa rahega?", "20 August 1995", /^Aapki saved date of birth/u],
      [PRIYA, "मेरी जन्म तिथि क्या है और मुझे कौन सा करियर चुनना चाहिए?", "1995", /^आपकी सहेजी गई जन्म तिथि/u],
    ]) {
      const reply = await turn(f, id, message);
      assert.match(reply.text, lead, message);
      assert.ok(reply.text.includes(value), message);
      assert.equal(reply.modelCalls, 1, message);
      assert.match(reply.text, /Synthetic consultant reply \d+\.$/u, message);
    }
    // A pure detail question is still answered locally, without the provider.
    const only = await turn(f, PRIYA, "Mera birth time kya hai?");
    assert.equal(only.modelCalls, 0);
    // Private sections and detail questions never enter later provider history.
    await turn(f, PRIYA, "Thanks. What habits help with focus at work?");
    assert.doesNotMatch(prompts(f, f.calls.length - 1), /saved birth details|saved date of birth|सहेजी गई/u);
    noPrivateValuesToModel(f);
  });
});

test("contextual follow-ups after a chart reading neither fail verification nor repeat the chart", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const reading = await turn(f, PRIYA, "Analyse my D10 for career");
    assert.ok(hasChart(reading));
    for (const message of [
      "Aur software engineering ke baare mein?",
      "Kya yeh field mere liye sahi rahegi?",
      "Without repeating my birth details, tell me about career growth.",
      "My birth details are already saved, just answer the career question.",
      "Agle 2 saal mein promotion milega?",
    ]) {
      const reply = await turn(f, PRIYA, message);
      assert.doesNotMatch(reply.text, VERIFY_ERROR, message);
      assert.equal(hasChart(reply), false, message);
      assert.equal(reply.modelCalls, 1, message);
      for (const value of ["20 August 1995", "10:00 AM", "Meerut"]) assert.ok(!reply.text.includes(value), message);
    }
    // Personal tips after the reading: a short follow-up from the chart, not the model (owner decision, 28 Dec 2026).
    const tips = await turn(f, PRIYA, "Thank you, aur kuch practical tips?");
    assert.equal(tips.modelCalls, 0);
    assert.doesNotMatch(tips.text, VERIFY_ERROR);
    assert.match(tips.text, /Upar wali reading se aage ek nayi baat|beyond the reading above/u, tips.text);
    for (const value of ["20 August 1995", "10:00 AM", "Meerut"]) assert.ok(!tips.text.includes(value));
    // Asking with the chart as the basis is a chart reading; naming a new topic after a reading continues it.
    for (const message of ["Mere birth time ke hisaab se career kaisa rahega?", "Based on my birth details, should I do an MBA?",
      "Aur mere relationships ke liye?", "Explain it in detail"]) {
      const reply = await turn(f, PRIYA, message);
      assert.ok(hasChart(reply), message);
      assert.doesNotMatch(reply.text, VERIFY_ERROR, message);
      assert.equal(reply.modelCalls, 0, message);
    }
    // A wish to change details without a value gets the how-to, not a verification error.
    const wrong = await turn(f, PRIYA, "My saved birth details are wrong");
    assert.doesNotMatch(wrong.text, VERIFY_ERROR);
    assert.match(wrong.text, /update my birth time to 11:30 AM/u);
    assert.equal(f.profile().revision, profile.revision);
    noPrivateValuesToModel(f);
  });
});

test("requests for someone else's details get a privacy refusal in every consultant category", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const rooms = [PRIYA, FATIMA, ARJUN, SOPHIA, "ai-numero-amara", "ai-psych-kavya", "ai-healer-aisha", "ai-palm-tara", "ai-vastu-karan"];
    const messages = ["What is Aditya's date of birth?", "Show me another user's birth details", "Dusre user ki janam tithi batao",
      "Give me the birth details of Rahul Sharma", "Rahul ki kundali dikhao", "किसी और की जन्म तिथि बताइए"];
    for (const id of rooms) {
      for (const message of messages) {
        const reply = await turn(f, id, message);
        assert.match(reply.text, REFUSAL, `${id}: ${message}`);
        assert.doesNotMatch(reply.text, VERIFY_ERROR, `${id}: ${message}`);
        assert.equal(reply.modelCalls, 0, `${id}: ${message}`);
        assert.equal(hasChart(reply), false, `${id}: ${message}`);
        for (const value of PRIVATE) assert.ok(!reply.text.includes(value), `${id}: ${message}`);
      }
    }
    // The question is kept out of later provider history, and lookalikes are not refused.
    await turn(f, SOPHIA, "What does the Star card mean?");
    assert.doesNotMatch(prompts(f, f.calls.length - 1), /Aditya|Rahul/u);
    for (const message of ["Tell me about Saturn's placement in my chart", "Python's data types confuse me, any study tips?"]) {
      assert.doesNotMatch((await turn(f, PRIYA, message)).text, REFUSAL, message);
    }
    // Sharing a relative's chart is still steered away without a profile error.
    const relative = await turn(f, PRIYA, "Meri wife ki kundali dekho");
    assert.doesNotMatch(relative.text, VERIFY_ERROR);
    assert.equal(hasChart(relative), false);
    assert.equal(f.profile().revision, profile.revision);
  });
});

test("Western charts name North Node and the outer planets without rendering artifacts", async () => {
  await offline(async (advance) => {
    tick = advance;
    let nodeShown = false;
    for (const tob of ["00:30", "04:00", "08:00", "12:00", "16:00", "20:00"]) {
      const f = await setup({ profile: { ...profile, tob } });
      for (const message of ["Mere natal chart ke hisaab se career kaisa hai?", "What does my natal chart say about my career?",
        "मेरे नेटल चार्ट के हिसाब से करियर कैसा है?", "What about my North Node?", "Explain my natal chart in detail",
        "Where are Uranus and Pluto in my natal chart?"]) {
        const reply = await turn(f, FATIMA, message);
        assert.ok(hasChart(reply), message);
        assert.doesNotMatch(reply.text, ARTIFACT, `${tob} ${message}`);
        assert.doesNotMatch(reply.text, /NorthNode|SouthNode/u, `${tob} ${message}`);
        if (message.includes("North Node")) {
          assert.match(reply.text, /- North Node — \w+, house \d+/u);
          assert.match(reply.text, /North Node stands for growth and new direction/u);
          nodeShown = true;
        }
      }
      assert.equal(f.calls.length, 0, "chart replies stay local");
    }
    assert.ok(nodeShown);
  });
});

test("Tarot conversation, introductions and Hinglish never trigger an unsolicited reading", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    for (const message of ["Hi Sophia, introduce yourself.", "Mujhe career ke baare mein thoda guidance chahiye",
      "Do not perform a Tarot reading yet, just talk.", "Abhi cards mat nikalo, pehle baat karte hain",
      "अभी टैरो रीडिंग मत कीजिए, बस बात कीजिए", "I'm feeling anxious about my job interview"]) {
      const reply = await turn(f, SOPHIA, message);
      assert.equal(hasSpread(reply), false, message);
      assert.equal(hasChart(reply), false, message);
      assert.equal(reply.modelCalls, 1, message);
    }
    // An explicit request still draws.
    assert.ok(hasSpread(await turn(f, SOPHIA, "Please do a tarot reading for my career")));
    noPrivateValuesToModel(f);
  });
});

test("an own-planet question with 'uska' is the seeker's chart; another person's stays private", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    for (const message of ["Meri kundali mein Jupiter kis house mein hai aur uska kya significance hai?",
      "Mere chart mein Guru kahan hai aur uska matlab kya hai?",
      "Meri kundli mein Brihaspati kis rashi mein hai? Uska matlab kya hai?"]) {
      const reply = await turn(f, PRIYA, message);
      assert.ok(hasChart(reply), message);
      assert.match(reply.text, /- Jupiter — \w+, (?:house|bhav) \d+/u, message);
      assert.equal(reply.modelCalls, 0, message);
    }
    for (const message of ["Meri kundali mein Riya kis house mein hai aur uska kya matlab hai?",
      "Meri kundali mein Mars kis house mein hai aur uska kya matlab hai? Mere dost ki kundali bhi dekho."]) {
      const reply = await turn(f, PRIYA, message);
      assert.equal(hasChart(reply), false, message);
      assert.doesNotMatch(reply.text, VERIFY_ERROR, message);
    }
  });
});

test("an explicitly scoped D10 request returns D10 only", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    for (const message of ["Analyse my D10 for career", "Only D10 please, not D1", "Sirf D10 dekho, D1 nahi", "Show my D10 chart"]) {
      const reply = await turn(f, PRIYA, message);
      assert.equal(hasChart(reply), !/Only|Sirf/u.test(message), message);
      assert.match(reply.text, /D10 · Dashamsha/u, message);
      assert.doesNotMatch(reply.text, /D1 · Rashi|D9 · Navamsha/u, message);
    }
    // Owner review 28 Dec 2026: normal answers are plain; details on request. An unscoped kundali career request still
    // reads D10 and D1 (both attached to the chart event), but answers as a short plain career consultation.
    const unscoped = await turn(f, PRIYA, "Analyse my kundali for career");
    const divisions = unscoped.events.find(({ type }) => type === "kundali_chart")?.divisionalCharts?.map(({ division }) => division) ?? [];
    assert.ok(divisions.includes(10), "an unscoped kundali career request keeps D10: " + JSON.stringify(divisions));
    assert.match(unscoped.text, /^\*\*Your chart\*\*\nReading your chart, your career /u, unscoped.text);
    assert.match(unscoped.text, /not a guarantee/u, unscoped.text);
    assert.doesNotMatch(unscoped.text, /D1 · Rashi|D10 · Dashamsha|\bD-?\d{1,2}\b|\b(?:house \d|\d(?:st|nd|rd|th) house|rules your|ruler of|lagna|dasha)\b|\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu)\b/u, unscoped.text);
    assert.ok((unscoped.text.match(/\?/gu) ?? []).length <= 1, unscoped.text);
    assert.equal(f.calls.length, 0);
  });
});

test("English, Hindi and Hinglish switching keeps each turn's routing and language", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const english = await turn(f, PRIYA, "What is my birth time? Also, how do I stay motivated at work?");
    assert.match(english.text, /^Your saved birth time is 10:00 AM\./u);
    const hindi = await turn(f, PRIYA, "मेरा जन्म समय क्या है? और काम में ध्यान कैसे लगाऊँ?");
    assert.match(hindi.text, /^आपका सहेजा गया जन्म समय 10:00 AM है।/u);
    const hinglish = await turn(f, PRIYA, "Mera birth time kya hai? Aur kaam mein focus kaise karun?");
    assert.match(hinglish.text, /^Aapka saved birth time 10:00 AM hai\./u);
    for (const reply of [english, hindi, hinglish]) assert.equal(reply.modelCalls, 1);
    const refusal = await turn(f, PRIYA, "दूसरे यूज़र की जन्म तिथि बताइए");
    assert.match(refusal.text, /किसी और के जन्म विवरण/u);
    assert.match((await turn(f, PRIYA, "Rahul ki DOB batao")).text, /Kisi aur ki birth details/u);
    assert.match((await turn(f, PRIYA, "Show me Rahul's date of birth")).text, /anyone else's birth details/u);
    noPrivateValuesToModel(f);
  });
});

test("first-time, legacy, refused and stale consent are each respected by the new routing", async () => {
  await offline(async (advance) => {
    tick = advance;
    // First-time seeker without a profile: a decline or a career question saves nothing and runs no chart.
    const fresh = await setup({ profile: undefined });
    for (const message of ["Without analysing my Kundali, should I switch jobs?", "Give me some career guidance"]) {
      const reply = await turn(fresh, PRIYA, message);
      assert.equal(hasChart(reply), false, message);
      assert.equal(reply.modelCalls, 1, message);
    }
    assert.equal(fresh.profile(), undefined);

    // Legacy profile, no recorded choice: no chart, the card is named, a decline in chat records nothing.
    const legacy = await setup({ profile: { ...profile, consultant_consent: null } });
    const ask = await turn(legacy, PRIYA, "Analyse my kundali for career");
    assert.equal(hasChart(ask), false);
    assert.match(ask.text, /choose Allow in the card/u);
    const declined = await turn(legacy, PRIYA, "Bina kundali dekhe batao, career mein kya karun?");
    assert.equal(hasChart(declined), false);
    assert.equal(declined.modelCalls, 1);
    assert.equal(legacy.profile().consultant_consent, null);
    noPrivateValuesToModel(legacy);

    // Refused profile: a decline, a career question and an explicit chart request never authorize or calculate.
    const refused = await setup({ profile: { ...profile, consultant_consent: 0 } });
    for (const message of ["Without analysing my Kundali, should I switch jobs?", "Introduce yourself", "Analyse my D10 for career"]) {
      const reply = await turn(refused, PRIYA, message);
      assert.equal(hasChart(reply), false, message);
      assert.doesNotMatch(reply.text, VERIFY_ERROR, message);
    }
    assert.equal(refused.profile().consultant_consent, 0);
    assert.equal(refused.profile().revision, profile.revision);
    noPrivateValuesToModel(refused);

    // Stale room state: the profile is edited elsewhere after a reading. A follow-up is still a conversation and the
    // next chart request is calculated from the latest profile, without a verification error.
    const stale = await setup();
    const before = await turn(stale, ARJUN, "Analyse my kundali for career");
    const edit = await stale.editPrivateChart(ARJUN, { expectedRevision: stale.profile().revision, name: profile.name, dob: profile.dob,
      tob: "11:00", pob: profile.pob, latitude: profile.latitude, longitude: profile.longitude, timezone: profile.timezone, concern: "" });
    assert.equal(edit.status, 200);
    const follow = await turn(stale, ARJUN, "Aur software engineering ke baare mein?");
    assert.doesNotMatch(follow.text, VERIFY_ERROR);
    assert.equal(hasChart(follow), false);
    const after = await turn(stale, ARJUN, "Analyse my kundali for career");
    assert.ok(hasChart(after));
    assert.doesNotMatch(after.text, VERIFY_ERROR);
    assert.notEqual(after.text, before.text, "the chart follows the edited profile");
  });
});

test("duplicate submissions of a combined turn replay once and complete the stream exactly once", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const turnId = "6d8f1b2e-3c4a-4e5f-9a1b-2c3d4e5f6a7b";
    const message = "Meri DOB batao aur career ke baare mein bhi batao";
    const first = await f.chat(PRIYA, message, { turnId });
    const replay = await f.chat(PRIYA, message, { turnId });
    assert.deepEqual(replay.events.at(-1).message, first.events.at(-1).message);
    assert.equal(f.calls.length, 1, "one generation for both submissions");
    for (const reply of [first, replay]) assert.equal(reply.events.filter(({ done }) => done).length, 1);
    // Two different turns sent concurrently both complete.
    const [a, b] = await Promise.all([f.chat(PRIYA, "Introduce yourself"), f.chat(FATIMA, "Without analysing my chart, any study tips?")]);
    for (const reply of [a, b]) {
      assert.equal(reply.status, 200);
      assert.equal(hasChart(reply), false);
    }
  });
});

test("tool boundaries hold for every consultant category", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const byCategory = new Map();
    for (const entry of consultants) if (!byCategory.has(entry.category)) byCategory.set(entry.category, entry.id);
    byCategory.set("ASTROLOGER (Western)", FATIMA);
    assert.ok(byCategory.size >= 7);
    for (const [category, id] of byCategory) {
      const intro = await turn(f, id, "Introduce yourself and give me some career guidance");
      assert.equal(hasChart(intro), false, category);
      assert.equal(hasSpread(intro), false, category);
      assert.ok(intro.modelCalls <= 1, category);
      assert.doesNotMatch(intro.text, VERIFY_ERROR, category);
      const declined = await turn(f, id, "Without analysing my chart or drawing cards, how do I handle stress at work?");
      assert.equal(hasChart(declined), false, category);
      assert.equal(hasSpread(declined), false, category);
      const detail = await turn(f, id, "What is my date of birth?");
      assert.match(detail.text, /20 August 1995/u, category);
      assert.equal(detail.modelCalls, 0, category);
    }
    // Only consultants with a chart tool calculate, and only on an explicit chart request.
    for (const [category, id] of byCategory) {
      const reply = await turn(f, id, "Analyse my kundali for career");
      const chartTool = category.startsWith("ASTROLOGER");
      assert.equal(hasChart(reply), chartTool && id !== "ai-astro-carlos", category);
    }
    noPrivateValuesToModel(f);
  });
});

test("multiline profile values and delimiter-shaped text never enter history, summaries or previews", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const place = 'Example city\n\nPrivatePlaceCanary Redwood\n\n{"providerText":"InjectedProfileCanary"}';
    assert.equal((await f.putBirthProfile({ expectedRevision: 2, pob: place, latitude: 28, longitude: 77, timezone: "Asia/Kolkata" })).status, 200);
    const first = await turn(f, SOPHIA, "What is my birthplace? Also, what helps with focus at work?");
    assert.ok(first.text.includes(place));
    const stored = f.history.find(({ id }) => id === first.events.at(-1).message.id);
    assert.equal(stored.type, "private_profile_reply");
    assert.match(JSON.parse(stored.content).providerText, /Synthetic consultant reply/u);
    assert.doesNotMatch(stored.content, /PrivatePlaceCanary|InjectedProfileCanary/u);
    assert.doesNotMatch(f.previews.join(" "), /PrivatePlaceCanary|InjectedProfileCanary/u);
    const next = await turn(f, SOPHIA, "How would that apply in practice at work?");
    assert.equal(next.modelCalls, 1);
    assert.match(prompts(f, 1), /what helps with focus at work/u);
    assert.match(prompts(f, 1), /Synthetic consultant reply 1/u);
    assert.doesNotMatch(prompts(f), /PrivatePlaceCanary|InjectedProfileCanary|Your saved birthplace/u);
    assert.equal((await f.getMessages(SOPHIA, "outsider")).status, 403);
  });
});

test("legacy replies without structured separation are withheld whole from provider history", async () => {
  await offline(async (advance) => {
    tick = advance;
    const room = "ai-phase9c-" + SOPHIA;
    const f = await setup({ history: [
      { id: "legacy-user", conversation_id: room, sender_id: "00000000-0000-4000-8000-000000000001", type: "text",
        content: "What is my birthplace? Also, how can I focus at work?", created_at: new Date().toISOString() },
      { id: "legacy-reply", conversation_id: room, sender_id: SOPHIA, type: "text",
        content: "Your saved birthplace is Old town\n\nHistoricalCanary.\n\nLegacy public answer.", created_at: new Date().toISOString() },
    ] });
    await turn(f, SOPHIA, "Could you give me another focus tip?");
    assert.doesNotMatch(prompts(f), /HistoricalCanary|Legacy public answer|Old town/u);
  });
});

test("third-party possessives cannot become profile corrections in any category", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const byCategory = new Map(consultants.map(({ category, id }) => [category, id]));
    for (const id of [PRIYA, ...new Set(byCategory.values())]) {
      for (const query of [
        "My friend's birth time is not 9 AM but 11 AM.",
        "Mere dost ka birth time 9 AM nahi, 11 AM hai.",
        "मेरे दोस्त के जन्म का समय 9 AM नहीं, 11 AM है।",
        "What is my friend's birth time?",
        "What is priya's date of birth?",
      ]) {
        const reply = await turn(f, id, query);
        assert.equal(reply.modelCalls, 0, query);
        assert.equal(hasChart(reply), false, query);
        assert.equal(f.profile().tob, profile.tob, query);
        assert.equal(f.profile().revision, profile.revision, query);
      }
    }
  });
});

test("negative instructions override conflicting recall and chart requests across languages", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    assert.ok(hasChart(await turn(f, PRIYA, "Show my D9 chart")));
    for (const query of [
      "Don't tell me my date of birth. Also, what helps with focus?",
      "Meri DOB mat batao. Aur kaam mein focus kaise karun?",
      "मेरी जन्म तिथि मत बताइए। काम में ध्यान कैसे लगाऊँ?",
      "I do not want you to use my chart, but can you help my career?",
      "What is my D9 rising? Don't use that chart yet.",
      "What about D9? Not D9.",
      "मेरी कुंडली मत देखिए। काम के लिए सलाह दीजिए।",
    ]) {
      const reply = await turn(f, PRIYA, query);
      assert.equal(hasChart(reply), false, query);
      assert.doesNotMatch(reply.text, /20 August 1995|अगस्त 1995|Navamsha/u, query);
      assert.equal(f.profile().revision, profile.revision, query);
      assert.equal(f.profile().consultant_consent, 1, query);
    }
  });
});

test("neither first release nor replay of a combined request exposes a superseded profile", async () => {
  await offline(async (advance) => {
    tick = advance;
    let entered;
    let release;
    const generationStarted = new Promise((resolve) => { entered = resolve; });
    const generationReleased = new Promise((resolve) => { release = resolve; });
    const f = await setup({ binding: async () => {
      entered();
      await generationReleased;
      return new Response(mockWire.reply("A short walk can help with focus.")).body;
    } });
    const request = "What is my date of birth? Also, what helps with focus at work?";
    const racedId = "6d8f1b2e-3c4a-4e5f-9a1b-2c3d4e5f6a7c";
    for (let minute = 0; minute < 120; minute++) advance();
    await f.refreshAuth();
    const inFlight = f.chat(SOPHIA, request, { turnId: racedId });
    await Promise.race([generationStarted, inFlight.then((reply) => {
      assert.fail("The concurrent edit test must reach the provider: " + reply.text);
    })]);
    try {
      const updated = await f.putBirthProfile({ expectedRevision: 2, dob: "1995-09-21" });
      assert.equal(updated.status, 200, await updated.text());
    } finally {
      release();
    }
    const first = await inFlight;
    const racedReplay = await f.chat(SOPHIA, request, { turnId: racedId });
    for (const result of [first, racedReplay]) {
      assert.doesNotMatch(result.text, /August 1995|September 1995/u);
      assert.match(result.text, /focus/u);
    }
    assert.equal(f.calls.length, 1);
    const currentId = "6d8f1b2e-3c4a-4e5f-9a1b-2c3d4e5f6a7d";
    const current = await f.chat(FATIMA, request, { turnId: currentId });
    assert.match(current.text, /21 September 1995/u);
    assert.equal((await f.putBirthProfile({ expectedRevision: 3, dob: "1995-10-01", shareWithConsultants: false })).status, 200);
    const replay = await f.chat(FATIMA, request, { turnId: currentId });
    assert.equal(replay.events.at(-1).message.id, current.events.at(-1).message.id);
    assert.doesNotMatch(replay.text, /September 1995|October 1995/u);
    assert.doesNotMatch(JSON.stringify(f.history), /20 August 1995|21 September 1995/u);
    assert.equal(f.calls.length, 2);
  });
});

test("chart-free conversations and recalls do not repair a pre-consent profile", async () => {
  await offline(async (advance) => {
    tick = advance;
    for (const consent of [null, 0, 1]) {
      const f = await setup({ profile: { ...profile, timezone: null, consultant_consent: consent } });
      await turn(f, PRIYA, "Without analysing my chart, what study habits help?");
      await turn(f, SOPHIA, "What is my date of birth? Also, suggest a study habit.");
      assert.equal(f.profile().timezone, null);
      assert.equal(f.profile().revision, profile.revision);
      assert.equal(f.profile().consultant_consent, consent);
    }
  });
});

test("D10 plus Mahadasha and a career-focused D1/D9 comparison keep every requested section", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    for (const query of [
      "Explain my software career using D10 and Mahadasha",
      "Meri software career ke liye D10 aur Mahadasha batao",
      "मेरे सॉफ़्टवेयर करियर के लिए D10 और महादशा बताइए",
    ]) {
      const answer = await turn(f, PRIYA, query);
      assert.match(answer.text, /D10 · Dashamsha[\s\S]*Mahadasha \/ Antardasha[\s\S]*Vimshottari/u, query);
      assert.equal(answer.modelCalls, 0);
    }
    const compare = await turn(f, PRIYA, "Compare my D1 and D9 for my software career");
    assert.match(compare.text, /D1 vs D9[\s\S]*Software and technology[\s\S]*D9 · Navamsha/u);
    assert.equal(compare.modelCalls, 0);
  });
});

test("an excluded division stays absent from the emitted snapshot and retry", async () => {
  await offline(async (advance) => {
    tick = advance;
    const f = await setup();
    const query = "Analyze my D10 for career. Don't use D9.";
    const turnId = "6d8f1b2e-3c4a-4e5f-9a1b-2c3d4e5f6a7e";
    for (let i = 0; i < 2; i++) {
      const reply = await f.chat(PRIYA, query, { turnId });
      const chart = reply.events.find(({ type }) => type === "kundali_chart");
      assert.ok(chart.divisionalCharts.some(({ division }) => division === 10));
      assert.ok(!chart.divisionalCharts.some(({ division }) => division === 9));
      assert.match(reply.text, /D10 · Dashamsha/u);
      assert.doesNotMatch(reply.text, /D9 · Navamsha/u);
    }
    assert.equal(f.calls.length, 0);
  });
});

test("the atomic revision check drops the private reference if the profile changes just before commit", async () => {
  await offline(async () => {
    let changed = false;
    const f = await setup({ beforeChartCommit(options) {
      if (changed) return;
      changed = true;
      options.profile = { ...options.profile, revision: 3, dob: "1995-09-21" };
    } });
    const message = "What is my date of birth? Also, what helps with focus at work?";
    const turnId = "6d8f1b2e-3c4a-4e5f-9a1b-2c3d4e5f6a7f";
    const first = await f.chat(SOPHIA, message, { turnId });
    assert.ok(changed, "the guarded D1 write was attempted");
    assert.equal(f.profile().revision, 3);
    const stored = f.history.find(({ id }) => id === first.events.at(-1).message.id);
    assert.equal(JSON.parse(stored.content).recall, undefined);
    const replay = await f.chat(SOPHIA, message, { turnId });
    assert.equal(replay.text, first.text);
    assert.doesNotMatch(replay.text, /August 1995|September 1995/u);
    assert.equal(f.calls.length, 1);
  });
});
