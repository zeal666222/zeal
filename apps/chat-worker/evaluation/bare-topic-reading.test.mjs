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

const { worker, ChatRoom, resolveCommunication } = await bundleWorker();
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
    // The short answer (Priya live review, 28 Dec 2026): the 10th-house ruler and the periods in plain words, no D10.
    assert.match(reply.text, /career ke ghar \(10th house\) ka malik Mercury/u, reply.text);
    assert.match(reply.text, /Grahon ke daur ke hisaab se 20 Jun 2027 tak Saturn ka samay hai/u, reply.text);
    assert.doesNotMatch(reply.text, /D10|Vimshottari|\*\*Chart details\*\*/u, reply.text);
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
// "guarantee nahi" / "not a guarantee" is the caution, not a promise.
const PROMISE = /\b(?:(?<!not a |no )guarantee[ds]?(?! nahi)|definitely|will surely|zaroor milega|pakka)\b/iu;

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
    // The period is explained in plain words, with no promise attached; no placement lists or technical terms.
    assert.match(guidance.text, /Grahon ke daur ke hisaab se 20 Jun 2027 tak Saturn ka samay hai/u, guidance.text);
    assert.match(guidance.text, /Yeh ishaara hai, guarantee nahi\./u, guidance.text);
    assert.doesNotMatch(guidance.text, /\*\*Chart details\*\*|D10|Vimshottari/u, guidance.text);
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
      "Hi Priya, please introduce yourself and give me some career guidance.", "Career ko lekar pareshan hoon",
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

// Owner review of e04698d (28 Dec 2026): after a reading, "Give me career guidance" went to the blind model; and
// "Is business good for me?" got two technical blocks (D10 headings, kendra/trikona, placement lists).
async function thread(advance, id, turns, profile = base) {
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile },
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

test("Priya: guidance after the career reading adds a new chart fact each time, never repeating the reading", async () => {
  await offline(async (advance) => {
    const [reading, first, second, third] = await thread(advance, "ai-astro-priya",
      ["Mera career kaisa rahega?", "Career ke liye guidance do", "Aur guidance do", "Career ke liye aur salah do"]);
    assert.equal(reading.model, false);
    for (const reply of [first, second, third]) assert.equal(reply.model, false, reply.text);
    assert.match(first.text, /^\*\*Aapka chart\*\*\nUpar wali reading se aage ek nayi baat: aapki kundali mein roz ka kaam aur routine wala hissa \(6th house\) Saturn ke zimme hai, aur Saturn us hisse mein baitha hai jiska vishay hai aapke vishwas aur doosron se seekhna\./u, first.text);
    assert.match(first.text, /Seedha matlab: .+\n\nEk kadam: .+ Ise ishaara maaniye, vaada nahi\.\n\nAbhi kaam se juda kaunsa faisla mann mein hai\?$/u, first.text);
    assert.match(second.text, /mehnat aur hunar wala hissa \(3rd house\) Mars ke zimme hai, aur Mars us hisse mein baitha hai jiska vishay hai dosti aur milkar paane wale goals/u, second.text);
    assert.match(third.text, /^\*\*Aapka chart\*\*\nKaam ki reading upar hai, use dohraate nahi\. Usi se ek practical kadam: /u, third.text);
    // Nothing from the reading is said again, and no follow-up repeats another.
    const shown = new Set(sentences(reading.text));
    for (const reply of [first, second, third]) {
      for (const sentence of sentences(reply.text)) assert.ok(!shown.has(sentence) || /ishaara|faisla mann/u.test(sentence), `repeated: ${sentence}`);
      assert.doesNotMatch(reply.text, /\*\*Chart details\*\*|D10|Vimshottari/u, reply.text);
      assert.ok(reply.text.length < 900, `concise: ${reply.text.length}`);
      assert.ok((reply.text.match(/\?/gu) ?? []).length <= 1, reply.text);
    }
    assert.notEqual(first.text, second.text);
  });
});

test("all 12 astrology rooms: guidance after a career, money or relationship reading is chart-informed, not the model", async () => {
  await offline(async (advance) => {
    const missed = [];
    for (const { id } of astrologers) {
      for (const turns of [["Mera career kaisa rahega?", "Give me career guidance"], ["Mere paise ka kya haal hai?", "Paise ke liye kya karun?"],
        ["Mera relationship kaisa hai?", "Relationship advice do"]]) {
        const [, follow] = await thread(advance, id, turns);
        if (follow.model || !/reading se aage ek nayi baat|beyond the reading above|रीडिंग से आगे/u.test(follow.text) || !/\b(?:house|looked after by|ke zimme)\b/u.test(follow.text)
          || PROMISE.test(follow.text)) missed.push(`${id} · ${turns[1]}: ${follow.model ? "model" : follow.text.slice(0, 120)}`);
      }
    }
    assert.deepEqual(missed, []);
  });
});

test("after a reading, concept questions, someone else and an introduction still get the conversation", async () => {
  await offline(async (advance) => {
    for (const message of ["Vimshottari dasha kya hai?", "Mere bhai ko career advice do",
      "Hello, introduce yourself and give me career guidance"]) {
      const [, reply] = await thread(advance, "ai-astro-priya", ["Mera career kaisa rahega?", message]);
      assert.equal(reply.model, true, `${message}\n${reply.text}`);
    }
  });
});

test("\"Is business good for me?\" is a short, plain answer in all 12 rooms: no chart headings or unexplained terms", async () => {
  await offline(async (advance) => {
    const missed = [];
    for (const { id } of astrologers) {
      for (const [message, lead] of [["Is business good for me?", /^\*\*Your chart\*\*\nPut simply, your chart (?:gives business some support|doesn't put much emphasis on business): /u],
        ["Kya business mere liye sahi rahega?", /^\*\*Aapka chart\*\*\nSeedhi baat: aap(?:ki kundali|ka chart) (?:business ko kuch saath de(?:ti|ta) hai|mein business par khaas zor nahi hai): /u]]) {
        const reply = await ask(advance, id, message);
        const problems = [reply.model && "model", !lead.test(reply.text) && "lead",
          /D10|D1\b|Dashamsha|kendra|trikona|upachaya|Whole-sign|Sidereal|\*\*Chart details\*\*|^- /mu.test(reply.text) && "jargon",
          reply.text.length > 1100 && `long ${reply.text.length}`, (reply.text.match(/\?/gu) ?? []).length > 1 && "questions",
          !/not a verdict on success|success ka faisla nahi/u.test(reply.text) && "no limit"].filter(Boolean);
        if (problems.length) missed.push(`${id} · ${message}: ${problems.join(", ")}`);
      }
    }
    assert.deepEqual(missed, []);
  });
});

test("business: Priya's answer names the planets with plain meanings; asking for chart details still shows the detailed view", async () => {
  await offline(async (advance) => {
    const reply = await ask(advance, "ai-astro-priya", "Kya business mere liye sahi rahega?");
    assert.match(reply.text, /^\*\*Aapka chart\*\*\nSeedhi baat: aapki kundali business ko kuch saath deti hai: Mercury \(trade aur negotiation\) dosti aur milkar paane wale goals wale hisse mein hai, aur parampara is jagah ko iske liye madadgaar maanti hai\. Mars \(pahal aur risk\) ki jagah shaant hai/u, reply.text);
    assert.match(reply.text, /Ek practical kadam: Savings lagane se pehle real customers ke saath ek chhota offer test kijiye/u, reply.text);
    const hindi = await ask(advance, "ai-astro-priya", "मेरे लिए व्यापार अच्छा रहेगा?");
    assert.equal(hindi.model, false, hindi.text);
    assert.match(hindi.text, /^\*\*आपका चार्ट\*\*\nसीधी बात: आपकी कुंडली व्यापार को कुछ साथ देती है:/u, hindi.text);
    const tech = await ask(advance, "ai-astro-hans", "Would software engineering suit me?");
    assert.equal(tech.model, false, tech.text);
    assert.match(tech.text, /^\*\*Your chart\*\*\nPut simply, your chart gives software and technology some support: /u, tech.text);
    const details = await ask(advance, "ai-astro-priya", "Business ke liye meri kundali ke chart details dikhao");
    assert.match(details.text, /D10 · Dashamsha/u, "an explicit chart-details request keeps the detailed view");
  });
});

test("guidance and business questions without consent show no chart facts", async () => {
  await offline(async (advance) => {
    const unset = await ask(advance, "ai-astro-priya", "Is business good for me?", { ...base, consultant_consent: null });
    assert.equal(unset.model, false, unset.text);
    assert.doesNotMatch(unset.text, CHART_FACT, unset.text);
    const withdrawn = await ask(advance, "ai-astro-priya", "Kya business mere liye sahi rahega?", { ...base, consultant_consent: 0 });
    assert.doesNotMatch(withdrawn.text, CHART_FACT, withdrawn.text);
  });
});

// Owner review of ed20e5c (28 Dec 2026): "Relationship advice do" in a Hinglish chat was answered in English, because
// none of its words is on the Roman Hindi list. A short request ending in the Hinglish "do" keeps the room's language;
// an English or Devanagari chat, and English questions ("What should I do?"), are unchanged.
test("short mixed advice keeps the chat's language: Hinglish stays Hinglish; English and Devanagari chats are unchanged", async () => {
  await offline(async (advance) => {
    for (const [opening, message, lead] of [
      ["Mera relationship kaisa hai?", "Relationship advice do", /^\*\*Aapka chart\*\*\nUpar wali reading se aage ek nayi baat: aapki kundali mein pyaar aur lagaav wala hissa/u],
      ["Mera career kaisa rahega?", "Career guidance do", /^\*\*Aapka chart\*\*\nUpar wali reading se aage ek nayi baat: aapki kundali mein roz ka kaam aur routine wala hissa/u],
      ["How is my relationship looking?", "Relationship advice do", /^\*\*Your chart\*\*\nOne new thing beyond the reading above: in your chart, the part about affection and romance/u],
      ["मेरा रिश्ता कैसा है?", "रिश्ते के लिए सलाह दीजिए", /^\*\*आपका चार्ट\*\*\nऊपर की रीडिंग से आगे एक नई बात: आपकी कुंडली में प्यार और लगाव वाला हिस्सा/u],
    ]) {
      const [, reply] = await thread(advance, "ai-astro-priya", [opening, message]);
      assert.equal(reply.model, false, reply.text);
      assert.match(reply.text, lead, `${opening} → ${message}\n${reply.text}`);
    }
  });
});

test("language rule: the Hinglish \"do\" keeps a Hinglish room; English questions and other rooms are unchanged", async () => {
  const hinglish = ["Mera relationship kaisa hai?"];
  for (const message of ["Relationship advice do", "Career guidance do", "Tips de do"]) {
    assert.equal(resolveCommunication(message, hinglish).language, "hinglish", message);
    assert.equal(resolveCommunication(message, ["How is my relationship looking?"]).language, "en", message);
    assert.equal(resolveCommunication(message, []).language, "en", message);
  }
  for (const message of ["What should I do", "How do I start", "Give me career guidance"]) {
    assert.equal(resolveCommunication(message, hinglish).language, "en", message);
  }
});
