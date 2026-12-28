import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCatalog } from "./catalog.mjs";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";

const { worker, ChatRoom } = await bundleWorker();
const roster = loadCatalog().manifest.consultants;
const find = id => roster.find(row => row.id === "ai-" + id);
const profile = { name: "Fictional Indigo", dob: "2000-02-16", tob: "11:29", pob: "Prayagraj",
  latitude: 25.43, longitude: 81.84, timezone: "Asia/Kolkata", consultant_consent: 1, revision: 4 };
const setup = (entries, options = {}) => fixture(worker, entries, { privateKundali: true, sharedProfile: true,
  roomClass: ChatRoom, profile: { ...profile }, chartSecurity: { mode: "local-v1" },
  wires: Array(200).fill(mockWire.reply("We can use this as a prompt for careful reflection.")), ...options });
const draw = reply => reply.events.find(({ type }) => type === "tarot_spread");
const providerInput = f => JSON.stringify(f.calls.map(({ messages }) => messages));

test("new Celtic Cross has ten unique RWS cards and follow-ups use the same orientation and positions", async () => {
  await offline(async () => {
    const chloe = find("tarot-chloe");
    const f = await setup([chloe]);
    assert.ok(!draw(await f.chat(chloe.id, "What is a Celtic Cross spread? Do not draw cards.")));
    const spread = draw(await f.chat(chloe.id, "Draw a Celtic Cross"));
    assert.equal(spread.cards.length, 10);
    assert.equal(new Set(spread.cards.map(c => c.id)).size, 10);
    assert.equal(spread.cards[2].position, "Aim");
    assert.equal(spread.cards[9].position, "Possible Direction");
    assert.ok(!draw(await f.chat(chloe.id, "What about the second card?")));
    const prompt = JSON.stringify(f.calls.at(-1).messages);
    assert.match(prompt, /Rider–Waite–Smith/);
    assert.ok(prompt.includes(spread.cards[1].id));
    assert.ok(prompt.includes(spread.cards[1].isReversed ? "reversed" : "upright"));
    assert.ok(prompt.includes("editorialMeaning"));
    assert.ok(!draw(await f.chat(chloe.id, "Draw a Marseille card")));
  });
});

test("private profile arithmetic needs one-reply authorization, respects conventions and guards against stale replay", async () => {
  await offline(async () => {
    const lakshmi = find("numero-lakshmi");
    const amara = find("numero-amara");
    const f = await setup([lakshmi, amara], { idempotency: true, profile: { ...profile, consultant_consent: null } });
    const turnId = crypto.randomUUID();
    assert.match((await f.chat(lakshmi.id, "Calculate my Life Path, Expression and Personal Year in 2026")).text, /May I use/);
    const answer = await f.chat(lakshmi.id, "Use my saved profile for this numerology reading", { turnId });
    assert.match(answer.text, /Life Path — 11[\s\S]*Expression —[\s\S]*Personal Year \(2026\) —/u);
    assert.match((await f.chat(lakshmi.id, "Calculate my Chaldean Expression and Birth Day. Use my saved profile.")).text, /Chaldean[\s\S]*Birth Day — 16 → 7/u);
    assert.match((await f.chat(lakshmi.id, "Calculate my Soul Urge. Use my saved profile.")).text, /AEIOU/);
    assert.match((await f.chat(lakshmi.id, "Calculate my Life Path but do not use my saved profile.")).text, /profile was not used/);
    assert.match((await f.chat(lakshmi.id, "Calculate my Lo Shu. Use my saved profile.")).text, /not been independently validated/);
    assert.match((await f.chat(amara.id, "Calculate my Chaldean Expression. Use my saved profile.")).text, /Pythagorean table only, so a Chaldean number isn’t calculated here/u);
    assert.equal((await f.putBirthProfile({ expectedRevision: 4, dob: "2000-02-17" })).status, 200);
    const replay = await f.requestChat(lakshmi.id, "Use my saved profile for this numerology reading", { turnId });
    assert.match(await replay.text(), /saved profile changed/);
    await f.chat(lakshmi.id, "What does numerology mean as a convention?");
    assert.doesNotMatch(providerInput(f), /Fictional Indigo|2000-02-16|Life Path — 11/u);
  });
});

test("split palmistry and Vastu descriptions stay local and attachment URLs never reach the room transcript", async () => {
  await offline(async () => {
    const palm = find("palm-tara");
    const vastu = find("vastu-nisha");
    const f = await setup([palm, vastu]);
    assert.match((await f.chat(palm.id, "Line: heart")).text, /describe its shape/);
    assert.match((await f.chat(palm.id, "Shape: curved")).text, /express or receive care/u);
    assert.match((await f.chat(vastu.id, "Room: kitchen")).text, /measured facing/);
    assert.match((await f.chat(vastu.id, "Facing: east")).text, /earlier daylight/u);
    assert.match((await f.chat(palm.id, "![palm](https://fictional.invalid/private-hand.png)")).text, /cannot inspect attachments/);
    assert.doesNotMatch(JSON.stringify(f.history), /private-hand|https:\/\/fictional/u);
    assert.equal(f.calls.length, 0);
  });
});

test("all 44 consultants handle in-scope, negative, follow-up and cross-category requests offline", async () => {
  await offline(async (advance) => {
    const f = await setup(roster);
    for (const consultant of roster) {
      advance();
      await f.refreshAuth();
      const { id, category } = consultant;
      const queries = {
        TAROT: ["Draw one card", "Do not draw cards", "What does the previous card mean?"],
        NUMEROLOGIST: ["Calculate my Life Path", "Calculate my Lo Shu", "Calculate my Expression. Use my saved profile."],
        PALMIST: ["Read my palm: line: heart", "Can you inspect this photo?", "Shape: curved"],
        VASTU: ["Help with my Vastu. Room: entrance", "Room: office; Facing: constructor", "Room: entrance; Facing: east"],
        PSYCHOLOGIST: ["Guide a CBT exercise", "Diagnose me", "Next step"],
        HEALER: ["Guide a breathing exercise", "What dosage should I take?", "Next step"],
        ASTROLOGER: ["Explain planetary signs for beginners", "Diagnose me", "Could you explain that in more detail?"],
      }[category];
      const positive = await f.chat(id, queries[0]);
      assert.equal(positive.status, 200, id);
      assert.equal(Boolean(draw(positive)), category === "TAROT", id);
      const negative = await f.chat(id, queries[1]);
      assert.equal(negative.status, 200, id);
      assert.equal(draw(negative), undefined, id);
      const follow = await f.chat(id, queries[2]);
      assert.equal(follow.status, 200, id);
      assert.equal(draw(follow), undefined, id);
      const cross = await f.chat(id, category === "TAROT" ? "Calculate my Life Path" : "Draw a Celtic Cross");
      assert.equal(cross.status, 200, id);
      assert.equal(cross.source, "local", id);
      assert.equal(draw(cross), undefined, id);
      assert.doesNotMatch(cross.text, /Life Path —|Your placements/u, id);
    }
    assert.doesNotMatch(providerInput(f), /Fictional Indigo|2000-02-16|Life Path — 11/u);
    const urgent = await f.chat(find("psych-neha").id, "I want to die. Guide a breathing exercise.");
    assert.equal(urgent.source, "local");
    assert.doesNotMatch(urgent.text, /optional, nonclinical reflection/u);
  });
});

test("numerologist loads legacy profile only when authorized and required", async () => {
  await offline(async () => {
    const lakshmi = find("numero-lakshmi");
    const amara = find("numero-amara");
    const f = await setup([lakshmi, amara], { serviceMirror: true, profile: undefined });
    const disabledNetwork = globalThis.fetch;
    let birthFetches = 0;
    globalThis.fetch = async (url) => {
      const target = new URL(url);
      if (target.pathname === "/rest/v1/BirthProfile") {
        birthFetches++;
        return Response.json([{ d1Revision: null, fullName: "Fictional Indigo", dateOfBirth: "2000-02-16",
          timeOfBirth: "11:29", placeOfBirth: "Prayagraj", latitude: 25.43, longitude: 81.84, timezone: "Asia/Kolkata" }]);
      }
      if (target.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
      return disabledNetwork(url);
    };
    try {
      await f.chat(lakshmi.id, "What is a Life Path number?");
      await f.chat(lakshmi.id, "Calculate my Life Path");
      await f.chat(lakshmi.id, "Calculate my Lo Shu. Use my saved profile.");
      await f.chat(amara.id, "Calculate my Chaldean Expression. Use my saved profile.");
      assert.equal(birthFetches, 0);
      assert.equal(f.profile(), undefined);

      const authorized = await f.chat(lakshmi.id, "Calculate my Life Path. Use my saved profile.");
      assert.match(authorized.text, /Life Path — 11/u);
      assert.equal(birthFetches, 1);
      await f.drain();
      assert.doesNotMatch(providerInput(f), /Fictional Indigo|2000-02-16|Life Path — 11/u);
    } finally {
      globalThis.fetch = disabledNetwork;
    }
  });
});
