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
    const b = await setup(amara);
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
    assert.match(JSON.stringify(f.calls.at(-1).messages), /LANGUAGE: Use natural English/u);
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
    const lord = /Bhav 10 .*?swami (\w+)/u.exec(career.text)?.[1];
    assert.ok(lord && career.text.includes(`D10 ke dasve bhav ke swami ${lord}`), career.text);
    assert.match(career.text, /chhote project/u);
    const overview = await b.chat(priya, "Interpret my D1 and D9 charts. Reply in English.");
    assert.match(overview.text, /D1 lagna[\s\S]*Navamsha lagna/u);
    assert.equal(a.calls.length + b.calls.length, 0);
  });
});

test("Life Path interpretation uses the verified number and consent remains per reply in Spanish", async () => {
  await offline(async () => {
    const id = "ai-numero-amara";
    const f = await setup(id);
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
