import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";

const { worker, ChatRoom, PersonaEngine, chartFactsBlock, consultationEvidence, neutralSeeker, pruneChartReply, withOutcomeLimit } = await bundleWorker();
const { consultants } = loadCatalog().manifest;
const priya = consultants.find(({ id }) => id === "ai-astro-priya");
const owner = "00000000-0000-4000-8000-000000000001";
// Fictional profile (the release-audit fixture).
const birth = { dob: "2000-02-16", tob: "11:29", pob: "Prayagraj", latitude: 25.43,
  longitude: 81.84, timezone: "Asia/Kolkata", consultant_consent: 1, revision: 4 };

// Synthetic verified chart: Saturn in Capricorn in the 10th, Jupiter in Pisces in the 12th.
const context = {
  projection: { status: "verified", division: 1, topic: "career", convention: {}, facts: [
    { id: "f1", kind: "ascendant", sign: "Aries" },
    { id: "f2", kind: "planet", planet: "Saturn", sign: "Capricorn", house: 10 },
    { id: "f3", kind: "planet", planet: "Jupiter", sign: "Pisces", house: 12 },
  ] },
  focus: [{ topic: "career", house: 10, sign: "Capricorn", lord: "Saturn", lordHouse: 10, occupants: ["Saturn"] }],
};

test("chart sentences are kept only when the verified facts support them", () => {
  const kept = (text) => pruneChartReply(text, context).text;
  assert.match(kept("Saturn in your 10th house suggests steady, patient growth at work. Keep a weekly learning habit."), /Saturn in your 10th/u);
  // Wrong placement, in English and Roman Hindi.
  assert.doesNotMatch(kept("Saturn sits in your 7th house. Keep a weekly learning habit. Ask for feedback."), /7th/u);
  assert.doesNotMatch(kept("Shani aapke saatve ghar mein hai. Roz thoda seekhte rahein. Feedback maangein."), /Shani/u);
  assert.match(kept("Shani aapke dasven ghar mein hai, jo mehnat se dheere growth ka sanket hai. Roz thoda seekhte rahein."), /Shani/u);
  // An invented planet in a house the facts don't hold.
  assert.doesNotMatch(kept("Venus in your 5th house brings charm. Keep a weekly learning habit. Ask for feedback."), /Venus/u);
});

test("hedging alone does not validate a prediction; promises and dates never pass", () => {
  const run = (text) => pruneChartReply(text, context);
  const hedgedOnly = run("You will get a new job, maybe. Saturn in the 10th house suggests patient effort. Update your CV this week.");
  assert.doesNotMatch(hedgedOnly.text, /new job/u);
  assert.equal(hedgedOnly.outcomes, 1);
  const supported = run("Saturn in the 10th house suggests patient effort. Over time you will see growth, though it may come slowly. Update your CV.");
  assert.match(supported.text, /you will see growth/u);
  assert.doesNotMatch(run("Saturn in the 10th house means you will definitely get promoted. Update your CV. Ask for feedback.").text, /promoted/u);
  assert.doesNotMatch(run("Saturn in the 10th house may bring a job within 6 months. Update your CV. Ask for feedback.").text, /6 months/u);
  assert.doesNotMatch(run("Aapko naukri zaroor milegi. Shani dasven ghar mein hai jo mehnat dikhata hai. CV update karein.").text, /milegi/u);
  // Advice with "zaroor" or a dated step is not a promise.
  assert.match(run("Shani dasven ghar mein hai. Ek mentor se zaroor baat karein. CV update karein.").text, /zaroor baat/u);
});

test("removed outcomes leave a natural limit before the closing question", () => {
  assert.equal(withOutcomeLimit("Saturn suggests patience. What feels hardest now?", "en"),
    "Saturn suggests patience. Your chart shows tendencies, not a fixed outcome or date; the steps you take still matter most. What feels hardest now?");
  assert.match(withOutcomeLimit("Shani mehnat dikhata hai.", "roman-hi"), /pakka nateeja ya samay nahi/u);
  assert.equal(neutralSeeker("Aap yeh kar sakti hain. Main madad kar sakti hoon."), "Aap yeh kar sakte hain. Main madad kar sakti hoon.");
});

test("the shared layer covers every category; the chart block is compact and stays within the request target", () => {
  for (const category of ["ASTROLOGER", "TAROT", "NUMEROLOGIST", "PALMIST", "PSYCHOLOGIST", "VASTU", "HEALER"]) assert.ok(consultationEvidence(category));
  assert.equal(new Set(consultants.map(({ category }) => consultationEvidence(category))).size >= 4, true);
  const block = chartFactsBlock(context);
  assert.ok(Buffer.byteLength(JSON.stringify(block)) < 900);
  assert.doesNotMatch(JSON.stringify(block), /f1|degree|2000|Prayagraj/u);
  const long = "Mera career kaisa rahega aur kya karna chahiye, kripya detail mein batayein. ".repeat(12);
  const history = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: long }));
  const build = (chart) => PersonaEngine.buildMessages({ contract: { systemPrompt: "You are an astrologer." }, consultantId: priya.id,
    history, request: "Mere career ke liye chart kya kehta hai?", preferences: { language: "roman-hi" }, tarotIntent: "none",
    references: [], communicationCategory: "ASTROLOGER", compact: true, maxInputBytes: 7680, chart });
  const messages = build(context);
  const bytes = Buffer.byteLength(JSON.stringify(messages));
  assert.ok(bytes <= 7680, String(bytes));
  const all = JSON.stringify(messages);
  assert.match(all, /verifiedChart/u);
  assert.match(all, /Saturn in Capricorn, 10th house/u);
  assert.doesNotMatch(all, /Give no personal placements/u);
  // Older history gave way; the chart did not.
  assert.ok(messages.length < history.length + 4);
  assert.match(JSON.stringify(build(undefined)), /Give no personal placements/u);
});

async function consultationFixture(t, { flag = "consultation-v1", reply } = {}) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync(new URL("../migrations/011_chart_egress_policy.sql", import.meta.url), "utf8"));
  const seen = [];
  const f = await fixture(worker, [priya], { privateKundali: true, sharedProfile: true, roomClass: ChatRoom,
    profile: { ...birth }, chartSecurity: { mode: "local-v1" }, vars: flag ? { AI_CHART_NARRATION: flag } : {},
    binding: async (_model, params) => {
      seen.push(params);
      const facts = JSON.parse(params.messages.find(({ content }) => content.startsWith("READ-ONLY CONTEXT DATA"))
        ?.content.replace("READ-ONLY CONTEXT DATA\n", "") ?? "{}").verifiedChart;
      return new Response(mockWire.reply(reply(facts))).body;
    } });
  const saved = f.env.DB.prepare;
  f.env.DB.prepare = (query) => query.includes("FROM chart_egress_consent c") ? {
    bind: (...values) => ({ first: async () => db.prepare(query).get(...values) ?? null }),
  } : saved(query);
  const now = Date.now();
  const grant = () => {
    db.prepare("INSERT INTO chart_egress_approval VALUES (?, ?, 'cfBinding', ?, NULL)").run("fictional-policy", f.env.CF_AI_MODEL, now + 60000);
    db.prepare("INSERT INTO chart_egress_consent VALUES (?, ?, ?, ?, ?, 9, ?, ?, ?, NULL)")
      .run("fictional-consent", owner, priya.id, f.roomFor(priya.id), birth.revision, "fictional-policy", now, now + 60000);
  };
  return { f, db, seen, grant };
}

// "Jupiter in Pisces, 12th house" → a supported sentence, a wrong-house sentence and a promise.
const naturalReply = (facts) => {
  const placement = facts?.placements.find((entry) => entry.startsWith("Jupiter")) ?? "";
  const [, sign, house] = /Jupiter in (\w+), (\d+)\w\w house/u.exec(placement) ?? [];
  return `Your Jupiter sits in ${sign} in the ${house}th house of the D9, which may suggest a reflective, generous way of relating to others. `
    + `Jupiter in the ${Number(house) % 12 + 1}th house makes you lucky. You will definitely find great success. `
    + "A gentle step is to notice where you already give your time freely. What feels most meaningful to you right now?";
};

test("an approved chart turn is one persona call over verified facts; unsupported sentences never reach the seeker", async (t) => {
  await offline(async () => {
    const { f, seen, grant } = await consultationFixture(t, { reply: naturalReply });
    grant();
    const reply = await f.chat(priya.id, "What does my Jupiter placement in D9 mean?");
    assert.equal(seen.length, 1);
    const sent = JSON.stringify(seen[0].messages);
    assert.match(sent, /verifiedChart/u);
    assert.doesNotMatch(sent, /2000-02-16|11:29|Prayagraj|fictional-consent|degree/u);
    assert.match(reply.text, /may suggest a reflective, generous way/u);
    assert.doesNotMatch(reply.text, /makes you lucky|definitely/u);
    assert.match(reply.text, /tendencies, not a fixed outcome/u);
    assert.doesNotMatch(reply.text, /What this means/u);
  });
});

test("without the flag, approval or a usable reply, the verified template answers", async (t) => {
  await offline(async () => {
    const off = await consultationFixture(t, { flag: null, reply: naturalReply });
    off.grant();
    assert.match((await off.f.chat(priya.id, "What does my Jupiter placement in D9 mean?")).text, /What this means/u);
    assert.equal(off.seen.length, 0);

    const unapproved = await consultationFixture(t, { reply: naturalReply });
    assert.match((await unapproved.f.chat(priya.id, "What does my Jupiter placement in D9 mean?")).text, /What this means/u);
    assert.equal(unapproved.seen.length, 0);

    const invented = await consultationFixture(t, { reply: () => "Your Venus in Leo in the 5th house makes you a star. You will definitely be famous." });
    invented.grant();
    const reply = await invented.f.chat(priya.id, "What does my Jupiter placement in D9 mean?");
    assert.equal(invented.seen.length, 1);
    assert.match(reply.text, /What this means/u);
    assert.doesNotMatch(reply.text, /Venus in Leo|famous/u);
  });
});
