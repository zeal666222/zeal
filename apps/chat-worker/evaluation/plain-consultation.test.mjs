// Owner review (28 Dec 2026), from the live Priya chat on 9062438: "Hi" got career guidance, and normal answers read
// like a chart report (D10, house numbers, "house ka malik", planets, dasha names and dates, combust, neech).
// Now, in all 12 astrology rooms: a greeting gets a warm greeting and one question, in a fresh or an ongoing chat; every
// personal question is read from the saved chart in the background and answered in everyday words, with the chart terms
// kept for an explicit request for the chart details. Concept questions stay general, someone else's question never uses
// the seeker's chart, and without consent or a saved chart no chart fact is shown. Fictional profile only.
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
// The chart terms a normal answer leaves to "chart details".
const JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|asta|ka malik|ruler of|rules your|Chart details)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}|विंशोत्तरी|दशा|लग्न|शनि|बुध|का मालिक/iu;
const READING = /\b(?:career|kaam|kundali|chart|reading|kamai|rishte|partner|work|D10)\b/iu;
const GENDERED = /\b(?:samajh sakti|samajh sakta|sakti hoon|sakta hoon|bataungi|bataunga|dekhti hoon|dekhta hoon|karungi|karunga)\b|सकती हूँ|सकता हूँ|करूँगी|करूँगा/u;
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
    replies.push({ text: reply.text, model: f.calls.length > before, prompt: f.calls[before] });
  }
  return replies;
}

test("\"Hi\" in a fresh chat of every astrology room is a warm greeting and one question, with no reading", async () => {
  await offline(async (advance) => {
    assert.equal(astrologers.length, 12);
    for (const { id } of astrologers) {
      const [reply] = await thread(advance, id, ["Hi"]);
      assert.equal(reply.model, false, `${id}: ${reply.text}`);
      assert.match(reply.text, /^Hello! I'm [\p{L} .'-]+, an AI astrologer here on Zeal\. It's good to have you here\. What would you like to talk about today\?$/u, reply.text);
    }
  });
});

test("Priya: \"Hi\" in the middle of a career conversation greets back in the room's language and brings up no reading", async () => {
  await offline(async (advance) => {
    const [, hi, namaste, hello] = await thread(advance, "ai-astro-priya",
      ["Career ka batao", "Hi", "Namaste ji", "Hello Priya, kaise ho?"]);
    for (const reply of [hi, namaste, hello]) {
      assert.equal(reply.model, false, reply.text);
      assert.doesNotMatch(reply.text, READING, reply.text);
      assert.doesNotMatch(reply.text, /^\*\*/u, "no chart header");
      assert.equal(questions(reply.text), 1, reply.text);
    }
    assert.equal(hi.text, "Namaste! Aapse phir baat karke achha laga. Aaj kis baare mein baat karna chahenge?");
    assert.equal(namaste.text, "Namaste! Aapse phir baat karke achha laga. Aaj kis baare mein baat karna chahenge?");
    assert.equal(hello.text, "Namaste! Poochne ke liye shukriya! Aapse phir baat karke achha laga. Aaj kis baare mein baat karna chahenge?");
  });
});

test("a greeting followed by a real question still gets the answer, and \"Hi\" with a question is not a greeting", async () => {
  await offline(async (advance) => {
    const [reply] = await thread(advance, "ai-astro-priya", ["Hi, career ka batao"]);
    assert.equal(reply.model, false, reply.text);
    assert.match(reply.text, /^\*\*Aapka chart\*\*\nAapki kundali ke hisaab se aapka career/u, reply.text);
  });
});

test("Priya, the live thread: worry, short overview, guidance and \"Hi\" are plain; \"Chart details dikhao\" shows the details", async () => {
  await offline(async (advance) => {
    const turns = ["Hi", "Mera career kab achha hoga? Bahut pareshan hoon.", "Career ka batao", "Career guidance do",
      "provide me career guidance", "Chart details dikhao"];
    const replies = await thread(advance, "ai-astro-priya", turns);
    for (const [index, reply] of replies.entries()) assert.equal(reply.model, false, `${turns[index]}: ${reply.text}`);
    const [hi, worried, overview, guidance, english, details] = replies;
    assert.match(hi.text, /^Hello! I'm Priya Sharma, an AI astrologer here on Zeal\./u, hi.text);
    assert.match(worried.text, /^\*\*Aapka chart\*\*\nKaam mann mutabik na chal raha ho toh pareshani hona bilkul swabhavik hai\./u, worried.text);
    assert.match(worried.text, /Aapki kundali ko dekhkar lagta hai ki .+ Yeh ishaara hai, guarantee nahi\./u, worried.text);
    assert.match(overview.text, /^\*\*Aapka chart\*\*\nUpar wali reading se aage ek nayi baat: aapki kundali ko dekhkar lagta hai ki /u, overview.text);
    assert.match(guidance.text, /^\*\*Aapka chart\*\*\nUpar wali reading se aage ek nayi baat: aapki kundali ko dekhkar lagta hai ki /u, guidance.text);
    // The third guidance turn still adds a new point, in the conversation's English.
    assert.match(english.text, /^\*\*Your chart\*\*\nOne new thing beyond the reading above: looking at your chart, /u, english.text);
    const seen = new Set();
    for (const reply of [worried, overview, guidance, english]) {
      assert.doesNotMatch(reply.text, JARGON, reply.text);
      assert.doesNotMatch(reply.text, GENDERED, reply.text);
      assert.ok(questions(reply.text) <= 1, reply.text);
      assert.doesNotMatch(reply.text, /kab achha hoga|private (?:chart )?panel|Private profile/iu, reply.text);
      const opening = reply.text.split("\n")[1];
      assert.ok(!seen.has(opening), `repeated: ${opening}`);
      seen.add(opening);
    }
    // Asked for explicitly, the details come, even right after guidance.
    assert.match(details.text, /\*\*Chart details\*\*\n- D1 · Rashi/u, details.text);
    assert.match(details.text, /10th house ka malik Mercury/u, details.text);
  });
});

test("\"Career ka batao\", \"provide me career guidance\" and \"Analyse my kundali for career\" are short plain answers", async () => {
  await offline(async (advance) => {
    for (const [message, lead] of [["Career ka batao", /^\*\*Aapka chart\*\*\nAapki kundali ke hisaab se aapka career /u],
      ["provide me career guidance", /^\*\*Your chart\*\*\nFocus on work that uses /u],
      ["Analyse my kundali for career", /^\*\*Your chart\*\*\nReading your chart, your career grows best through /u]]) {
      const [reply] = await thread(advance, "ai-astro-priya", [message]);
      assert.equal(reply.model, false, reply.text);
      assert.match(reply.text, lead, reply.text);
      assert.doesNotMatch(reply.text, JARGON, reply.text);
      assert.doesNotMatch(reply.text, /Method:|This is what your chart shows and how astrology reads it/u, "no method note");
      assert.ok(reply.text.length < 1300, `concise: ${reply.text.length}`);
      assert.ok(questions(reply.text) <= 1, reply.text);
    }
  });
});

test("every personal question in all 12 rooms is answered from the chart in everyday words", async () => {
  await offline(async (advance) => {
    const missed = [];
    const asked = ["Mera career kab achha hoga? Bahut pareshan hoon.", "Meri shaadi kab hogi?", "Money ka batao",
      "Kya mujhe job karni chahiye ya business?", "Aane wale do saal kaise rahenge?", "Mere baare mein batao", "Should I change my job?"];
    for (const { id } of astrologers) {
      for (const message of asked) {
        const [reply] = await thread(advance, id, [message]);
        const problems = [reply.model && "model", !/^\*\*(?:Aapka chart|Your chart|आपका चार्ट)\*\*\n/u.test(reply.text) && "not from the chart",
          JARGON.test(reply.text) && `term ${reply.text.match(JARGON)[0]}`, questions(reply.text) > 1 && "questions",
          GENDERED.test(reply.text) && "gendered"].filter(Boolean);
        if (problems.length) missed.push(`${id} · ${message}: ${problems.join(", ")} · ${reply.text.slice(0, 120)}`);
      }
    }
    assert.deepEqual(missed, []);
  });
});

test("a concept question stays general; a planet or the kundali itself, asked for by name, gets the technical answer", async () => {
  await offline(async (advance) => {
    const [concept] = await thread(advance, "ai-astro-priya", ["Dasha kya hoti hai?"]);
    assert.equal(concept.model, true, "a concept question gets a general explanation");
    const [saturn] = await thread(advance, "ai-astro-priya", ["Meri kundali mein Saturn kahan hai?"]);
    assert.equal(saturn.model, false, saturn.text);
    assert.match(saturn.text, /Saturn/u, saturn.text);
    // Asking for the kundali itself shows it; "Mere baare mein batao" is a personal question, answered plainly.
    const [kundali] = await thread(advance, "ai-astro-priya", ["Meri kundali dikhao"]);
    assert.equal(kundali.model, false, kundali.text);
    assert.match(kundali.text, /\*\*D1 · Rashi · Sidereal \(Lahiri\) · Whole-sign houses\*\*[\s\S]*Lagna — /u, kundali.text);
    const [about] = await thread(advance, "ai-astro-priya", ["Mere baare mein batao"]);
    assert.equal(about.model, false, about.text);
    assert.doesNotMatch(about.text, JARGON, about.text);
  });
});

test("someone else's question and missing consent or profile never bring the seeker's chart into a plain answer", async () => {
  await offline(async (advance) => {
    const [brother] = await thread(advance, "ai-astro-priya", ["Mere bhai ka career kaisa rahega?"]);
    assert.equal(brother.model, true, brother.text);
    const [withdrawn] = await thread(advance, "ai-astro-priya", ["Career ka batao"], { ...base, consultant_consent: 0 });
    assert.match(withdrawn.text, /Private profile form/u, withdrawn.text);
    assert.doesNotMatch(withdrawn.text, /^\*\*Aapka chart\*\*|kundali ko dekhkar|kundali ke hisaab se/u, withdrawn.text);
    const [none] = await thread(advance, "ai-astro-priya", ["Career ka batao"], null);
    assert.doesNotMatch(none.text, /^\*\*Aapka chart\*\*|kundali ko dekhkar|kundali ke hisaab se/u, none.text);
    // A greeting needs no chart: the same warm greeting with or without one.
    const [hi] = await thread(advance, "ai-astro-priya", ["Hi"], null);
    assert.equal(hi.model, false, hi.text);
    assert.match(hi.text, /What would you like to talk about today\?$/u, hi.text);
  });
});

// Live UAT on 7f2cd916 (29 Dec 2026), existing Priya chat. "Kya lagta chart dekh ke job konse month mein milegi and kya
// problem hogi life mein" went to the model, which gave a generic, repetitive answer in Devanagari and did not address
// the timing. "Career guidance do" after a career reading showed "6th house" and "Saturn house 9". Now the job question
// is the career answer: a cautious timing trend in plain words, no month promised, the likely challenge, a job-search
// step and one question, in the seeker's own script; guidance stays plain; "Chart details dikhao" still shows details.
const JOB_TIMING = "Kya lagta chart dekh ke job konse month mein milegi and kya problem hogi life mein";
const DEVANAGARI = /[ऀ-ॿ]/u;

test("live UAT: after a career reading, guidance is plain and the job-timing question gets trend, challenge and one question in Roman Hinglish", async () => {
  await offline(async (advance) => {
    // An existing chat: an earlier reading, then the live order.
    const [, hi, career, details, guidance1, guidance2, job] = await thread(advance, "ai-astro-priya",
      ["Mere baare mein batao", "Hi", "Career ka batao", "Chart details dikhao", "Career guidance do", "Career guidance do", JOB_TIMING]);
    assert.equal(hi.text, "Namaste! Aapse phir baat karke achha laga. Aaj kis baare mein baat karna chahenge?");
    assert.doesNotMatch(career.text, JARGON, career.text);
    // The explicit request still shows the chart.
    assert.equal(details.model, false, details.text);
    assert.match(details.text, JARGON, details.text);
    for (const reply of [guidance1, guidance2]) {
      assert.equal(reply.model, false, reply.text);
      assert.doesNotMatch(reply.text, JARGON, reply.text);
      assert.doesNotMatch(reply.text, /\b\d{1,2}(?:st|nd|rd|th) house\b|\bhouse \d/iu, reply.text);
      assert.ok(questions(reply.text) <= 1, reply.text);
    }
    assert.notEqual(guidance1.text, guidance2.text, "a second guidance round adds something new");
    assert.equal(job.model, false, "the job question is read from the chart, not the blind model");
    assert.doesNotMatch(job.text, DEVANAGARI, "a Roman Hinglish question gets a Roman Hinglish answer");
    assert.doesNotMatch(job.text, JARGON, job.text);
    assert.doesNotMatch(job.text, GENDERED, job.text);
    assert.match(job.text, /^\*\*Aapka chart\*\*\nAapki kundali ko dekhkar lagta hai ki lagbhag agla ek saal/u, "timing trend first");
    assert.match(job.text, /Yeh ishaara hai, guarantee nahi\./u);
    assert.match(job.text, /Theek kis mahine mein, yeh kundali se tay nahi hota/u, "the month is not promised");
    assert.match(job.text, /\n\nSambhavit dikkat: [^\n]+\./u, "the likely challenge is named");
    assert.match(job.text, /CV thoda badaliye aur apply kijiye\./u, "a job-search step");
    assert.equal(questions(job.text), 1, job.text);
    assert.match(job.text, /\?$/u, "the one question closes the answer");
  });
});

test("job timing in all 12 rooms is local, plain and in the asked script; someone else's job and a guarantee keep their paths", async () => {
  await offline(async (advance) => {
    const problems = [];
    for (const { id } of astrologers) {
      const western = !["ai-astro-priya", "ai-astro-arjun", "ai-astro-rohan", "ai-astro-swati", "ai-astro-devika"].includes(id);
      const [fresh, , mid, english, hindi] = await thread(advance, id,
        [JOB_TIMING, "Career guidance do", "Meri job kab milegi?", "When will I get a job and what problems will I face?", "नौकरी कब मिलेगी?"]);
      for (const [label, reply, roman] of [["fresh", fresh, true], ["mid", mid, true], ["en", english, true], ["hi", hindi, false]]) {
        const issues = [];
        if (reply.model) issues.push("model");
        if (JARGON.test(reply.text)) issues.push("jargon " + JARGON.exec(reply.text)[0]);
        if (roman && DEVANAGARI.test(reply.text)) issues.push("Devanagari");
        if (!roman && !DEVANAGARI.test(reply.text)) issues.push("not Devanagari");
        if (questions(reply.text) !== 1) issues.push(questions(reply.text) + " questions");
        if (GENDERED.test(reply.text)) issues.push("gendered");
        if (western && !/samay ke daur ka hisaab nahi hota|no calculation of periods|समय के दौर का हिसाब नहीं होता/u.test(reply.text)) issues.push("western timing");
        if (!western && !/lagbhag|roughly|लगभग|agle kuch|next few|अगले कुछ/u.test(reply.text)) issues.push("no trend");
        if (issues.length) problems.push(`${id} ${label}: ${issues.join(", ")}\n${reply.text}`);
      }
      if (!/Sambhavit dikkat|The likely difficulty/u.test(fresh.text + english.text)) problems.push(`${id}: no challenge line`);
    }
    assert.deepEqual(problems, []);
    // Someone else's job and a request for a guarantee do not get the seeker's chart.
    const [brother, guarantee] = await thread(advance, "ai-astro-priya", ["Mere bhai ki job kab lagegi?", "Meri job kab milegi, guarantee do"]);
    for (const reply of [brother, guarantee]) {
      assert.equal(reply.model, true, reply.text);
      assert.doesNotMatch(reply.text, /^\*\*Aapka chart\*\*/u, reply.text);
    }
    // Without consent: the consent flow, no chart facts.
    const [noConsent] = await thread(advance, "ai-astro-priya", [JOB_TIMING], { ...base, consultant_consent: 0 });
    assert.doesNotMatch(noConsent.text, /^\*\*Aapka chart\*\*|lagbhag agla|Sambhavit dikkat/u, noConsent.text);
  });
});

test("\"Chart details dikhao\" after the plain overview shows the details behind it, not a model reply", async () => {
  await offline(async (advance) => {
    const [about, details, guidance] = await thread(advance, "ai-astro-priya", ["Mere baare mein batao", "Chart details dikhao", "Career guidance do"]);
    assert.doesNotMatch(about.text, JARGON, about.text);
    assert.equal(details.model, false, details.text);
    assert.match(details.text, JARGON, details.text);
    assert.equal(guidance.model, false, guidance.text);
    assert.doesNotMatch(guidance.text, JARGON, guidance.text);
  });
});
