import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCatalog } from "./catalog.mjs";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";

const { worker, ChatRoom } = await bundleWorker();
const roster = loadCatalog().manifest.consultants;
const profile = { dob: "2000-02-16", tob: "11:29", pob: "Prayagraj", latitude: 25.4358,
  longitude: 81.8463, timezone: "Asia/Kolkata", consultant_consent: 1, revision: 1 };
const setup = (id, options = {}) => fixture(worker, roster.filter((entry) => entry.id === id), {
  roomClass: ChatRoom, sharedProfile: true, privateKundali: true, chartSecurity: { mode: "local-v1" },
  profile: { ...profile }, ...options,
});

test("Western short follow-ups and a natal-plus-transits request keep all verified parts local", async () => {
  await offline(async () => {
    const id = "ai-astro-emma";
    const f = await setup(id);
    await f.chat(id, "Show my Western natal chart");
    const follow = await f.chat(id, "Sun, Moon and Rising?");
    assert.match(follow.text, /Rising\)[\s\S]*- Sun —[\s\S]*- Moon —/u);
    assert.match((await f.chat(id, "Explain that in more detail.")).text, /Western natal[\s\S]*separating motivation/u);
    const combined = await f.chat(id, "Show my natal chart and today's transits.");
    assert.match(combined.text, /Western natal[\s\S]*Transits/u);
    assert.equal(f.calls.length, 0);
  });
});

test("chart and consent turns preserve explicitly requested language", async () => {
  await offline(async () => {
    const priya = "ai-astro-priya";
    const a = await setup(priya);
    assert.match((await a.chat(priya, "Analyze my D10 career strengths in Hinglish.")).text, /Aapke sawal ke liye/u);
    const amara = "ai-numero-amara";
    const b = await setup(amara, { profile: { ...profile, consultant_consent: null } });
    assert.match((await b.chat(amara, "Calculate my Life Path. Reply in Hindi.")).text, /अनुमति/u);
    assert.match((await b.chat(amara, "Use my saved profile for this numerology reading")).text, /चिंतन/u);
    assert.equal(a.calls.length + b.calls.length, 0);
  });
});

test("an explicit Arabic session survives an English connective and accepts a subsequent explicit switch", async () => {
  await offline(async () => {
    const id = "ai-astro-fatima";
    const f = await setup(id);
    await f.chat(id, "Reply in Arabic. Explain lunar mansions.");
    const follow = await f.chat(id, "Can you expand on that idea?");
    assert.match(JSON.stringify(f.calls.at(-1).messages), /LANGUAGE: Reply in natural Arabic/u);
    assert.ok(follow.suggestions.length > 0 && follow.suggestions.every(({ label }) => /\p{Script=Arabic}/u.test(label)));
    await f.chat(id, "Reply in English. Explain the same idea.");
    assert.match(JSON.stringify(f.calls.at(-1).messages), /LANGUAGE: Use plain, everyday English/u);
  });
});

test("local Western synthesis and Dashamsha guidance use the displayed calculation", async () => {
  await offline(async () => {
    const emma = "ai-astro-emma";
    const a = await setup(emma);
    const western = await a.chat(emma, "Show my Western natal chart.");
    const sun = /- Sun — (\w+)/u.exec(western.text)?.[1];
    const moon = /- Moon — (\w+)/u.exec(western.text)?.[1];
    const rising = /- Ascendant \(Rising\) — (\w+)/u.exec(western.text)?.[1];
    assert.ok(sun && moon && rising);
    assert.ok(western.text.includes(`${sun} Sun`) && western.text.includes(`${moon} Moon`) && western.text.includes(`${rising} Rising`));
    const priya = "ai-astro-priya";
    const b = await setup(priya);
    const career = await b.chat(priya, "Analyze my D10 career strengths in Hinglish.");
    const lord = /House 10 .*?iska malik (\w+)/u.exec(career.text)?.[1];
    assert.ok(lord && career.text.includes(`Career chart (D10) mein 10th house ka malik ${lord}`), career.text);
    assert.match(career.text, /chhote project/u);
    const overview = await b.chat(priya, "Interpret my D1 and D9 charts. Reply in English.");
    assert.match(overview.text, /D1 lagna[\s\S]*Navamsha lagna/u);
    assert.equal(a.calls.length + b.calls.length, 0);
  });
});

test("Life Path interpretation uses the verified number and consent remains per reply in Spanish", async () => {
  await offline(async () => {
    const id = "ai-numero-amara";
    const f = await setup(id, { profile: { ...profile, consultant_consent: null } });
    const ask = await f.chat(id, "Calculate my Life Path in Spanish.");
    assert.match(ask.text, /una sola respuesta/u);
    const confirm = "Usa mi perfil guardado para esta lectura numerológica";
    const result = await f.chat(id, confirm);
    assert.match(result.text, /Life Path — (?:.*→ )?11[\s\S]*el 11 invita a explorar sensibilidad/u);
    assert.match((await f.chat(id, "What does it mean?")).text, /¿Puedo usar/u);
    assert.match((await f.chat(id, confirm + ". Reply in English.")).text, /11 invites reflection/u);
    assert.equal(f.calls.length, 0);
  });
});

test("Tarot focuses a retained spread and replaces repeated provider text with a grounded reflection", async () => {
  await offline(async () => {
    const id = "ai-tarot-sophia";
    const same = "We can use this as a prompt for careful reflection.";
    const f = await setup(id, { wires: [mockWire.reply(same), mockWire.reply(same)] });
    const first = await f.chat(id, "Draw a Celtic Cross");
    const spread = first.events.find(({ type }) => type === "tarot_spread");
    assert.equal(spread.cards.length, 10);
    const target = spread.cards[1];
    const follow = await f.chat(id, "What about the second card?");
    assert.ok(!follow.events.some(({ type }) => type === "tarot_spread"));
    assert.notEqual(follow.text, first.text);
    assert.ok(follow.text.includes(target.name) && follow.text.includes(target.position));
    assert.ok(follow.suggestions.some(({ label }) => label.includes("position")));
    const packet = f.calls[1].messages.find(({ content }) => content.includes("editorialMeaning"));
    assert.ok(packet.content.includes(target.id));
    const facts = JSON.parse(packet.content.split("\n")[1]).applicationTarotFacts;
    assert.deepEqual(facts.focusCardIds, [target.id]);
    assert.equal(facts.cards.length, 10);
  });
});

test("Alexander keeps the ACT method and offers a concrete step for a stated situation", async () => {
  await offline(async () => {
    const id = "ai-psych-alexander";
    const f = await setup(id);
    const answer = await f.chat(id, "Guide me through an ACT reflection for my team meeting.");
    assert.match(answer.text, /noticing the thought[\s\S]*rehearse your first sentence/u);
    assert.match(answer.text, /nonclinical/u);
    assert.equal(f.calls.length, 0);
  });
});


test("personal D1 and D9 comparison uses verified placements", async () => {
  await offline(async () => {
    const id = "ai-astro-priya";
    const f = await setup(id);

    const reply = await f.chat(
      id,
      "What is the difference between my D1 and D9 charts? Reply in English."
    );

    assert.match(reply.text, /D1 vs D9/);
    assert.match(reply.text, /D1 Ascendant:/);
    assert.match(reply.text, /D9 Ascendant:/);
    assert.match(reply.text, /D1 Moon:/);
    assert.match(reply.text, /D9 Moon:/);

    const snapshot = reply.events.find(e => e.type === "kundali_chart");
    assert.ok(snapshot);

    const d9 = snapshot.divisionalCharts.find(c => c.division === 9);
    assert.ok(d9);

    assert.ok(reply.text.includes(
      `D1 Ascendant: ${snapshot.chart.ascendantSign}`
    ));

    assert.ok(reply.text.includes(
      `D9 Ascendant: ${d9.ascendantSign}`
    ));
    for (const [name, chart] of [["D1", snapshot.chart], ["D9", d9]]) {
      const moon = chart.planets.find(({ planet }) => planet === "Moon");
      assert.ok(moon);
      assert.ok(reply.text.includes(`${name} Moon: ${moon.sign}, house ${moon.house}`));
    }

    assert.equal(f.calls.length, 0);
  });
});

test("planetary follow-ups keep the verified division and switch language without replaying private facts", async () => {
  await offline(async () => {
    const id = "ai-astro-priya";
    const f = await setup(id);
    const initial = await f.chat(id, "Show my Mars in D9. Reply in English.");
    const d9 = initial.events.find(({ type }) => type === "kundali_chart").divisionalCharts.find(({ division }) => division === 9);
    const mars = d9.planets.find(({ planet }) => planet === "Mars");
    const hindi = await f.chat(id, "हिंदी में जवाब दीजिए।");
    assert.match(hindi.text, /^\*\*आपका चार्ट\*\*/u);
    assert.ok(hindi.text.includes(`Mars — ${mars.sign}, घर ${mars.house}`));
    const more = await f.chat(id, "इसका क्या मतलब है?");
    assert.ok(more.text.includes(`यह घर ${mars.house} में है, इसलिए इसका असर`));
    assert.doesNotMatch(more.text, /D1 · Rashi/u);

    const fresh = await f.chat(id, "Where is my Jupiter? Reply in English.");
    const jupiter = fresh.events.find(({ type }) => type === "kundali_chart").chart.planets.find(({ planet }) => planet === "Jupiter");
    assert.ok(fresh.text.includes(`Jupiter — ${jupiter.sign}, house ${jupiter.house}`));
    assert.doesNotMatch(fresh.text, /D9 · Navamsha/u);
    assert.equal(f.calls.length, 0);

    await f.chat(id, "What is the meaning of a zodiac sign in general?");
    await f.chat(id, "Reply in Hindi.");
    assert.equal(f.calls.length, 2);
    assert.doesNotMatch(JSON.stringify(f.calls), /Navamsha lagna|Mars —|Jupiter —|Prayagraj/u);
  });
});

test("relationship and career guidance use the actual requested divisions", async () => {
  await offline(async () => {
    const id = "ai-astro-priya";
    const f = await setup(id);
    const relationship = await f.chat(id, "Explain my D9 relationships in English.");
    const chart = relationship.events.find(({ type }) => type === "kundali_chart");
    const d9 = chart.divisionalCharts.find(({ division }) => division === 9);
    const venus = d9.planets.find(({ planet }) => planet === "Venus");
    assert.ok(relationship.text.includes(`Venus in ${venus.sign} suggests`));
    assert.match(relationship.text, /In your D9, the ruler of the 7th house \(the house of partners\)/);
    assert.doesNotMatch(relationship.text, /D1 · Rashi|Vimshottari/u);
    const career = await f.chat(id, "Compare job and business using my D10 in English.");
    const d10 = chart.divisionalCharts.find(({ division }) => division === 10);
    const occupants = d10.planets.filter(({ house }) => house === 10);
    const saturn = d10.planets.find(({ planet }) => planet === "Saturn");
    assert.match(career.text, /Career comparison .*D10 · Dashamsha/u);
    for (const planet of occupants) assert.ok(career.text.includes(`${planet.planet} (${planet.sign})`));
    if (!occupants.length) assert.ok(career.text.includes(`Saturn (house ${saturn.house}, ${saturn.sign})`));
    assert.doesNotMatch(career.text, /D1 · Rashi|Vimshottari/u);
    assert.equal(f.calls.length, 0);

    const arjun = "ai-astro-arjun";
    const specialist = await setup(arjun);
    const planet = await specialist.chat(arjun, "Which house is my Saturn in D10? Reply in English.");
    assert.ok(planet.text.includes(`Saturn — ${saturn.sign}, house ${saturn.house}`));
    assert.match(planet.text, /verified Vedic engine uses Parashari astrology with the Lahiri sidereal zodiac/u);
    assert.doesNotMatch(planet.text, /these are .* D1 and D9 charts|D1 · Rashi|D9 · Navamsha|For your question/u);
    assert.equal(specialist.calls.length, 0);
  });
});
