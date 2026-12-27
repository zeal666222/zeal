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
  // Work and money both appear for a mixed question; an overview names what stands out (work and money).
  assert.match(text, /\*\*(?:Work|Kaam|काम):\*\*/u, where);
  assert.match(text, /\*\*(?:Money|Paisa|पैसा):\*\*/u, where);
  if (VEDIC.has(c.id)) assert.match(text, /20 (?:Jun|जून) 2027/u, `${where}\nVedic rooms give the current period from the engine`);
  else assert.doesNotMatch(text, /dasha|daur|दौर/iu, `${where}\nno periods in a Western room`);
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
    assert.match(savings.text, /Bachat thodi mehnat maangti hai/u, savings.text);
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
