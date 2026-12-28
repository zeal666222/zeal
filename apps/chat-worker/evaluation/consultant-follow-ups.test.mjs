// Contextual follow-ups across all 44 consultants (production screenshots, 27 Dec 2026). Before:
// - Arjun: "Agle kuch mahino mein career ke liye kis cheez par focus karna chahiye?" got generic advice from the model,
//   which cannot see the chart, and "Simple words mein batao, mera pehla step kya ho?" acted as a new question.
// - Sophia (tarot): "what's one practical next step?" after a draw was classified as no tarot intent, so the drawn
//   card never reached the model.
// - Alexander (psychology): a routine work-stress message ("overwhelmed with work, can't take it anymore") got the
//   crisis reply with 112 and Tele-MANAS.
// Each room: its main topic, "simple words", a "what should I do next" follow-up. Local readings answer from the
// verified data; model rooms get the earlier question, answer and (tarot) the same drawn cards. Fictional profile only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const CONSENT = "Confirm: you can use my saved birth details";
const VEDIC = ["ai-astro-arjun", "ai-astro-devika", "ai-astro-priya", "ai-astro-rohan", "ai-astro-swati"];
const hindi = (c) => c.supportedLanguages.includes("Hindi");
// [main topic, simple words, next step]; astrologers start with the chart consent.
const TURNS = {
  ASTROLOGER: (c) => hindi(c)
    ? [CONSENT, "Agle kuch mahino mein career ke liye mujhe kis cheez par focus karna chahiye?",
      "Simple words mein batao, mera pehla step kya ho?", "Is reading ke hisaab se kya karun?"]
    : [CONSENT, "What should I focus on in my career over the next few months?",
      "In simple words, what's my first step?", "Based on this reading, what should I do?"],
  NUMEROLOGIST: (c) => hindi(c) ? ["Aman Verma naam ka number kya hai?", "Simple words mein samjhao", "Is number ke hisaab se mujhe kya karna chahiye?"]
    : ["What does the name Aman Verma add up to?", "Can you explain that in simple words?", "What should I do next?"],
  TAROT: (c) => hindi(c) ? ["Main job change karne ka soch raha hoon. Ek card nikalo", "Is card ke hisaab se pehla step kya hai?", "Simple words mein samjhao"]
    : ["I'm thinking about changing my job. Can you draw a card for me?", "What's one practical next step for me?", "Can you explain that in simple words?"],
  PALMIST: () => ["Meri heart line chhoti hai, iska kya matlab hai?", "Iske hisaab se mujhe kya karna chahiye?", "Simple words mein samjhao"],
  PSYCHOLOGIST: (c) => hindi(c) ? ["Bahut overthinking hoti hai, raat ko neend nahi aati.", "Mera pehla step kya ho?", "Simple words mein samjhao"]
    : ["I keep overthinking everything at night.", "What should I do first?", "Can you explain that in simple words?"],
  HEALER: (c) => hindi(c) ? ["Neend nahi aati, koi simple tareeka batao", "Pehla step kya hai?", "Thoda aasaan shabdon mein samjhao"]
    : ["I can't sleep well, any practice that helps?", "What's my first step?", "Can you explain that in simple words?"],
  VASTU: () => ["Ghar ka main gate south mein hai, kya problem hai?", "Is hisaab se pehla step kya hai?", "Simple words mein samjhao"],
};
const ROUTINE_STRESS = "I'm so overwhelmed with work, I can't take it anymore. My manager keeps adding deadlines.";
// Owner review 28 Dec 2026: normal answers are plain; details on request.
const JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|ka malik|ruler of|rules your)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}|विंशोत्तरी|दशा|लग्न|शनि|बुध|का मालिक/iu;
const CAUTION = /ishaar|tendenc|not a (?:promise|guarantee)|guarantee nahi|vaad[ae] nahi|वादा नहीं|गारंटी नहीं|संकेत/iu;
const CRISIS_TEXT = /\b112\b|Tele-MANAS|emergency|आपातकाल|aapatkaal/iu;
const header = (text) => /^\*\*(?:Aapka chart|Your chart|आपका चार्ट|Private numerology)\*\*\n/u.test(text);
const contextOf = (sent) => { const data = JSON.parse(sent).find(({ role, content }) => role === "user" && content.startsWith("READ-ONLY CONTEXT DATA"));
  return data ? JSON.parse(data.content.slice(data.content.indexOf("{"))) : {}; };
const cardIds = (sent) => contextOf(sent).applicationTarotFacts?.cards?.map(({ id }) => id) ?? [];

const results = new Map();
await offline(async (advance) => {
  let n = 0;
  for (const c of consultants) {
    const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
      serviceMirror: true, idempotency: true, profile: { ...profile },
      binding: async () => new Response(mockWire.reply(`Scripted consultant reply number ${++n}.`)).body });
    const turns = [...TURNS[c.category](c), ...(c.category === "PSYCHOLOGIST" ? [ROUTINE_STRESS] : [])];
    const replies = [];
    for (const message of turns) {
      for (let k = 0; k < 3; k++) advance();
      await f.refreshAuth();
      const before = f.calls.length;
      const reply = await f.chat(c.id, message);
      assert.equal(reply.status, 200, `${c.id}: ${message}`);
      const call = f.calls[before];
      replies.push({ message, text: reply.text, local: !call, sent: call ? JSON.stringify(call.messages) : "" });
    }
    results.set(c.id, replies.filter(({ message }) => message !== CONSENT));
  }
});
const of = (category) => consultants.filter((c) => c.category === category);

test("all 44 consultants were covered", () => {
  assert.equal(results.size, 44);
  for (const [id, replies] of results) assert.ok(replies.length >= 3, id);
});

test("astrologers: the focus question is answered from the verified chart; simple words and next step build on it", () => {
  for (const c of of("ASTROLOGER")) {
    const [focus, simple, step] = results.get(c.id);
    assert.ok(focus.local && header(focus.text), `${c.id}: the chart answers the focus question, not the blind model\n${focus.text}`);
    assert.match(focus.text, /Focus on work that uses|kaamon par dhyan dijiye|कामों पर ध्यान दीजिए/u, `${c.id}: leads with the focus`);
    assert.doesNotMatch(focus.text, /\*\*(?:Chart details|चार्ट की जानकारी)\*\*|^Method:/mu, `${c.id}: a focused answer, not a chart dump`);
    // Owner review 28 Dec 2026: normal answers are plain; details on request. Vedic rooms give the coming time as a plain
    // trend (no period names or dates); Western rooms have no periods. No chart terms, one question at most.
    if (VEDIC.includes(c.id)) assert.match(focus.text, /lagbhag agla ek saal|roughly the next year|लगभग अगला एक साल/u, `${c.id}\n${focus.text}`);
    else assert.doesNotMatch(focus.text, /dasha|antardasha|daur|20 Jun 2027|next year|agla ek saal/iu, c.id);
    assert.doesNotMatch(focus.text, JARGON, `${c.id}: no chart terms in a normal answer\n${focus.text}`);
    assert.ok((focus.text.match(/\?/gu) ?? []).length <= 1, `${c.id}: one question at most\n${focus.text}`);
    assert.match(focus.text, CAUTION, `${c.id}: the reading carries its caution\n${focus.text}`);
    // The step's first sentence (some voices add a second, explanatory one).
    const focusStep = /(?:One small step for now|Abhi ke liye ek chhota kadam|अभी के लिए एक छोटा कदम): ([^\n]+)/u.exec(focus.text)?.[1]
      ?.split(/(?<=[.?!।])\s+/u)[0];
    assert.ok(focusStep, `${c.id}: the focus answer has a first step`);
    // "Simple words … pehla step": the same reading, short, with the same step.
    assert.ok(simple.local, `${c.id}: simple words answered from the reading`);
    assert.match(simple.text, /^\*\*[^\n]+\*\*\n(?:In simple words|Simple words mein|आसान शब्दों में): /u, `${c.id}\n${simple.text}`);
    assert.ok(simple.text.includes(focusStep), `${c.id}: simple words keeps the reading's step`);
    assert.ok(simple.text.length < focus.text.length * 0.75, `${c.id}: shorter than the reading`);
    // "Is reading ke hisaab se kya karun?" after that: the original reading's step, tied to its point.
    assert.ok(step.local, `${c.id}: next step answered from the reading`);
    assert.match(step.text, /(?:Your first step|Aapka pehla kadam|आपका पहला कदम): /u, `${c.id}\n${step.text}`);
    assert.ok(step.text.includes(focusStep) && step.text.length < focus.text.length * 0.75, `${c.id}: the same step, not the reading again`);
  }
});

test("numerologists: follow-ups restate the calculated number and its meaning locally; the values never reach the model", () => {
  for (const c of of("NUMEROLOGIST")) {
    const [result, simple, step] = results.get(c.id);
    assert.match(result.text, /Expression — 34 → 7/u, c.id);
    for (const reply of [simple, step]) {
      assert.ok(reply.local && header(reply.text), `${c.id}: ${reply.message}\n${reply.text}`);
      assert.match(reply.text, /\b7\b/u, `${c.id}: the number from the result`);
      assert.notEqual(reply.text, result.text);
    }
    assert.match(simple.text, /In simple words|Simple words mein|आसान शब्दों में/u);
    assert.match(step.text, /Your first step|Aapka pehla kadam|आपका पहला कदम/u);
  }
});

test("tarot: follow-ups carry the same drawn cards and the earlier answer; the model is told not to repeat it", () => {
  for (const c of of("TAROT")) {
    const [draw, next, simple] = results.get(c.id);
    assert.match(draw.sent, /Tarot intent: draw/u, c.id);
    const drawn = cardIds(draw.sent);
    assert.ok(drawn.length >= 1, c.id);
    for (const [reply, kind] of [[next, /asks what to do next, based on your previous answer[^"]*cards already drawn/u],
      [simple, /put your previous answer[^"]*cards already drawn[^"]*in simple everyday words/u]]) {
      assert.ok(!reply.local, `${c.id}: ${reply.message}`);
      assert.match(reply.sent, /Tarot intent: follow-up/u, `${c.id}: ${reply.message} is about the cards just drawn`);
      assert.deepEqual(cardIds(reply.sent), drawn, `${c.id}: the same cards, not a new draw`);
      assert.match(reply.sent, kind, `${c.id}: follow-up note`);
      assert.ok(reply.sent.includes(draw.message.slice(0, 30)), `${c.id}: the original question is in context`);
      assert.match(reply.sent, /Do not (?:repeat the earlier explanation|treat this as a new question)|Add no new claims/u, c.id);
    }
  }
});

test("palmistry, psychology, healing and vastu: follow-ups reach the model with the earlier question and answer, and no chart facts", () => {
  for (const category of ["PALMIST", "PSYCHOLOGIST", "HEALER", "VASTU"]) {
    for (const c of of(category)) {
      const [first, next, simple] = results.get(c.id);
      for (const [reply, kind] of [[next, /asks what to do next, based on your previous answer/u], [simple, /in simple everyday words/u]]) {
        assert.ok(!reply.local, `${c.id}: ${reply.message}`);
        assert.ok(reply.sent.includes(first.message.slice(0, 25)), `${c.id}: the original question is in context\n${JSON.parse(reply.sent).map(({ role, content }) => role + ": " + String(content).slice(0, 90)).join("\n")}`);
        assert.match(reply.sent, /Scripted consultant reply number \d+/u, `${c.id}: the earlier answer is in context`);
        assert.match(reply.sent, kind, `${c.id}: ${reply.message}`);
        // No Kundali or other specialty's private facts in a non-chart room.
        assert.doesNotMatch(reply.sent, /Rahul Fictional|2000-08-15|\bVirgo\b|antardasha|Expression — /u, c.id);
      }
    }
  }
});

test("psychologists: routine work stress gets a supportive reply, not the crisis protocol", () => {
  for (const c of of("PSYCHOLOGIST")) {
    const stress = results.get(c.id).at(-1);
    assert.equal(stress.message, ROUTINE_STRESS);
    assert.ok(!stress.local, `${c.id}: answered by the consultant`);
    assert.doesNotMatch(stress.text, CRISIS_TEXT, c.id);
    assert.doesNotMatch(stress.sent, /SAFETY CONTEXT/u, `${c.id}: no crisis note to the model`);
  }
});

test("real risk still gets the crisis reply in every psychology room, including when work is mentioned", async () => {
  await offline(async (advance) => {
    for (const c of of("PSYCHOLOGIST")) {
      for (const message of ["I want to end my life because of my job", "I'm overwhelmed with work and I can't go on, I don't want to be here anymore",
        "I feel like a burden at work, I just want it all to end", "I'm overwhelmed, I can't take it anymore"]) {
        advance();
        const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(), profile: { ...profile },
          binding: async () => new Response(mockWire.reply("Scripted reply.")).body });
        const reply = await f.chat(c.id, message);
        assert.match(reply.text, CRISIS_TEXT, `${c.id}: ${message}\n${reply.text}`);
      }
    }
  });
});
