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
// Owner review 28 Dec 2026: normal answers are plain; details on request. A normal answer is read from the saved chart
// (chart header, the chart or kundali named in the text) in everyday words: no chart terms, a caution, one question at most.
const JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|ka malik|ruler of|rules your|Chart details)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}|विंशोत्तरी|दशा|लग्न|शनि|बुध|का मालिक/iu;
const CAUTION = /ishaar|tendenc|not a (?:promise|guarantee|verdict)|guarantee nahi|vaad[ae] nahi|वादा नहीं|गारंटी नहीं|संकेत|jhukaav|leaning|faisla nahi|can't tell you for sure|tay nahi hota/iu;
const FROM_CHART = /^\*\*(?:Aapka chart|Your chart|आपका चार्ट)\*\*\n[\s\S]*(?:kundali|chart|कुंडली|चार्ट)/iu;
const questions = (text) => (text.match(/\?/gu) ?? []).length;
/** What is wrong with a normal (plain) chart answer, if anything. */
const plainProblems = (text) => [!FROM_CHART.test(text) && "not from the chart", JARGON.test(text) && `term ${text.match(JARGON)?.[0]}`,
  questions(text) > 1 && "questions"].filter(Boolean);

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
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The career reading and the coming time in
    // everyday words: no ruler, house, planet, period name or date.
    assert.match(reply.text, /lagbhag agla ek saal mehnat aur dhairya ka samay hai/u, reply.text);
    assert.match(reply.text, /Yeh ishaara hai, guarantee nahi\./u, reply.text);
    assert.deepEqual(plainProblems(reply.text), [], reply.text);
    assert.doesNotMatch(reply.text, /\p{Script=Devanagari}/u, "stays in Roman script");
    assert.doesNotMatch(reply.text, /Rahul|15 August 2000|2000-08-15/u, "no saved name or birth date in the reading");
    assert.doesNotMatch(reply.text, /sirf ek tool hai|general guidance/u, reply.text);
  });
});

test("all 12 astrology rooms read career, money and relationship from the saved chart when asked without \"my\"", async () => {
  await offline(async (advance) => {
    assert.equal(astrologers.length, 12);
    const missed = [];
    const uncautioned = [];
    for (const { id } of astrologers) {
      for (const [message, topic] of [["Career ka batao", /career/iu], ["Money ka batao", /kamai|paisa|dhan|money/iu],
        ["Relationship ka batao", /rishta|partner|relationship/iu]]) {
        const reply = await ask(advance, id, message);
        // Owner review 28 Dec 2026: normal answers are plain; details on request.
        const problems = reply.model ? ["model"] : [!/^\*\*Aapka chart\*\*/u.test(reply.text) && "header", !topic.test(reply.text) && "topic",
          ...plainProblems(reply.text)].filter(Boolean);
        if (problems.length) missed.push(`${id} · ${message}: ${problems.join(", ")}: ${reply.text.slice(0, 120)}`);
        if (!reply.model && !CAUTION.test(reply.text)) uncautioned.push(`${id} · ${message}: ${reply.text}`);
      }
    }
    assert.deepEqual(missed, []);
    // Each reading carries its caution (it is an indication, not a promise).
    assert.deepEqual(uncautioned, []);
  });
});

test("other bare topic forms read the chart too; a capitalised Shaadi or Marriage is not someone's name", async () => {
  await offline(async (advance) => {
    for (const message of ["Career?", "Tell me about career", "Paisa kaisa rahega?", "Love life kaisi hai?",
      "Shaadi ke baare mein batao", "Marriage ke baare mein batao"]) {
      const reply = await ask(advance, "ai-astro-priya", message);
      assert.equal(reply.model, false, `${message}\n${reply.text}`);
      // Owner review 28 Dec 2026: normal answers are plain; details on request.
      assert.deepEqual(plainProblems(reply.text), [], `${message}\n${reply.text}`);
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
    const uncautioned = [];
    for (const { id } of astrologers) {
      for (const [message, shape] of ADVICE) {
        const reply = await ask(advance, id, message);
        // Owner review 28 Dec 2026: normal answers are plain; details on request.
        const problems = reply.model ? ["model"] : [!shape.test(reply.text) && "shape", ...plainProblems(reply.text),
          PROMISE.test(reply.text) && "promise"].filter(Boolean);
        if (problems.length) missed.push(`${id} · ${message}: ${problems.join(", ")}: ${reply.text.slice(0, 140)}`);
        if (!reply.model && !CAUTION.test(reply.text)) uncautioned.push(`${id} · ${message}: ${reply.text}`);
      }
    }
    assert.deepEqual(missed, []);
    assert.deepEqual(uncautioned, []);
  });
});

test("Priya: career guidance is a short, plain focus reading; a job-change question weighs the decision without predicting it", async () => {
  await offline(async (advance) => {
    const guidance = await ask(advance, "ai-astro-priya", "Mujhe career ke liye guidance chahiye");
    assert.equal(guidance.model, false, guidance.text);
    assert.match(guidance.text, /^\*\*Aapka chart\*\*\nUn kaamon par dhyan dijiye jinmein baatcheet, analysis aur business lage/u, guidance.text);
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The reason and the coming time in everyday
    // words, with no promise attached; no ruler, house, planet, period name or date.
    assert.match(guidance.text, /Kundali se wajah: aapki kundali ke hisaab se aapka career network, team aur fayda ke zariye sabse achha badhta hai/u, guidance.text);
    assert.match(guidance.text, /lagbhag agla ek saal mehnat aur dhairya ka samay hai/u, guidance.text);
    assert.match(guidance.text, /Yeh ishaara hai, guarantee nahi\./u, guidance.text);
    assert.deepEqual(plainProblems(guidance.text), [], guidance.text);
    assert.ok(guidance.text.length < 1400, `concise: ${guidance.text.length} chars`);
    assert.doesNotMatch(guidance.text, /\p{Script=Devanagari}/u);
    const decision = await ask(advance, "ai-astro-priya", "Naukri badalni chahiye kya?");
    assert.equal(decision.model, false, decision.text);
    // Owner review 28 Dec 2026: normal answers are plain; details on request (no "10th house ka malik … house 11").
    assert.match(decision.text, /^\*\*Aapka chart\*\*\nNaukri badalne ke faisle par: Aapki kundali kaam ko dosti aur milkar paane wale goals se jodti hai\.\n/u, decision.text);
    assert.deepEqual(plainProblems(decision.text), [], decision.text);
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
    // Owner review 28 Dec 2026: normal answers are plain; details on request. Each follow-up adds a new chart reading in
    // everyday words (no "(6th house) Saturn ke zimme"), a step and the caution, and asks one question.
    const shape = /^\*\*Aapka chart\*\*\nUpar wali reading se aage ek nayi baat: aapki kundali ko dekhkar lagta hai ki kaam ke maamle mein .+\n\nEk kadam: .+ Ise ishaara maaniye, vaada nahi\.\n\nAbhi kaam se juda kaunsa faisla mann mein hai\?$/u;
    for (const reply of [first, second, third]) assert.match(reply.text, shape, reply.text);
    assert.match(first.text, /kaam ke maamle mein nateeje dheere aate hain par tikte hain/u, first.text);
    assert.match(second.text, /kaam ke maamle mein aap pehal karte hain aur jaldi kadam uthate hain/u, second.text);
    assert.match(third.text, /kaam ke maamle mein mann ka haal aapke faislon par asar daal sakta hai/u, third.text);
    assert.notEqual(second.text, third.text);
    assert.notEqual(first.text, third.text);
    // Nothing from the reading is said again, and no follow-up repeats another.
    const shown = new Set(sentences(reading.text));
    for (const reply of [first, second, third]) {
      for (const sentence of sentences(reply.text)) assert.ok(!shown.has(sentence) || /ishaara|faisla mann/u.test(sentence), `repeated: ${sentence}`);
      assert.deepEqual(plainProblems(reply.text), [], reply.text);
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
        // Owner review 28 Dec 2026: normal answers are plain; details on request (a new chart reading in everyday words, not
        // "house … ke zimme").
        const problems = follow.model ? ["model"] : [!/reading se aage ek nayi baat|beyond the reading above|रीडिंग से आगे/u.test(follow.text) && "not new",
          !/(?:kundali|chart) ko dekhkar lagta hai|looking at your chart|(?:कुंडली|चार्ट) को देखकर/iu.test(follow.text) && "not from the chart",
          ...plainProblems(follow.text), !CAUTION.test(follow.text) && "no caution", PROMISE.test(follow.text) && "promise"].filter(Boolean);
        if (problems.length) missed.push(`${id} · ${turns[1]}: ${problems.join(", ")}: ${follow.text.slice(0, 120)}`);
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
      // Owner review 28 Dec 2026: normal answers are plain; details on request. The answer opens "Looking at your chart" /
      // "Aapki kundali (Aapke chart) ko dekhkar lagta hai ki"; with no planet names.
      for (const [message, lead] of [["Is business good for me?", /^\*\*Your chart\*\*\nLooking at your chart, business (?:gets some support|[^:\n]*emphasis[^:\n]*): /u],
        ["Kya business mere liye sahi rahega?", /^\*\*Aapka chart\*\*\nAap(?:ki kundali|ke chart) ko dekhkar lagta hai ki business (?:ko kuch saath milta hai|[^:\n]*zor[^:\n]*): /u]]) {
        const reply = await ask(advance, id, message);
        const problems = [reply.model && "model", !lead.test(reply.text) && "lead",
          /D10|D1\b|Dashamsha|kendra|trikona|upachaya|Whole-sign|Sidereal|\*\*Chart details\*\*|^- /mu.test(reply.text) && "jargon",
          JARGON.test(reply.text) && `term ${reply.text.match(JARGON)?.[0]}`,
          reply.text.length > 1100 && `long ${reply.text.length}`, (reply.text.match(/\?/gu) ?? []).length > 1 && "questions",
          !/not a verdict on success|success ka faisla nahi/u.test(reply.text) && "no limit"].filter(Boolean);
        if (problems.length) missed.push(`${id} · ${message}: ${problems.join(", ")}`);
      }
    }
    assert.deepEqual(missed, []);
  });
});

// Owner review 28 Dec 2026: normal answers are plain; details on request. The business answer gives the plain meanings
// without the planet names; an explicit chart-details request still shows the detailed view.
test("business: Priya's answer gives the plain meanings without planet names; asking for chart details still shows the detailed view", async () => {
  await offline(async (advance) => {
    const reply = await ask(advance, "ai-astro-priya", "Kya business mere liye sahi rahega?");
    assert.match(reply.text, /^\*\*Aapka chart\*\*\nAapki kundali ko dekhkar lagta hai ki business ko kuch saath milta hai: trade aur negotiation dosti aur milkar paane wale goals se juda hai, jise parampara iske liye madadgaar maanti hai\. Pahal aur risk wala pehlu shaant hai/u, reply.text);
    assert.deepEqual(plainProblems(reply.text), [], reply.text);
    assert.match(reply.text, /Ek practical kadam: Savings lagane se pehle real customers ke saath ek chhota offer test kijiye/u, reply.text);
    const hindi = await ask(advance, "ai-astro-priya", "मेरे लिए व्यापार अच्छा रहेगा?");
    assert.equal(hindi.model, false, hindi.text);
    assert.match(hindi.text, /^\*\*आपका चार्ट\*\*\nआपकी कुंडली को देखकर लगता है कि व्यापार को कुछ साथ मिलता है:/u, hindi.text);
    assert.deepEqual(plainProblems(hindi.text), [], hindi.text);
    const tech = await ask(advance, "ai-astro-hans", "Would software engineering suit me?");
    assert.equal(tech.model, false, tech.text);
    assert.match(tech.text, /^\*\*Your chart\*\*\nLooking at your chart, software and technology gets some support: /u, tech.text);
    assert.deepEqual(plainProblems(tech.text), [], tech.text);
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
      // Owner review 28 Dec 2026: normal answers are plain; details on request (the new fact in everyday words).
      ["Mera relationship kaisa hai?", "Relationship advice do", /^\*\*Aapka chart\*\*\nUpar wali reading se aage ek nayi baat: aapki kundali ko dekhkar lagta hai ki rishton ke maamle mein/u],
      ["Mera career kaisa rahega?", "Career guidance do", /^\*\*Aapka chart\*\*\nUpar wali reading se aage ek nayi baat: aapki kundali ko dekhkar lagta hai ki kaam ke maamle mein/u],
      ["How is my relationship looking?", "Relationship advice do", /^\*\*Your chart\*\*\nOne new thing beyond the reading above: looking at your chart, with relationships, /u],
      ["मेरा रिश्ता कैसा है?", "रिश्ते के लिए सलाह दीजिए", /^\*\*आपका चार्ट\*\*\nऊपर की रीडिंग से आगे एक नई बात: आपकी कुंडली को देखकर लगता है कि रिश्तों के मामले में/u],
    ]) {
      const [, reply] = await thread(advance, "ai-astro-priya", [opening, message]);
      assert.equal(reply.model, false, reply.text);
      assert.match(reply.text, lead, `${opening} → ${message}\n${reply.text}`);
      assert.deepEqual(plainProblems(reply.text), [], reply.text);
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
