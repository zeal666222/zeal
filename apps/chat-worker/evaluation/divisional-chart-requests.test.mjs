import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCatalog } from "./catalog.mjs";
import { productionVars } from "./production-env.mjs";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";

const { worker, ChatRoom, interpretationIntent, classifyPrivateIntake } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
// Synthetic profile only.
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Synthetic seeker",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };

async function ask(room, text) {
  const calls = [];
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionVars().CF_AI_MODEL, vars: productionVars(),
    serviceMirror: true, profile: { ...profile },
    binding: async (_m, params) => { calls.push(params); return new Response(mockWire.reply("A general model reply.")).body; } });
  await f.refreshAuth();
  const reply = await f.chat(room, text);
  return { reply, calls, chart: reply.events.find(({ type }) => type === "kundali_chart") };
}

test("every divisional chart request, including \"D10 bhi kar do\", opens that chart without a model call (live, 30 Dec 2026)", async () => {
  await offline(async () => {
    for (const room of ["ai-astro-rohan", "ai-astro-priya"]) for (const [text, division] of [
      ["D2 vala chart bana do mera", 2], ["D3 banado plz", 3], ["D7 bana do", 7], ["D12 bhi bana do plz mera bohot urgent hai", 12],
      ["D10 bhi kar do", 10], ["D10 kar dijiye", 10], ["D9 bhi kar do", 9],
    ]) {
      const { reply, calls, chart } = await ask(room, text);
      assert.equal(calls.length, 0, `${room}: ${text}`);
      assert.match(reply.text, new RegExp(`\\*\\*D${division}(?: · |\\*\\*)`, "u"), `${room}: ${text}`);
      assert.ok(chart, `${room}: ${text} opens the chart panel`);
    }
  });
});

test("the chat reply is a short summary; the panel snapshot carries the full divisional chart", async () => {
  await offline(async () => {
    const { reply, chart } = await ask("ai-astro-rohan", "D2 vala chart bana do mera");
    // An overview lists the lagna and the Moon only (topicPlanets): the full placements stay in the panel.
    const listed = reply.text.split("\n").filter((line) => /^- (?:Lagna|Ascendant|Sun|Moon|Mars|Mercury|Jupiter|Venus|Saturn|Rahu|Ketu) — /u.test(line));
    assert.deepEqual(listed.map((line) => line.split(" — ")[0]), ["- Lagna", "- Moon"]);
    assert.deepEqual(chart.divisionalCharts.map(({ division }) => division).sort((a, b) => a - b), [2, 3, 7, 9, 10, 12]);
    const d2 = chart.divisionalCharts.find(({ division }) => division === 2);
    assert.equal(d2.planets.length, 9);
    // A D10 request reads career: the 10th house, its lord and the career significators, not only the Moon.
    const d10 = (await ask("ai-astro-rohan", "D10 bhi kar do")).reply.text;
    assert.match(d10, /House 10 /u);
    assert.doesNotMatch(d10, /- Moon — /u);
  });
});

test("\"kar do\" counts as a chart request only when a chart is named", () => {
  for (const text of ["meditation kar do", "career ke liye kuch kar do", "kuch upay kar do"]) assert.equal(interpretationIntent(text, undefined, true, false, true), null, text);
  assert.equal(interpretationIntent("D10 चार्ट कर दो", undefined, true, false, true)?.intent.tools?.[0], "d10");
});

test("the web chat draws the requested D1, D9 and D10 chart from these real replies (contract with apps/web)", async () => {
  const { createRequire } = await import("node:module");
  const { readFileSync } = await import("node:fs");
  const ts = createRequire(import.meta.url)("typescript");
  const source = readFileSync(new URL("../../web/lib/chat/private-kundali.ts", import.meta.url), "utf8");
  const web = { exports: {} };
  new Function("module", "exports", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(web, web.exports);
  const { requestedChartDivision, selectPrivateKundaliChart, inlineChartFor } = web.exports;
  await offline(async () => {
    for (const room of ["ai-astro-priya", "ai-astro-rohan"]) for (const [text, division] of [
      ["Make D1 chart", "D1"], ["Create d9 chart", "D9"], ["D9 chart banao", "D9"], ["D10 bhi kar do", "D10"], ["Create my D9 chart", "D9"],
      ["D9 चार्ट बनाओ", "D9"], ["मेरा D10 चार्ट बनाओ", "D10"],
    ]) {
      const { reply, chart } = await ask(room, text);
      assert.equal(requestedChartDivision(reply.text, text), division, `${room}: ${text}`);
      // The inline chart is the snapshot's own division: same ascendant the reply's text was built from.
      const drawn = selectPrivateKundaliChart(chart, division);
      assert.ok(drawn?.planets.length === 9, `${room}: ${text}`);
      // Every placement the reply lists is the drawn chart's own.
      const lines = [...reply.text.matchAll(/^- (\w+) — (\w+), (?:house|घर) (\d+)$/gmu)];
      assert.ok(lines.length, `${room}: ${text}`);
      // Bound to the snapshot it was read from, the reply is drawn; bound to an earlier revision, it stays text.
      assert.equal(inlineChartFor(reply.text, division, chart, 3, 3), drawn, `${room}: ${text}`);
      assert.equal(inlineChartFor(reply.text, division, chart, 4, 3), null, `${room}: ${text}`);
      for (const [, planet, sign, house] of lines) {
        assert.deepEqual(drawn.planets.filter((p) => p.planet === planet).map((p) => [p.sign, p.house]), [[sign, Number(house)]], `${room}: ${text} ${planet}`);
      }
    }
    // A question answered from the chart, not a chart request, keeps the text-only reply.
    const moon = await ask("ai-astro-priya", "What does my moon mean?");
    assert.equal(requestedChartDivision(moon.reply.text, "What does my moon mean?"), null);
  });
});

// "D9 chart bana ke dena" (live, 30 Dec 2026) got a general explanation of D9: "bana dena", "bana ke do" and
// "bana ke dena" were not request verbs. One shared verb list now serves both classifiers.
const MAKE_VARIANTS = [
  ["D9 chart bana ke dena", 9], ["D9 chart bana dena", 9], ["D9 chart bana ke do", 9], ["D9 chart banake dena", 9],
  ["D1 chart bana ke dena", 1], ["D2 bana dena", 2], ["D3 chart bana ke do", 3], ["D7 bana dijiye", 7],
  ["D10 chart bana ke dena", 10], ["D12 bana ke de", 12], ["D10 kar ke dena", 10],
  ["D9 चार्ट बना के देना", 9], ["D9 चार्ट बना दीजिए", 9],
];
const NOT_A_CHART_REQUEST = [
  "D9 chart mat banao", "D9 chart banao mat", "D9 chart bana ke dena mat", "D9 chart bana ke mat dena", "D9 mat banao",
  "D10 chart bana dena nahi", "D9 चार्ट मत बनाओ", "D9 चार्ट बना के मत देना",
  "What is a D9 chart?", "D9 chart kya hota hai", "D9 chart kaise banate hain?", "D9 chart ka matlab kya hai",
];

test("\"bana dena\", \"bana ke do\" and \"bana ke dena\" ask for the chart, for every supported division", () => {
  for (const [text, division] of MAKE_VARIANTS) {
    const intent = interpretationIntent(text, undefined, true, false, true);
    assert.equal(intent?.kind, "interpret", text);
    assert.deepEqual(intent.intent.tools ?? [`d${intent.intent.division}`], [`d${division}`], text);
    assert.equal(classifyPrivateIntake(text, null, false, true)?.kind, "start", text);
  }
});

test("negated make requests and questions about what a chart is stay out of chart generation", () => {
  for (const text of NOT_A_CHART_REQUEST) {
    assert.equal(interpretationIntent(text, undefined, true, false, true), null, text);
    assert.notEqual(classifyPrivateIntake(text, null, false, true)?.kind, "start", text);
  }
});

test("\"D9 chart bana ke dena\" gets the verified chart reply and the web chat draws it (live, 30 Dec 2026)", async () => {
  const { createRequire } = await import("node:module");
  const { readFileSync } = await import("node:fs");
  const ts = createRequire(import.meta.url)("typescript");
  const source = readFileSync(new URL("../../web/lib/chat/private-kundali.ts", import.meta.url), "utf8");
  const web = { exports: {} };
  new Function("module", "exports", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(web, web.exports);
  const { requestedChartDivision, inlineChartFor } = web.exports;
  await offline(async () => {
    for (const room of ["ai-astro-priya", "ai-astro-rohan"]) for (const [text, division] of [
      ["D9 chart bana ke dena", "D9"], ["D9 chart bana dena", "D9"], ["D10 chart bana ke do", "D10"], ["D2 bana dena", "D2"],
    ]) {
      const { reply, calls, chart } = await ask(room, text);
      assert.equal(calls.length, 0, `${room}: ${text}`);
      assert.equal(requestedChartDivision(reply.text, text), division, `${room}: ${text}`);
      assert.ok(inlineChartFor(reply.text, division, chart, 3, 3), `${room}: ${text}`);
    }
    // A negated request is not answered with a chart.
    const { reply } = await ask("ai-astro-priya", "D9 chart bana ke dena mat");
    assert.equal(requestedChartDivision(reply.text, "D9 chart bana ke dena mat"), null);
  });
});
