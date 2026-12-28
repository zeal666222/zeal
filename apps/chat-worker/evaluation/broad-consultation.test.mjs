// Broad and mixed-topic chart questions (Priya production screenshots, 27 Dec 2026). Before (0fe494b and f54bd7e):
// - "Meri kundli dekh ke mere liye kuch suggest karo madam ji" got the D1 placement list and house explanations.
// - "Mera kuch batao financial related and job" got D2 (Hora) and D10 (Dashamsha) house-by-house blocks.
// Neither question had a consultation of its own, so both fell through to the placement renderer. Now: a short
// overview (or one line per topic asked) from the verified readings, the current period in Vedic rooms, one step and
// one question; placements only when the seeker asks for the chart details. All 12 astrologers; fictional profile only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const astrologers = consultants.filter((c) => c.category === "ASTROLOGER");
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const CONSENT = "Confirm: you can use my saved birth details";
const VEDIC = new Set(["ai-astro-arjun", "ai-astro-devika", "ai-astro-priya", "ai-astro-rohan", "ai-astro-swati"]);
const hindi = (c) => c.supportedLanguages.includes("Hindi");
// What the placement renderer prints: a chart heading, a planet list, a house-by-house line.
const DUMP = /\*\*D(?:1|2|9|10) · |Aapke chart mein grah|Planets in your chart|आपके चार्ट में ग्रह|^- House \d+ \(|^- Lagna —|^- (?:Sun|Moon|Mars|Mercury|Jupiter|Venus|Saturn) — /mu;
const QUESTION = /\?\s*$/u;
const NO_PROMISE = /\b(?:guarantee[ds]?|will definitely|you will (?:get|become|earn)|pakka|zaroor milega|निश्चित रूप से)\b/iu;
const words = (text) => text.split(/\s+/u).filter(Boolean).length;
// Owner review 28 Dec 2026: normal answers are plain; details on request. No planet, sign, house, ruler, divisional
// chart, period name or date in a normal answer; the coming time is a plain trend.
const JARGON = /\b(?:Sun|Moon|Mercury|Venus|Mars|Jupiter|Saturn|Rahu|Ketu|Aries|Taurus|Gemini|Cancer|Leo|Virgo|Libra|Scorpio|Sagittarius|Capricorn|Aquarius|Pisces)\b|\bD-?\d{1,2}\b|\b(?:house|ghar) \d|\d(?:st|nd|rd|th) house|\b(?:lagna|dasha|mahadasha|antardasha|vimshottari|combust|debilitat\w*|neech|ka malik|ruler of|rules your|Chart details)\b|\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}|विंशोत्तरी|दशा|लग्न|शनि|बुध|का मालिक/iu;
const TREND = /lagbhag agla ek saal|roughly the next year|लगभग अगला एक साल/u;
const CAUTION = /ishaar|tendenc|not a (?:promise|guarantee)|guarantee nahi|vaad[ae] nahi|वादा नहीं|गारंटी नहीं|संकेत/iu;

const BROAD = (c) => hindi(c) ? ["Meri kundli dekh ke mere liye kuch suggest karo madam ji", "Meri kundali mein kya important hai?"]
  : ["Can you look at my chart and suggest something?", "What does my chart say?"];
const MIXED = (c) => hindi(c) ? ["Mera kuch batao financial related and job", "मेरी कुंडली देखकर पैसे और नौकरी के बारे में बताइए"]
  : ["Tell me about my money and career", "What does my chart say about my finances and my job?"];

async function room(id) {
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile: { ...profile },
    binding: async () => new Response(mockWire.reply("Scripted consultant reply.")).body });
  return f;
}

async function conversation(advance, id, turns) {
  const f = await room(id);
  const replies = [];
  for (const message of [CONSENT, ...turns]) {
    for (let k = 0; k < 3; k++) advance();
    await f.refreshAuth();
    const before = f.calls.length;
    const reply = await f.chat(id, message);
    replies.push({ message, text: reply.text, model: f.calls.length > before });
  }
  return replies.slice(1);
}

function assertConsultation(c, { message, text, model }, kind) {
  const where = `${c.id} "${message}":\n${text}`;
  assert.equal(model, false, `${where}\nanswered locally from the verified chart`);
  assert.match(text, /^\*\*(?:Aapka chart|Your chart|आपका चार्ट)\*\*\n/u, where);
  assert.doesNotMatch(text, DUMP, `${where}\nno placement list or house-by-house block`);
  assert.doesNotMatch(text, /\*\*Chart details\*\*/u, `${where}\nno chart-details block unless asked`);
  assert.ok(words(text) <= 190, `${where}\nbrief: ${words(text)} words`);
  assert.match(text, QUESTION, `${where}\nends with one focused question`);
  assert.equal((text.match(/\?/gu) ?? []).length, 1, `${where}\none question`);
  assert.doesNotMatch(text, NO_PROMISE, `${where}\nno promised outcome`);
  // Owner review 28 Dec 2026: normal answers are plain; details on request. Work and money both appear for a mixed
  // question, and an overview names what stands out (work and money), in everyday words rather than labelled blocks.
  assert.doesNotMatch(text, JARGON, `${where}\nno chart terms in a normal answer`);
  assert.match(text, /career|work|kaam|करियर|काम/iu, where);
  assert.match(text, /kamai|earning|income|कमाई/iu, where);
  if (VEDIC.has(c.id)) {
    assert.match(text, TREND, `${where}\nVedic rooms give the coming time as a plain trend`);
    assert.match(text, CAUTION, `${where}\nthe trend is an indication, not a promise`);
  } else assert.doesNotMatch(text, /dasha|daur|दौर/iu, `${where}\nno periods in a Western room`);
  if (kind === "broad") assert.match(text, /(?:work, money or relationships|kaam, paisa ya rishte|काम, पैसा या रिश्ते)/u, where);
}

test("Priya production cases: a broad request and a mixed money-and-job question get a short consultation, not a chart dump", async () => {
  await offline(async (advance) => {
    const priya = consultants.find(({ id }) => id === "ai-astro-priya");
    const [broad] = await conversation(advance, priya.id, ["Meri kundli dekh ke mere liye kuch suggest karo madam ji"]);
    assertConsultation(priya, broad, "broad");
    assert.match(broad.text, /^\*\*Aapka chart\*\*\nZaroor\. Aapki kundali dekhi/u, broad.text);
    const [mixed] = await conversation(advance, priya.id, ["Mera kuch batao financial related and job"]);
    assertConsultation(priya, mixed, "mixed");
    assert.doesNotMatch(mixed.text, /Hora|Dashamsha|D2|D10/u, "divisional charts stay hidden unless asked");
    assert.match(mixed.text, /naukri karte hain, apna kaam karte hain, ya padhai/u, "asks about the seeker's work situation");
  });
});

test("all 12 astrologers: broad and mixed-topic questions get the short consultation in their language", async () => {
  await offline(async (advance) => {
    for (const c of astrologers) {
      for (const message of BROAD(c)) assertConsultation(c, (await conversation(advance, c.id, [message]))[0], "broad");
      for (const message of MIXED(c)) assertConsultation(c, (await conversation(advance, c.id, [message]))[0], "mixed");
    }
  });
});

test("chart details stay available: asked up front, or asked after the short consultation", async () => {
  await offline(async (advance) => {
    for (const id of ["ai-astro-priya", "ai-astro-arjun"]) {
      for (const message of ["Mera paisa aur job detail mein batao", "Paisa aur job ke chart details dikhao", "Mera D2 aur D10 chart dikhao"]) {
        const [reply] = await conversation(advance, id, [message]);
        assert.equal(reply.model, false, `${id} ${message}`);
        assert.match(reply.text, /\*\*D2 · Hora/u, `${id} ${message}:\n${reply.text}`);
        assert.match(reply.text, /\*\*D10 · Dashamsha/u, `${id} ${message}`);
      }
      const [, mixedDetails] = await conversation(advance, id, ["Mera kuch batao financial related and job", "Iske chart details dikhao"]);
      // The facts behind the money-and-work answer: earning, savings, spending and the 10th house, from the D1.
      assert.equal(mixedDetails.model, false, mixedDetails.text);
      assert.match(mixedDetails.text, /\*\*Chart details\*\*[\s\S]*11th house[\s\S]*10th house/u, `${id}: details after the mixed answer:\n${mixedDetails.text}`);
      const [, broadDetails] = await conversation(advance, id, ["Meri kundli dekh ke mere liye kuch suggest karo", "Iske chart details dikhao"]);
      assert.match(broadDetails.text, /\*\*D1 · Rashi/u, `${id}: details after the overview:\n${broadDetails.text}`);
      // "Meri kundli dikhao" asks for the chart itself, so it keeps the chart view.
      const [shown] = await conversation(advance, id, ["Meri kundli dikhao"]);
      assert.match(shown.text, /\*\*D1 · Rashi/u, `${id}: ${shown.text}`);
    }
  });
});

test("answering the overview's question with one topic gives that topic's reading", async () => {
  await offline(async (advance) => {
    const [, work] = await conversation(advance, "ai-astro-priya", ["Meri kundli dekh ke mere liye kuch suggest karo madam ji", "Kaam"]);
    assert.equal(work.model, false, work.text);
    assert.match(work.text, /career/iu, work.text);
    const [, money] = await conversation(advance, "ai-astro-devika", ["Meri kundli dekh ke mere liye kuch suggest karo", "Paisa"]);
    assert.equal(money.model, false, money.text);
    assert.match(money.text, /kamai|कमाई|earning/u, money.text);
    const [, love] = await conversation(advance, "ai-astro-ananya", ["Can you look at my chart and suggest something?", "relationships please"]);
    assert.equal(love.model, false, love.text);
    assert.match(love.text, /relationship|partner/iu, love.text);
  });
});

test("after the mixed answer, the seeker's work situation and a savings question are answered from the same chart", async () => {
  await offline(async (advance) => {
    const [, situation, savings] = await conversation(advance, "ai-astro-priya",
      ["Mera kuch batao financial related and job", "Naukri karta hoon", "Aur savings?"]);
    assert.equal(situation.model, false, situation.text);
    assert.match(situation.text, /Naukri mein/u, situation.text);
    assert.equal(savings.model, false, savings.text);
    // The mixed reply showed only the earning line, so the savings point is still new here.
    // Owner review 28 Dec 2026: normal answers are plain; details on request (the sentence may follow a plain lead-in).
    assert.match(savings.text, /[Bb]achat thodi mehnat maangti hai/u, savings.text);
    assert.doesNotMatch(savings.text, JARGON, savings.text);
  });
});

test("single-topic questions keep their own consultations", async () => {
  await offline(async (advance) => {
    const [money] = await conversation(advance, "ai-astro-priya", ["Paise ke maamle mein meri kundli kya kehti hai?"]);
    assert.match(money.text, /^\*\*Aapka chart\*\*\nSeedhi baat:/u, money.text);
    const [career] = await conversation(advance, "ai-astro-priya", ["Agle kuch mahino mein career ke liye mujhe kis cheez par focus karna chahiye?"]);
    assert.match(career.text, /Un kaamon par dhyan dijiye/u, career.text);
    assert.doesNotMatch(career.text, /\*\*(?:Kaam|Paisa):\*\*/u, "not the mixed format");
  });
});

// Priya live retest (28 Dec 2026, after e098023): the broad overview already gave work and money, then "Mera financial
// aur job ke baare mein batao" got the same Kaam and Paisa lines in the other order, with the same period and the same
// step. Now the reply says briefly that both were covered, adds chart details the overview did not give, and asks which
// topic to go into. A first mixed question in a fresh room keeps the full short consultation (tests above).
const ACK = /upar wali reading mein baat ho chuki hai|ऊपर वाली रीडिंग में बात हो चुकी है|in the reading just above/u;
// The overview's content sentences (topic lines, period, step): none may come back in the follow-up.
const contentSentences = (text) => text.split("\n").filter((line) => /^\*\*(?:Kaam|Paisa|Work|Money|काम|पैसा):\*\*|^(?:Abhi ka daur|अभी का दौर|Right now|Ek chhota kadam|एक छोटा कदम|One small step):/u.test(line))
  .flatMap((line) => line.replace(/^\*\*[^*]+:\*\*\s*|^[^:]+:\s*/u, "").split(/(?<=[.?!।])\s+/u)).map((s) => s.trim()).filter((s) => words(s) >= 5);
function assertBuildsOn(c, overview, followUp) {
  const where = `${c.id} "${followUp.message}" after the overview:\n${followUp.text}`;
  assert.equal(followUp.model, false, `${where}\nanswered locally from the verified chart`);
  assert.match(followUp.text, /^\*\*(?:Aapka chart|Your chart|आपका चार्ट)\*\*\n/u, where);
  assert.match(followUp.text, ACK, `${where}\nsays briefly that both topics were covered`);
  for (const sentence of contentSentences(overview.text)) assert.ok(!followUp.text.includes(sentence), `${where}\nrepeats: ${sentence}`);
  assert.doesNotMatch(followUp.text, /Abhi ka daur|अभी का दौर|Right now:|Ek chhota kadam|एक छोटा कदम|One small step/u, `${where}\nno period or step again`);
  assert.doesNotMatch(followUp.text, DUMP, `${where}\nno placement list`);
  assert.match(followUp.text, /\?\s*$/u, `${where}\nends with a question`);
  assert.equal((followUp.text.match(/\?/gu) ?? []).length, 1, `${where}\none question`);
  assert.match(followUp.text.split("\n").at(-1), /(?:paisa ya kaam|kaam ya paisa|पैसा या काम|काम या पैसा|money or work|work or money)/u, `${where}\nasks which to explore`);
  assert.ok(words(followUp.text) <= 120, `${where}\nbrief: ${words(followUp.text)} words`);
  assert.doesNotMatch(followUp.text, NO_PROMISE, where);
  // Owner review 28 Dec 2026: normal answers are plain; details on request. The follow-up still adds something new from
  // the chart, now in everyday words: at least one sentence that is not the acknowledgement, the caution or the question.
  assert.doesNotMatch(followUp.text, JARGON, `${where}\nno chart terms in a normal answer`);
  const details = followUp.text.replace(/^\*\*[^*]+\*\*\n/u, "").split(/(?<=[.?!।])\s+|\n+/u).map((s) => s.trim())
    .filter((s) => words(s) >= 5 && !ACK.test(s) && !CAUTION.test(s) && !/\?$/u.test(s));
  assert.ok(details.length >= 1, `${where}\nadds something new from the chart`);
  return details;
}

test("Priya: after the broad overview, “Mera financial aur job ke baare mein batao” builds on it instead of repeating it", async () => {
  await offline(async (advance) => {
    const priya = consultants.find(({ id }) => id === "ai-astro-priya");
    const [overview, followUp] = await conversation(advance, priya.id,
      ["Meri kundli dekh ke mere liye kuch suggest karo madam ji", "Mera financial aur job ke baare mein batao"]);
    assertConsultation(priya, overview, "broad");
    const details = assertBuildsOn(priya, overview, followUp);
    // Owner review 28 Dec 2026: normal answers are plain; details on request (no "House 2 par Mars ki nazar").
    assert.ok(details.length >= 1, followUp.text);
    assert.match(followUp.text, /^\*\*Aapka chart\*\*\nPaisa aur kaam par upar wali reading mein baat ho chuki hai/u, followUp.text);
  });
});

test("all 12 astrologers: money and work asked again after the overview are never the same reading reordered", async () => {
  await offline(async (advance) => {
    for (const c of astrologers) {
      const [overview, followUp, again] = await conversation(advance, c.id, [BROAD(c)[0], MIXED(c)[0], MIXED(c)[1]]);
      const first = assertBuildsOn(c, overview, followUp);
      // Asked a third time, differently worded: still no repeat, and not the same details as the turn before.
      const second = assertBuildsOn(c, overview, again);
      for (const line of second) assert.ok(!first.includes(line), `${c.id}: the same detail again:\n${again.text}`);
    }
  });
});

test("only topics the earlier reading covered count: relationships, chart details or a fresh room still get their readings", async () => {
  await offline(async (advance) => {
    const priya = consultants.find(({ id }) => id === "ai-astro-priya");
    // Relationships were not in the overview: the mixed reading answers them.
    const [, love] = await conversation(advance, priya.id, ["Meri kundli dekh ke mere liye kuch suggest karo", "Paisa aur rishte ke baare mein batao"]);
    assert.doesNotMatch(love.text, ACK, love.text);
    // Owner review 28 Dec 2026: normal answers are plain; details on request (no "**Rishte:**" block label).
    assert.match(love.text, /^\*\*Aapka chart\*\*\nAapki kundali se paisa aur rishte, dono chhote mein\./u, love.text);
    assert.match(love.text, /partner|rishte/u, love.text);
    assert.doesNotMatch(love.text, JARGON, love.text);
    // Chart details asked after the overview keep the D2 and D10 placements.
    const [, details] = await conversation(advance, priya.id, ["Meri kundli dekh ke mere liye kuch suggest karo", "Mera paisa aur job detail mein batao"]);
    assert.doesNotMatch(details.text, ACK, details.text);
    assert.match(details.text, /\*\*D10 · Dashamsha/u, details.text);
    // After a single-topic career reading, money and work together still get the mixed reading (money was not covered).
    const [, mixed] = await conversation(advance, priya.id, ["Mera career kaisa hai?", "Mera financial aur job ke baare mein batao"]);
    assert.doesNotMatch(mixed.text, ACK, mixed.text);
    // Owner review 28 Dec 2026: normal answers are plain; details on request (no "**Paisa:**" block label).
    assert.match(mixed.text, /^\*\*Aapka chart\*\*\nAapki kundali se paisa aur kaam, dono chhote mein\./u, mixed.text);
    assert.match(mixed.text, /kamai/u, mixed.text);
  });
});

// Priya live retest (28 Dec 2026, after 5abfaf2): after the new money detail ("House 2 par Mars ki nazar…"), "Paisa par
// detail mein batao—simple words mein iska mere liye practical matlab kya hai?" went back to the older generic money
// reading and its 30-day expense step. Now a "simple words" / "practical meaning" follow-up explains the detail just
// given, for the topic named.
const OLD_MONEY = /30 din|30 days|30 दिन|kamai ke raaste dikhte|kamai aur bachat dono ke raaste|har kharch phone mein/u;
const EXPLAIN = (c) => hindi(c) ? "Paisa par detail mein batao—simple words mein iska mere liye practical matlab kya hai?"
  : "Tell me more about the money part: in simple words, what does it mean for me practically?";

test("Priya: “simple words … practical matlab” after the new money detail explains that money detail, not the old money reading", async () => {
  await offline(async (advance) => {
    const [, details, explained, kaam] = await conversation(advance, "ai-astro-priya", ["Meri kundli dekh ke mere liye kuch suggest karo madam ji",
      "Mera financial aur job ke baare mein batao", "Paisa par detail mein batao—simple words mein iska mere liye practical matlab kya hai?",
      "Aur kaam ka practical matlab?"]);
    // Owner review 28 Dec 2026: normal answers are plain; details on request. The money detail and its explanation are in
    // everyday words: the meaning ("aap pehal karte hain") without the planet, then the practical line.
    assert.doesNotMatch(details.text, JARGON, details.text);
    assert.equal(explained.model, false, explained.text);
    assert.match(explained.text, /^\*\*Aapka chart\*\*\n[^\n]*Paise ke maamle mein aap pehal karte hain/u, explained.text);
    assert.match(explained.text, /\nPractical matlab: Paise se juda koi bada faisla lene se pehle ek din rukiye/u, explained.text);
    assert.doesNotMatch(explained.text, JARGON, explained.text);
    assert.doesNotMatch(explained.text, OLD_MONEY, `no return to the older money reading:\n${explained.text}`);
    assert.doesNotMatch(explained.text, /\*\*Kaam:\*\*|Rahu/u, `only the money detail was asked:\n${explained.text}`);
    assert.doesNotMatch(explained.text, NO_PROMISE, explained.text);
    assert.ok(words(explained.text) <= 80, `brief: ${words(explained.text)} words`);
    // The work detail from the same reply, when asked about next.
    assert.match(kaam.text, /^\*\*Aapka chart\*\*\n[^\n]*Kaam ke maamle mein/u, kaam.text);
    assert.doesNotMatch(kaam.text, JARGON, kaam.text);
  });
});

test("all 12 astrologers: a simple-words follow-up explains the money detail just given, in the room's language", async () => {
  await offline(async (advance) => {
    for (const c of astrologers) {
      const [, details, explained] = await conversation(advance, c.id, [BROAD(c)[0], MIXED(c)[0], EXPLAIN(c)]);
      const where = `${c.id}:\n${details.text}\n---\n${explained.text}`;
      assert.equal(explained.model, false, where);
      assert.doesNotMatch(explained.text, OLD_MONEY, where);
      // Owner review 28 Dec 2026: normal answers are plain; details on request. The practical line starts its own line,
      // and neither reply names a planet or house.
      assert.match(explained.text, /(?:^|\n)(?:Practical matlab|In practice|व्यावहारिक मतलब): /u, where);
      assert.doesNotMatch(details.text, JARGON, where);
      assert.doesNotMatch(explained.text, JARGON, where);
    }
  });
});

test("without that reply, “simple words” about money keeps the money reading's own first step", async () => {
  await offline(async (advance) => {
    const [, simple] = await conversation(advance, "ai-astro-priya", ["Mera paisa kaisa rahega?", "Simple words mein samjhao"]);
    assert.equal(simple.model, false, simple.text);
    assert.match(simple.text, /Simple words mein: /u, simple.text);
    assert.doesNotMatch(simple.text, /Upar wali \w+ ki baat/u, simple.text);
  });
});
