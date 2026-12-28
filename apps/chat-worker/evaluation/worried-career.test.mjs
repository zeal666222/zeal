// Priya live test on 9062438 (28 Dec 2026): "Mera career kab achha hoga? Bahut pareshan hoon." with a saved, consented
// chart went to the blind model, which explained Vimshottari dasha in general and gave generic advice (skills,
// networking). The worry words kept it away from the chart. In the same room "Career ka batao" then gave the full reading
// (D10, combust, neech, Vimshottari, raw placements), and "Career guidance do" a new detail that was still technical.
// Now: a worried question about the seeker's own career is answered with understanding first, then the chart in plain
// words, with the period indication framed as no guarantee; a first career question gets the short answer, and the
// placements only on "chart details"; guidance adds a new detail in plain words with one step and at most one question.
// Concept questions, someone else's career and a worry with no question stay conversation; without consent or a saved
// chart no chart fact is shown. Fictional profile only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const astrologers = consultants.filter((c) => c.category === "ASTROLOGER");
const base = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const WORRIED = "Mera career kab achha hoga? Bahut pareshan hoon.";
const CHART_FACT = /\b(?:house|lagna|dasha|D10|D9|Mercury|Venus|Jupiter|Saturn|Mars|Moon|Sun)\b/u;
// Terms the plain answers leave out (or would have to explain): the live reply used every one of these.
const JARGON = /Vimshottari|D10|Dashamsha|combust|\basta\b|neech|debilitat|mahadasha|kendra|trikona|upachaya|\*\*Chart details\*\*|Method:|विंशोत्तरी|नीच|अस्त/u;
const GENERIC = /skills? (?:ko )?develop|networking karna|goals? (?:ko )?set|apne goals/iu;
const GENDERED = /\b(?:samajh sakti|samajh sakta|sakti hoon|sakta hoon|bataungi|bataunga|dekhti hoon|dekhta hoon)\b|सकती हूँ|सकता हूँ/u;
const questions = (text) => (text.match(/\?/gu) ?? []).length;

async function thread(advance, id, turns, profile = base) {
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, ...(profile ? { profile: { ...profile } } : {}),
    binding: async () => new Response(mockWire.reply("Scripted consultant reply.")).body });
  const replies = [];
  for (const message of turns) {
    for (let k = 0; k < 3; k++) advance();
    await f.refreshAuth();
    const before = f.calls.length;
    const reply = await f.chat(id, message);
    replies.push({ text: reply.text, model: f.calls.length > before });
  }
  return replies;
}
const sentences = (text) => text.replace(/^\*\*[^*]+\*\*\n/u, "").split(/(?<=[.?!।])\s+|\n+/u).map((s) => s.trim()).filter((s) => s.length > 25);

test("Priya: the worried career question gets understanding, then the chart and a cautious period indication", async () => {
  await offline(async (advance) => {
    const [reply] = await thread(advance, "ai-astro-priya", [WORRIED]);
    assert.equal(reply.model, false, reply.text);
    const text = reply.text;
    assert.match(text, /^\*\*Aapka chart\*\*\nKaam mann mutabik na chal raha ho toh pareshani hona bilkul swabhavik hai\. Chaliye dekhte hain aapki kundali kya kehti hai\.\n\n/u, text);
    // "Kab" is answered first, from the engine's own dates, and never as a promise.
    assert.match(text, /\n\nGrahon ke daur ke hisaab se 20 Jun 2027 tak Saturn ka samay hai; Saturn mehnat aur dhairya ka grah hai/u, text);
    assert.match(text, /Uske baad 24 Sep 2029 tak Mercury ka samay hai, jo aapke career ke ghar ka malik hai, isliye jyotish us samay ko kaam ke liye zyada saath dene wala maanti hai\. Yeh ishaara hai, guarantee nahi\./u, text);
    assert.match(text, /aapki kundali mein career ke ghar \(10th house\) ka malik Mercury theek usi hisse mein baitha hai/u, text);
    assert.match(text, /Abhi ke liye ek chhota kadam: /u, text);
    assert.doesNotMatch(text, JARGON, text);
    assert.doesNotMatch(text, GENERIC, text);
    assert.doesNotMatch(text, GENDERED, text);
    assert.doesNotMatch(text, /private (?:chart )?panel|Private profile|kab achha hoga/iu, "answers here, without echoing the question");
    assert.doesNotMatch(text, /\p{Script=Devanagari}/u, "stays in Roman script");
    assert.doesNotMatch(text, /Rahul|15 August 2000|2000-08-15/u);
    assert.ok(questions(text) <= 1, text);
    assert.ok(text.length < 1300, `concise: ${text.length}`);
  });
});

test("Priya: \"Career ka batao\" is a short personal overview; the placements come only on \"chart details\"", async () => {
  await offline(async (advance) => {
    const [overview, details] = await thread(advance, "ai-astro-priya", ["Career ka batao", "Chart details dikhao"]);
    assert.equal(overview.model, false, overview.text);
    assert.match(overview.text, /^\*\*Aapka chart\*\*\nAapki kundali ke hisaab se aapka career network, team aur fayda ke zariye sabse achha badhta hai/u, overview.text);
    assert.match(overview.text, /career ke ghar \(10th house\) ka malik Mercury/u, overview.text);
    assert.match(overview.text, /Yeh ishaara hai, guarantee nahi\./u, overview.text);
    assert.doesNotMatch(overview.text, JARGON, overview.text);
    assert.ok(overview.text.length < 1200, `short: ${overview.text.length}`);
    assert.ok(questions(overview.text) <= 1, overview.text);
    assert.equal(details.model, false, details.text);
    assert.match(details.text, /\*\*Chart details\*\*\n- D1 · Rashi/u, details.text);
  });
});

test("Priya, the live thread: worry, then \"Career ka batao\", then \"Career guidance do\" each add something new", async () => {
  await offline(async (advance) => {
    const [worried, again, guidance] = await thread(advance, "ai-astro-priya", [WORRIED, "Career ka batao", "Career guidance do"]);
    for (const reply of [worried, again, guidance]) assert.equal(reply.model, false, reply.text);
    assert.match(again.text, /^\*\*Aapka chart\*\*\nUpar wali reading se aage ek nayi baat: aapki kundali mein roz ka kaam aur routine wala hissa \(6th house\) Saturn ke zimme hai/u, again.text);
    assert.match(guidance.text, /^\*\*Aapka chart\*\*\nUpar wali reading se aage ek nayi baat: aapki kundali mein mehnat aur hunar wala hissa \(3rd house\) Mars ke zimme hai/u, guidance.text);
    assert.match(guidance.text, /Seedha matlab: .+\n\nEk kadam: .+ Ise ishaara maaniye, vaada nahi\.\n\nAbhi kaam se juda kaunsa faisla mann mein hai\?$/u, guidance.text);
    const shown = new Set(sentences(worried.text));
    for (const reply of [again, guidance]) {
      for (const sentence of sentences(reply.text)) assert.ok(!shown.has(sentence), `repeated: ${sentence}`);
      assert.doesNotMatch(reply.text, JARGON, reply.text);
      assert.doesNotMatch(reply.text, /house \d+ mein hai|ka malik \w+ house/u, "no raw placement");
      assert.ok(reply.text.length < 700, `concise: ${reply.text.length}`);
      assert.ok(questions(reply.text) <= 1, reply.text);
    }
    assert.notEqual(again.text, guidance.text);
  });
});

test("all 12 astrology rooms answer the worried career question from the chart, in plain words, in each language", async () => {
  await offline(async (advance) => {
    assert.equal(astrologers.length, 12);
    const missed = [];
    for (const { id } of astrologers) {
      for (const [message, lead] of [[WORRIED, /^\*\*Aapka chart\*\*\nKaam mann mutabik na chal raha ho toh pareshani/u],
        ["I am really worried, when will my career improve?", /^\*\*Your chart\*\*\nIt's natural to feel uneasy when work isn't going the way you want\./u],
        ["मेरा करियर कब अच्छा होगा? बहुत परेशान हूँ।", /^\*\*आपका चार्ट\*\*\nकाम मन मुताबिक़ न चल रहा हो तो परेशानी होना स्वाभाविक है।/u],
        ["Career ka batao", /^\*\*Aapka chart\*\*\nAapk[ei] (?:kundali|chart) ke hisaab se aapka career /u]]) {
        const [reply] = await thread(advance, id, [message]);
        const problems = [reply.model && "model", !lead.test(reply.text) && "lead", !CHART_FACT.test(reply.text) && "no chart fact",
          JARGON.test(reply.text) && `term ${reply.text.match(JARGON)[0]}`, questions(reply.text) > 1 && "questions",
          !/guarantee|गारंटी/iu.test(reply.text) && "no caution", GENDERED.test(reply.text) && "gendered"].filter(Boolean);
        if (problems.length) missed.push(`${id} · ${message}: ${problems.join(", ")} · ${reply.text.slice(0, 100)}`);
      }
    }
    assert.deepEqual(missed, []);
  });
});

test("a Western room says it has no period calculation instead of giving a time frame", async () => {
  await offline(async (advance) => {
    const [reply] = await thread(advance, "ai-astro-emma", [WORRIED]);
    assert.equal(reply.model, false, reply.text);
    assert.match(reply.text, /Chaliye dekhte hain aapka chart kya kehta hai\./u, reply.text);
    assert.match(reply.text, /Western chart mein samay ke daur ka hisaab nahi hota, isliye koi samay nahi bataya ja raha\./u, reply.text);
    assert.doesNotMatch(reply.text, /\b20\d\d\b|kundali/u, reply.text);
  });
});

test("concept questions, someone else's career and a worry without a question still get the conversation", async () => {
  await offline(async (advance) => {
    for (const message of ["Vimshottari dasha kya hai?", "Mere bhai ka career kab achha hoga? Woh bahut pareshan hai.",
      "Career ko lekar pareshan hoon"]) {
      const [reply] = await thread(advance, "ai-astro-priya", [message]);
      assert.equal(reply.model, true, `${message}\n${reply.text}`);
    }
    // After a reading too, the concept question stays a general explanation.
    const [, concept] = await thread(advance, "ai-astro-priya", [WORRIED, "Vimshottari dasha kya hai?"]);
    assert.equal(concept.model, true, concept.text);
  });
});

test("the worried question without consent or without a saved profile shows no chart facts", async () => {
  await offline(async (advance) => {
    const [withdrawn] = await thread(advance, "ai-astro-priya", [WORRIED], { ...base, consultant_consent: 0 });
    assert.equal(withdrawn.model, false, withdrawn.text);
    assert.match(withdrawn.text, /Private profile form/u, withdrawn.text);
    assert.doesNotMatch(withdrawn.text, CHART_FACT, withdrawn.text);
    const [unset] = await thread(advance, "ai-astro-priya", [WORRIED], { ...base, consultant_consent: null });
    assert.equal(unset.model, false, unset.text);
    assert.match(unset.text, /Allow chunein/u, unset.text);
    assert.doesNotMatch(unset.text, CHART_FACT, unset.text);
    // No saved chart: the conversation (told no chart is available) answers, with no chart reading.
    const [none] = await thread(advance, "ai-astro-priya", [WORRIED], null);
    assert.doesNotMatch(none.text, /^\*\*Aapka chart\*\*/u, none.text);
    assert.doesNotMatch(none.text, CHART_FACT, none.text);
  });
});
