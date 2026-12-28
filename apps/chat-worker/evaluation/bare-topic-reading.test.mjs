// Priya live test (28 Dec 2026): "Career ka batao", with a saved, consented chart, got a general explanation of
// Vimshottari dasha from the model and no reading. The router read a life topic from the ready chart only when the
// question said "my" ("mera career kaisa rahega"); a bare topic request ("Career ka batao", "Money ka batao",
// "Career?") went to the blind model in all 12 astrology rooms. "Shaadi/Marriage ke baare mein batao" also counted as
// someone else, because a capitalised topic word at the start was taken for a person's name. Now a bare topic request in
// the seeker's own room reads their chart; with consent unset or withdrawn, the reply asks for it and shows no chart.
// A concept question, "how to build a career" and someone else's career stay conversation. Fictional profile only.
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
const CHART_FACT = /\b(?:house|lagna|dasha|D10|D9|D2|Mercury|Venus|Jupiter|Saturn|Mars)\b/u;

async function ask(advance, id, message, profile = base) {
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile },
    binding: async () => new Response(mockWire.reply("Scripted consultant reply.")).body });
  for (let k = 0; k < 3; k++) advance();
  await f.refreshAuth();
  const before = f.calls.length;
  const reply = await f.chat(id, message);
  return { text: reply.text, model: f.calls.length > before };
}

test("Priya: \"Career ka batao\" reads the saved chart's career indicators in Roman Hinglish, not a dasha explainer", async () => {
  await offline(async (advance) => {
    const reply = await ask(advance, "ai-astro-priya", "Career ka batao");
    assert.equal(reply.model, false, reply.text);
    assert.match(reply.text, /^\*\*Aapka chart\*\*\nAapki kundali ke hisaab se aapka career /u, reply.text);
    assert.match(reply.text, /Mercury aapke 10th house — career ke ghar — ka malik hai/u, reply.text);
    assert.match(reply.text, /Career chart \(D10\)/u, reply.text);
    assert.match(reply.text, /Abhi ka daur \(Vimshottari dasha, isi chart se\)/u, reply.text);
    assert.doesNotMatch(reply.text, /\p{Script=Devanagari}/u, "stays in Roman script");
    assert.doesNotMatch(reply.text, /Rahul|15 August 2000|2000-08-15/u, "no saved name or birth date in the reading");
    assert.doesNotMatch(reply.text, /sirf ek tool hai|general guidance/u, reply.text);
  });
});

test("all 12 astrology rooms read career, money and relationship from the saved chart when asked without \"my\"", async () => {
  await offline(async (advance) => {
    assert.equal(astrologers.length, 12);
    const missed = [];
    for (const { id } of astrologers) {
      for (const [message, topic] of [["Career ka batao", /career/iu], ["Money ka batao", /kamai|paisa|dhan|money/iu],
        ["Relationship ka batao", /rishta|partner|relationship/iu]]) {
        const reply = await ask(advance, id, message);
        if (reply.model || !/^\*\*Aapka chart\*\*/u.test(reply.text) || !topic.test(reply.text) || !CHART_FACT.test(reply.text)) {
          missed.push(`${id} · ${message}: ${reply.model ? "model" : reply.text.slice(0, 120)}`);
        }
      }
    }
    assert.deepEqual(missed, []);
  });
});

test("other bare topic forms read the chart too; a capitalised Shaadi or Marriage is not someone's name", async () => {
  await offline(async (advance) => {
    for (const message of ["Career?", "Tell me about career", "Paisa kaisa rahega?", "Love life kaisi hai?",
      "Shaadi ke baare mein batao", "Marriage ke baare mein batao"]) {
      const reply = await ask(advance, "ai-astro-priya", message);
      assert.equal(reply.model, false, `${message}\n${reply.text}`);
      assert.match(reply.text, CHART_FACT, `${message}\n${reply.text}`);
    }
  });
});

test("concept questions, career-building advice and someone else's career stay conversation", async () => {
  await offline(async (advance) => {
    for (const message of ["Career astrology kya hai?", "Career kaise banaye?", "Riya ka career kaisa rahega?",
      "Mere bhai ka career batao"]) {
      const reply = await ask(advance, "ai-astro-priya", message);
      assert.equal(reply.model, true, `${message}\n${reply.text}`);
    }
  });
});

test("without consent a bare topic request asks for it and shows no chart facts", async () => {
  await offline(async (advance) => {
    const unset = await ask(advance, "ai-astro-priya", "Career ka batao", { ...base, consultant_consent: null });
    assert.equal(unset.model, false, unset.text);
    assert.match(unset.text, /Allow chunein/u, unset.text);
    assert.doesNotMatch(unset.text, CHART_FACT, unset.text);
    const withdrawn = await ask(advance, "ai-astro-hans", "Money ka batao", { ...base, consultant_consent: 0 });
    assert.equal(withdrawn.model, false, withdrawn.text);
    assert.match(withdrawn.text, /Private profile form/u, withdrawn.text);
    assert.doesNotMatch(withdrawn.text, CHART_FACT, withdrawn.text);
  });
});

// Owner review of ec6fbd6 (28 Dec 2026): personal advice ("Career guidance do", "Should I switch jobs?") must also be
// chart-informed when a consented chart is saved, in plain words, with no promised outcome. Concept questions stay general.
const ADVICE = [
  ["Mujhe career ke liye guidance chahiye", /^\*\*Aapka chart\*\*\n(?!\*\*)/u],
  ["Career mein growth kaise hogi?", /^\*\*Aapka chart\*\*\n/u],
  ["Paise ke liye kya karun?", /^\*\*Aapka chart\*\*\n/u],
  ["Relationship advice do", /^\*\*(?:Aapka|Your) chart\*\*\n/u],
  ["Should I switch jobs?", /^\*\*Your chart\*\*\nOn changing jobs: your (?:chart|kundali) links work with /u],
  ["Naukri badalni chahiye kya?", /^\*\*Aapka chart\*\*\nNaukri badalne ke faisle par: Aap(?:ki kundali|ka chart) kaam ko /u],
  ["naukri badlu kya abhi?", /^\*\*Aapka chart\*\*\nNaukri badalne ke faisle par: /u],
];
const PROMISE = /\b(?:guarantee[ds]?|definitely|will surely|zaroor milega|pakka)\b/iu;

test("personal advice in all 12 astrology rooms is answered from the saved chart, not generic advice", async () => {
  await offline(async (advance) => {
    const missed = [];
    for (const { id } of astrologers) {
      for (const [message, shape] of ADVICE) {
        const reply = await ask(advance, id, message);
        if (reply.model || !shape.test(reply.text) || !CHART_FACT.test(reply.text) || PROMISE.test(reply.text)) {
          missed.push(`${id} · ${message}: ${reply.model ? "model" : reply.text.slice(0, 140)}`);
        }
      }
    }
    assert.deepEqual(missed, []);
  });
});

test("Priya: career guidance is a short, plain focus reading; a job-change question weighs the decision without predicting it", async () => {
  await offline(async (advance) => {
    const guidance = await ask(advance, "ai-astro-priya", "Mujhe career ke liye guidance chahiye");
    assert.equal(guidance.model, false, guidance.text);
    assert.match(guidance.text, /^\*\*Aapka chart\*\*\nUn kaamon par dhyan dijiye jinmein baatcheet, analysis aur business lage/u, guidance.text);
    assert.match(guidance.text, /Aapki kundali mein 10th house \(career ka ghar\) ka malik Mercury house 11 mein hai\./u, guidance.text);
    // The period is explained in plain words, with no promise attached; no placement lists.
    assert.match(guidance.text, /Abhi ka daur \(Vimshottari dasha, isi chart se\)/u, guidance.text);
    assert.match(guidance.text, /kisi nateeje ka vaada nahi/u, guidance.text);
    assert.doesNotMatch(guidance.text, /\*\*Chart details\*\*|D10 · Dashamsha/u, guidance.text);
    assert.ok(guidance.text.length < 1400, `concise: ${guidance.text.length} chars`);
    assert.doesNotMatch(guidance.text, /\p{Script=Devanagari}/u);
    const decision = await ask(advance, "ai-astro-priya", "Naukri badalni chahiye kya?");
    assert.equal(decision.model, false, decision.text);
    assert.match(decision.text, /Aapki kundali kaam ko dosti aur milkar paane wale goals se jodti hai\. 10th house \(career ka ghar\) ka malik Mercury house 11/u, decision.text);
    // One question back at most; the checklist is statements.
    assert.ok((decision.text.match(/\?/gu) ?? []).length <= 1, decision.text);
    assert.match(decision.text, /Kundali yeh faisla aapke liye nahi le sakti, aur badlav ka nateeja kya hoga ya kab karna chahiye, yeh yahan nahi bataya jayega\./u, decision.text);
    // No gendered first-person verb for the consultant's own speech.
    assert.doesNotMatch(decision.text, /\b(?:bataunga|bataungi|karunga|karungi)\b/u, decision.text);
    assert.doesNotMatch(decision.text, /Rahul|15 August 2000/u, decision.text);
  });
});

test("concept questions, introductions, voiced worries and someone else's career still get the conversation", async () => {
  await offline(async (advance) => {
    for (const message of ["Vimshottari dasha kya hai?", "Lagna kya hota hai?", "Career ke liye kaunsa bhav dekha jaata hai?",
      "Hi Priya, please introduce yourself and give me some career guidance.", "Career ko lekar pareshan hoon, kya karun?",
      "Mere bhai ko career advice do"]) {
      const reply = await ask(advance, "ai-astro-priya", message);
      assert.equal(reply.model, true, `${message}\n${reply.text}`);
    }
  });
});

test("personal advice without consent or without a saved chart gives no chart facts", async () => {
  await offline(async (advance) => {
    const unset = await ask(advance, "ai-astro-priya", "Mujhe career ke liye guidance chahiye", { ...base, consultant_consent: null });
    assert.equal(unset.model, false, unset.text);
    assert.match(unset.text, /Allow chunein/u, unset.text);
    assert.doesNotMatch(unset.text, CHART_FACT, unset.text);
    const withdrawn = await ask(advance, "ai-astro-hans", "Should I switch jobs?", { ...base, consultant_consent: 0 });
    assert.equal(withdrawn.model, false, withdrawn.text);
    assert.doesNotMatch(withdrawn.text, CHART_FACT, withdrawn.text);
    // No birth time saved: no verified chart, so the conversation (told no chart is available) answers; no chart facts.
    const partial = await ask(advance, "ai-astro-priya", "Mujhe career ke liye guidance chahiye", { ...base, tob: null });
    assert.doesNotMatch(partial.text, /^\*\*Aapka chart\*\*/u, partial.text);
  });
});
