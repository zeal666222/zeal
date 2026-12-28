// Production regression (24 Dec, Arjun Mehta, Hinglish): with a verified, consented Kundali in the room, the seeker asked
// "KYA KYA HAI USME", "JO BHI HAI" and "MUJHE CAREER KE REALTED DEKHKE BATAO". The first two reached the model, which
// cannot see the chart and asked "D1 ya D9?" and "kis kshetra mein?"; the career question reached it too, its invented
// placement was withheld, and the seeker got "Yahan verified personal result available nahi hai."
// Root cause: chart routing read only "my/meri/mera" as personal ("mujhe" was missed), needed a chart word for a topic
// question, and ignored the reading already in the room; short "whatever" answers and pointers back ("usme") were not
// read against the latest exchange outside astrologer rooms; a Tarot spread lost its cards after one plain reply.
// The model is a scripted fixture (no inference): these tests pin routing, context, prompt rules and fallbacks.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom, interpretationIntent, classifyTarotIntent, resolveCommunication } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const ASTROLOGERS = consultants.filter(({ category }) => category === "ASTROLOGER").map(({ id }) => id);
const TAROT = consultants.filter(({ category }) => category === "TAROT").map(({ id }) => id);
const OTHERS = consultants.filter(({ category }) => category !== "ASTROLOGER" && category !== "TAROT").map(({ id }) => id);
const ARJUN = "ai-astro-arjun";
const PRIVATE = ["2000-08-15", "15 August 2000", "10:30", "Delhi", "Rahul Fictional", "28.61", "77.20"];
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const SCREENSHOT = ["Meri kundali dekho", "KYA KYA HAI USME", "JO BHI HAI", "MUJHE CAREER KE REALTED DEKHKE BATAO"];
const CLARIFY = "Theek hai. Aap kis vishesh kshetra ke baare mein jaanna chahte hain, jaise ki career, relationship, ya kuch aur?";
const INVENTED = "Aapki kundali mein Shani dasham bhav mein hai, isliye career mein mehnat se safalta milegi.";
// Owner review 28 Dec 2026: normal answers are plain; details on request. The chart terms a normal answer leaves out.
const PLAIN_JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|asta|ka malik|ruler of|rules your|Chart details)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}|विंशोत्तरी|दशा|लग्न|शनि|बुध|का मालिक/iu;
const questions = (text) => (text.match(/\?/gu) ?? []).length;
const DEAD_END = /verified personal result available nahi|don’t have a verified personal result|सत्यापित व्यक्तिगत गणना उपलब्ध नहीं/u;

async function setup({ script, profile: saved = profile } = {}) {
  globalThis.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
    if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
    return new Response("unexpected", { status: 500 });
  };
  let n = 0;
  return fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: saved && { ...saved },
    binding: async (_model, params) => {
      const last = [...params.messages].reverse().find(({ role }) => role === "user")?.content.split("\n").at(-1) ?? "";
      return new Response(mockWire.reply(script?.(last) ?? `Synthetic consultant reply ${++n}.`)).body;
    } });
}
let tick = () => {};
// offline() restarts the fixture clock for every test, but the provider's token bucket is shared by the bundle: carry
// the clock forward past every earlier test so its buckets refill as they would in real time.
let elapsedTicks = 0;
const resume = (advance) => {
  for (let i = 0; i < elapsedTicks; i++) advance();
  tick = () => { elapsedTicks++; advance(); };
};
async function turn(f, id, message) {
  // Each turn is a minute apart, so the provider's per-minute token bucket never throttles this many rooms.
  tick(); await f.refreshAuth();
  const before = f.calls.length;
  const reply = await f.chat(id, message);
  assert.equal(reply.status, 200, message);
  return { ...reply, modelCalls: f.calls.length - before, call: f.calls[before] };
}
const chartOf = (reply) => reply.events.find(({ type }) => type === "kundali_chart");
const systemOf = (call) => call.messages.filter(({ role }) => role === "system").map(({ content }) => content).join("\n");
const noPrivateValuesToModel = (f) => {
  const sent = JSON.stringify(f.calls.map(({ messages }) => messages));
  for (const value of PRIVATE) assert.ok(!sent.includes(value), "private value reached the model: " + value);
};

test("the production Arjun conversation: every turn after the chart is read from the verified chart, never the model", async () => {
  await offline(async (advance) => {
    resume(advance);
    const f = await setup({ script: (last) => /career/iu.test(last) ? INVENTED : CLARIFY });
    const replies = [];
    for (const message of SCREENSHOT) replies.push(await turn(f, ARJUN, message));
    for (const [i, reply] of replies.entries()) {
      assert.ok(chartOf(reply), SCREENSHOT[i]);
      assert.equal(reply.modelCalls, 0, SCREENSHOT[i]);
      assert.doesNotMatch(reply.text, DEAD_END, SCREENSHOT[i]);
      assert.notEqual(reply.text, CLARIFY, SCREENSHOT[i]);
    }
    // "What's in it" after the overview lists every verified placement rather than repeating the two-line summary.
    assert.match(replies[1].text, /- Lagna — \w+\n(?:- (?:Sun|Moon|Mars|Mercury|Jupiter|Venus|Saturn|Rahu|Ketu) — \w+, house \d{1,2}\n?){9}/u);
    assert.ok(replies[1].text.length > replies[0].text.length);
    // The career question is answered as one short consultation from the saved chart, in everyday Hinglish: where the
    // career grows, a plain trend for the coming time with its caution, one step and at most one question.
    // Owner review 28 Dec 2026: normal answers are plain; details on request (was: D1/D10 "10th house ka malik" lines).
    assert.match(replies[3].text, /^\*\*Aapka chart\*\*\nAapki kundali ke hisaab se aapka career /u, replies[3].text);
    assert.match(replies[3].text, /lagbhag agla ek saal[^\n]+Uske baad[^\n]+Yeh ishaara hai, guarantee nahi\./u, replies[3].text);
    assert.match(replies[3].text, /chhota kadam:/u, replies[3].text);
    assert.doesNotMatch(replies[3].text, PLAIN_JARGON, replies[3].text);
    assert.ok(questions(replies[3].text) <= 1, replies[3].text);
    assert.doesNotMatch(replies[3].text, /Shani dasham bhav/u, "nothing the model invented");
    assert.equal(f.calls.length, 0);
    assert.equal(f.profile().revision, profile.revision, "the saved profile is read, never rewritten");
  });
});

test("all 12 astrologers: the same thread and a fresh career question read the consented chart", async () => {
  await offline(async (advance) => {
    resume(advance);
    for (const id of ASTROLOGERS) {
      const f = await setup({ script: (last) => /career/iu.test(last) ? INVENTED : CLARIFY });
      for (const message of SCREENSHOT) {
        const reply = await turn(f, id, message);
        assert.ok(chartOf(reply), `${id}: ${message}`);
        assert.equal(reply.modelCalls, 0, `${id}: ${message}`);
        assert.doesNotMatch(reply.text, DEAD_END, `${id}: ${message}`);
      }
      // Each in its own fresh room: once career has been read, more about it is conversation.
      for (const message of ["mera career kaisa rahega", "How is my career looking?"]) {
        const fresh = await setup({ script: () => INVENTED });
        const reply = await turn(fresh, id, message);
        assert.ok(chartOf(reply), `${id}: ${message}`);
        assert.doesNotMatch(reply.text, DEAD_END, `${id}: ${message}`);
        noPrivateValuesToModel(fresh);
      }
      noPrivateValuesToModel(f);
    }
  });
});

test("routing boundaries hold: advice, help, a topic already read, a decline, someone else and a missing profile", async () => {
  await offline(async (advance) => {
    resume(advance);
    const f = await setup();
    assert.ok(chartOf(await turn(f, ARJUN, "Meri kundali se career batao")));
    // Career was just read: more about it is conversation, not the same chart again.
    for (const message of ["tell me about career growth",
      "Hello Arjun, introduce yourself and tell me how you can help me with my career confusion."]) {
      const reply = await turn(f, ARJUN, message);
      assert.equal(chartOf(reply), undefined, message);
      assert.equal(reply.modelCalls, 1, message);
    }
    // Personal guidance after the reading is a short follow-up with a new chart fact, never the blind model (owner
    // decision, 28 Dec 2026).
    const guidance = await turn(f, ARJUN, "give me career guidance");
    assert.equal(guidance.modelCalls, 0);
    assert.match(guidance.text, /^\*\*Your chart\*\*\nOne new thing beyond the reading above: /u);
    // A decline or someone else's chart is never read from the seeker's chart.
    for (const message of ["Kundali mat dekho, bas mera career kaisa rahega batao", "meri behen ka career kaisa rahega"]) {
      assert.equal(chartOf(await turn(f, ARJUN, message)), undefined, message);
    }
    // Without saved details, a fresh personal topic question never builds or claims a chart.
    const missing = await setup({ profile: { revision: 1, mirror_reconciled: 1, mirrored_revision: 1 } });
    const reply = await turn(missing, ARJUN, "mera career kaisa rahega");
    assert.equal(chartOf(reply), undefined);
    // In a fresh room with a saved chart, personal advice is answered from the chart (owner decision, 28 Dec 2026);
    // a voiced worry stays conversation.
    const fresh = await setup();
    const advice = await turn(fresh, ARJUN, "Suggest a good career for me");
    assert.equal(advice.modelCalls, 0);
    assert.match(advice.text, /^\*\*Your chart\*\*\nFocus on work that uses /u);
    const worry = await turn(fresh, ARJUN, "Mujhe career mein stress hai");
    assert.equal(chartOf(worry), undefined);
    assert.equal(worry.modelCalls, 1);
    noPrivateValuesToModel(f);
    noPrivateValuesToModel(fresh);
  });
});

test("intent: Hinglish personal forms, spelling slips and back-references with a reading in the room", () => {
  const previous = { division: 1, topic: "overview", planets: [], degrees: false, tools: ["d1"] };
  for (const text of ["MUJHE CAREER KE REALTED DEKHKE BATAO", "mujhe carrer ke baare mein batao", "career kaisa rahega", "career?",
    "mere career ke baare mein batao", "how is my career looking", "humein paise ke baare mein batao"]) {
    const result = interpretationIntent(text, previous, true, false);
    assert.equal(result?.kind, "interpret", text);
    assert.ok(result.intent.tools.includes("d1"), text);
  }
  for (const text of ["KYA KYA HAI USME", "JO BHI HAI", "sab kuch batao", "everything"]) {
    const result = interpretationIntent(text, previous, true, false);
    assert.equal(result?.kind, "interpret", text);
    assert.equal(result.intent.planets.length, 9, text);
  }
  // No reading and no verified chart: unchanged.
  for (const text of ["JO BHI HAI", "career kaisa rahega", "give me career guidance"]) {
    assert.equal(interpretationIntent(text, undefined, true, false), null, text);
  }
  // A verified chart but no reading yet: a personal topic question with a reading verb or question form reads it.
  assert.equal(interpretationIntent("mera career kaisa rahega", undefined, true, false, true)?.kind, "interpret");
  // Personal advice reads the ready chart too (owner decision, 28 Dec 2026); without a ready chart it stays conversation.
  assert.equal(interpretationIntent("Suggest a good career for me", undefined, true, false, true)?.intent?.focus, true);
  assert.equal(interpretationIntent("Suggest a good career for me", undefined, true, false, false), null);
  assert.equal(interpretationIntent("meri behen ka career kaisa rahega", previous, true, false, true), null);
});

test("an invented placement in a chart-ready room points to the reading that answers it, never a dead end", async () => {
  await offline(async (advance) => {
    resume(advance);
    // A voiced worry reaches the model, which invents a placement; the reply names the request that reads the chart.
    const f = await setup({ script: () => INVENTED });
    const guarded = await turn(f, ARJUN, "Mujhe career mein stress hai");
    assert.equal(guarded.modelCalls, 1);
    assert.doesNotMatch(guarded.text, /Shani dasham bhav/u);
    assert.doesNotMatch(guarded.text, DEAD_END);
    assert.match(guarded.text, /Saved birth details se reading ke liye likhiye “Meri kundali se career batao”/u);
    // The suggested request itself reads the chart.
    assert.ok(chartOf(await turn(f, ARJUN, "Meri kundali se career batao")));
    // After a reading, the same decision is answered against it locally (25 Dec): the reading's main link, no verdict,
    // and what to weigh; the model, which never sees the chart, is not asked.
    const after = await turn(f, ARJUN, "Mujhe naukri badalni chahiye ya nahi?");
    assert.equal(after.modelCalls, 0);
    // Owner review 28 Dec 2026: normal answers are plain; details on request (was: "10th house (career ka ghar) ka malik").
    assert.match(after.text, /^\*\*Aapka chart\*\*\nNaukri badalne ke faisle par: Aapki kundali kaam ko .+ se jodti hai\./u);
    assert.doesNotMatch(after.text, PLAIN_JARGON, after.text);
    assert.ok(questions(after.text) <= 1, after.text);
    assert.match(after.text, /Kundali yeh faisla aapke liye nahi le sakti, aur badlav ka nateeja kya hoga ya kab karna chahiye, yeh yahan nahi bataya jayega\./u);
    // The three points stay a numbered list, one per line, as the decision builder writes them.
    assert.match(after.text, /Faisle se pehle teen baatein toliye:\n1\. Likhiye ki [^\n]+\n2\. Naya offer [^\n]+\n3\. Us kaam ko /u, after.text);
    // English, Hindi and Western rooms.
    const en = await setup({ script: () => "Your chart shows Saturn in the 10th house, so your career will grow slowly." });
    assert.match((await turn(en, "ai-astro-emma", "I'm stressed about my job.")).text,
      /^I won’t state chart placements from guesswork, but your verified chart can answer this\. Ask “What does my chart say about my career\?”/u);
    const hi = await setup({ script: () => "आपकी कुंडली में शनि दसवें भाव में है।" });
    assert.match((await turn(hi, ARJUN, "मुझे नौकरी को लेकर चिंता है।")).text, /सेव की हुई जन्म जानकारी से रीडिंग के लिए लिखिए “मेरी कुंडली से करियर बताइए”/u);
    // A decline, a concept question and a calculation the tools lack keep the general limit.
    const general = await setup({ script: () => "Your composite Sun is in Libra, so your bond is balanced." });
    assert.match((await turn(general, "ai-astro-ananya", "What is my compatibility with my partner?")).text,
      /don’t have a verified personal result/u);
    noPrivateValuesToModel(f);
  });
});

test("all 44 consultants: short 'whatever' turns and pointers back are read against the latest exchange", async () => {
  await offline(async (advance) => {
    resume(advance);
    for (const id of [...TAROT, ...OTHERS]) {
      const f = await setup({ script: (last) => /jo bhi|usme/iu.test(last) ? CLARIFY : "Ek practical kadam: is hafte apni do strongest skills likhiye." });
      const opener = TAROT.includes(id) ? "career ke liye ek card nikalo" : "mujhe career mein confusion hai, kya karun";
      await turn(f, id, opener);
      for (const message of ["KYA KYA HAI USME", "JO BHI HAI"]) {
        const reply = await turn(f, id, message);
        assert.equal(reply.modelCalls, 1, `${id}: ${message}`);
        const system = systemOf(reply.call);
        assert.match(system, /never with only a clarifying question|not a clarifying question/u, `${id}: answer first`);
        if (message === "JO BHI HAI") {
          assert.match(system, /The seeker left the choice to you: pick the most relevant point from the latest exchange and answer it fully now/u, id);
          // The model repeated its question: the reply is a short offer in the seeker's language, never the old oracle
          // template that quoted their words back in English.
          assert.equal(reply.text, TAROT.includes(id)
            ? "Is spread mein kaunsi tasveer ya position dhyan kheenchti hai? Use apne kisi practical choice se jodkar dekhein."
            : "Yeh maine upar bataya hai. Kisi ek hisse ko aur detail mein dekhein?", id);
        }
        assert.doesNotMatch(reply.text, /I’m responding to your question|Question focus/u, `${id}: ${message}`);
      }
    }
  });
});

test("Tarot: the drawn cards stay in context for follow-ups after the spread; a new draw request still draws", async () => {
  await offline(async (advance) => {
    resume(advance);
    for (const id of TAROT) {
      const f = await setup();
      const draw = await turn(f, id, "career ke liye ek card nikalo");
      const spread = draw.events.find(({ type }) => type === "tarot_spread");
      assert.ok(spread, id);
      const names = f.history.filter(({ type }) => type === "tarot_spread")
        .flatMap(({ content }) => JSON.parse(/^<!--tarot:(.*?)-->/su.exec(content)[1]).cards.map(({ name }) => name));
      assert.ok(names.length, id);
      for (const message of ["KYA KYA HAI USME", "JO BHI HAI", "MUJHE CAREER KE REALTED DEKHKE BATAO"]) {
        const reply = await turn(f, id, message);
        assert.equal(reply.modelCalls, 1, `${id}: ${message}`);
        assert.ok(names.some((name) => JSON.stringify(reply.call.messages).includes(name)), `${id}: ${message} keeps the cards`);
        assert.equal(reply.events.find(({ type }) => type === "tarot_spread"), undefined, `${id}: ${message} draws nothing new`);
      }
      assert.ok((await turn(f, id, "ek aur card nikalo")).events.find(({ type }) => type === "tarot_spread"), id);
    }
  });
  for (const text of ["KYA KYA HAI USME", "JO BHI HAI", "MUJHE CAREER KE REALTED DEKHKE BATAO"]) {
    assert.equal(classifyTarotIntent(text, true, true), "follow-up", text);
    assert.equal(classifyTarotIntent(text, false, true), "none", text);
  }
});

test("all 12 astrologers: repeated open follow-ups move the reading forward and never repeat a reply", async () => {
  await offline(async (advance) => {
    resume(advance);
    for (const id of ASTROLOGERS) {
      const f = await setup();
      const replies = [];
      for (const message of ["Meri kundali dekho", "KYA KYA HAI USME", "JO BHI HAI", "MUJHE CAREER KE REALTED DEKHKE BATAO",
        "aur batao", "JO BHI HAI", "aur batao", "aur batao"]) replies.push({ message, ...(await turn(f, id, message)) });
      for (const [i, reply] of replies.entries()) {
        assert.doesNotMatch(reply.text, DEAD_END, `${id}: ${reply.message}`);
        if (i) assert.notEqual(reply.text, replies[i - 1].text, `${id}: "${reply.message}" repeats the previous reply`);
      }
      // overview → every placement → life areas → career (D10) → career in detail → remaining areas → D9 (Vedic)
      // → conversation.
      assert.ok(chartOf(replies[2]) && /House 10 [\s\S]*House 7 [\s\S]*House 2 /u.test(replies[2].text), `${id}: life areas`);
      assert.ok(chartOf(replies[3]), `${id}: career`);
      assert.ok(chartOf(replies[4]) && /\*\*Aapka career — detail mein · /u.test(replies[4].text), `${id}: career in detail`);
      const texts = replies.filter((reply) => chartOf(reply)).map(({ text }) => text);
      assert.equal(new Set(texts).size, texts.length, `${id}: every chart reply is new`);
      assert.equal(chartOf(replies.at(-1)), undefined, `${id}: after everything was shown the conversation continues`);
      assert.equal(replies.at(-1).modelCalls, 1, id);
      noPrivateValuesToModel(f);
    }
  });
});

// Natural multi-turn conversations, one per category. The scripted model gives a distinct reply per turn, so a repeat
// or a canned reply can only come from the app. Each turn checks context retention (the previous exchange reaches the
// model), the reply language rule, the answer-first rule, and that no fallback, template or repetition replaces it.
const CONVERSATIONS = [
  ["ai-numero-lakshmi", ["Life path number kaise nikalte hain?", "aur iska career se kya connection hai?", "jo bhi hai batao", "thanks, ek practical tip do"]],
  ["ai-palm-tara", ["Palm reading mein heart line kya batati hai?", "aur head line?", "dono mein kya fark hai?", "jo bhi hai"]],
  ["ai-psych-neha", ["Mujhe kaam pe bahut stress ho raha hai", "haan, deadlines ki wajah se", "kya karun?", "aur batao"]],
  ["ai-vastu-karan", ["Ghar mein study table kis disha mein rakhein?", "aur bedroom ke liye?", "jo bhi hai", "thanks"]],
  ["ai-reiki-elena", ["Reiki kya hota hai?", "kya isse neend mein madad milti hai?", "aur batao", "ok"]],
  ["ai-healer-arvind", ["Ayurveda mein dinacharya kya hai?", "subah ke liye kya karun?", "usme sabse zaroori kya hai?", "aur batao"]],
  ["ai-tarot-pooja", ["career ke liye ek card nikalo", "isme career ke liye kya hai?", "aur batao", "jo bhi hai"]],
  ["ai-astro-kenji", ["What is a rising sign?", "and the moon sign?", "how do they differ?", "tell me more"]],
];
test("natural multi-turn conversations in every category keep context, language and new answers", async () => {
  await offline(async (advance) => {
    resume(advance);
    for (const [id, messages] of CONVERSATIONS) {
      let n = 0;
      const f = await setup({ script: () => `Distinct helpful reply ${++n} for ${id}.` });
      const english = /^[A-Za-z ?.,]+$/u.test(messages[0]) && !/\b(?:kya|hai|karun|batao)\b/iu.test(messages.join(" "));
      let previous;
      for (const message of messages) {
        const reply = await turn(f, id, message);
        assert.doesNotMatch(reply.text, /Question focus|I’m responding to your question|can’t safely provide|surakshit jawaab dena mumkin nahi|safe jawab dena mumkin nahi|verified personal result available nahi/u,
          `${id}: ${message} → ${reply.text.slice(0, 120)}`);
        if (previous) assert.notEqual(reply.text, previous.text, `${id}: "${message}" repeats the previous reply`);
        if (reply.modelCalls) {
          const system = systemOf(reply.call);
          assert.match(system, /never with only a clarifying question|not a clarifying question/u, `${id}: answer first`);
          assert.match(system, english ? /Use plain, everyday English, not stock phrases\./u : /Roman-script Hindi|Hindi using Latin letters/u, `${id}: ${message} language`);
          if (previous) {
            const sent = JSON.stringify(reply.call.messages);
            assert.ok(sent.includes(previous.message.replace(/[?]/gu, "")) || sent.includes(previous.message), `${id}: "${message}" keeps the previous question`);
            if (previous.modelCalls) assert.ok(sent.includes(previous.text), `${id}: "${message}" keeps the previous answer`);
          }
        }
        previous = { ...reply, message };
      }
    }
  });
});

test("language: a Hinglish conversation stays Hinglish through mixed turns and acknowledgements", () => {
  const room = ["Life path number kaise nikalte hain?", "aur iska career se kya connection hai?"];
  for (const text of ["thanks, ek practical tip do", "thanks", "ok thanks", "haan, deadlines ki wajah se"]) {
    assert.match(resolveCommunication(text, room).language, /^(?:hinglish|roman-hi)$/u, text);
  }
  // English rooms and explicit English requests are unchanged.
  const english = ["What is a rising sign?", "and the moon sign?"];
  for (const text of ["thanks", "give me one practical tip", "Thanks Ananya ji, one more question"]) {
    assert.equal(resolveCommunication(text, english).language, "en", text);
  }
  assert.equal(resolveCommunication("Please reply in English: ek tip do", room).language, "en");
});
