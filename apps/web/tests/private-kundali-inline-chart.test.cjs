// "Create D1/D9/D10 chart": the chat shows the requested division of the verified snapshot inline and the panel
// switches to it. The reply heading only picks the division; placements come from the snapshot, never reply text.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");

function load() {
  const source = readFileSync(resolve(__dirname, "../lib/chat/private-kundali.ts"), "utf8");
  const { outputText } = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 } });
  const loaded = { exports: {} };
  new Function("module", "exports", "require", outputText)(loaded, loaded.exports, require);
  return loaded.exports;
}
const { requestedChartDivision, requestedChartDivisions, selectPrivateKundaliChart, inlineChartFor, bindChartReplies, parseChartReplyRevisions, replyMatchesChart, PRIVATE_CHART_LABELS } = load();

// Synthetic chart facts: distinct ascendants so each division is identifiable.
const facts = (ascendantSign) => ({ ascendantSign, ascendantDegree: 1, houses: [], planets: [{ planet: "Moon", sign: ascendantSign, house: 1 }] });
const snapshot = {
  provenance: { status: "verified", method: "parashari" }, chart: facts("D1-sign"),
  divisionalCharts: [2, 3, 7, 9, 10, 12].map((division) => ({ division, ...facts(`D${division}-sign`) })),
};
const VEDIC = " · Sidereal (Lahiri) · Whole-sign houses";
const replies = {
  D1: "**D1**\nAapke chart mein grah\n- Lagna — X\n",
  D9: "**D9**\nYour placements\n- Ascendant — X\n",
  D10: `**Aapka chart**\n**D10 · Dashamsha${VEDIC}**\n**Aapke sawal ke liye**\n`,
  myD9: `**Your chart**\n**D9 · Navamsha${VEDIC}**\nYour placements\n`,
  overview: `**Your chart**\n**D1 · Rashi${VEDIC}**\nYour placements\n`,
};

test("D1, D9 and D10 chart requests resolve to that division of the verified snapshot", () => {
  for (const [request, reply, division] of [
    ["Make D1 chart", replies.D1, "D1"], ["Create D9 chart", replies.D9, "D9"], ["D9 chart banao", replies.D9, "D9"],
    ["D10 bhi kar do", replies.D10, "D10"], ["Create my D9 chart", replies.myD9, "D9"], ["D9 चार्ट बनाओ", replies.D9, "D9"],
    ["navamsha chart bana do", replies.D9, "D9"],
  ]) {
    assert.equal(requestedChartDivision(reply, request), division, request);
    assert.equal(selectPrivateKundaliChart(snapshot, division).ascendantSign, `${division}-sign`, request);
  }
  assert.equal(PRIVATE_CHART_LABELS.D10, "Dashamsha (D10)");
});

test("no inline chart without a chart request, for an unavailable chart, or for an unverified snapshot", () => {
  // A personal question answered from the chart keeps the text-only reply.
  assert.equal(requestedChartDivision(replies.overview, "What does my moon mean?"), null);
  assert.equal(requestedChartDivision(replies.D9, undefined), null);
  // The worker's "not available in this consultant's tools" line has no method suffix.
  assert.equal(requestedChartDivision("**Aapka chart**\n**D10 · Dashamsha**\nIs consultant ke verified tools mein available nahi hai.", "D10 bhi kar do"), null);
  // A general model reply that only mentions a chart is not a chart reply.
  assert.equal(requestedChartDivision("Your D9 chart is available in your private chart panel.", "D10 chart"), null);
  // Placements never come from text: an unverified or Western snapshot gives no divisional chart to draw.
  assert.equal(selectPrivateKundaliChart({ ...snapshot, provenance: { status: "unverified", method: "parashari" } }, "D10"), null);
  assert.equal(selectPrivateKundaliChart({ ...snapshot, provenance: { status: "verified", method: "western-tropical-placidus" } }, "D9"), null);
});

test("each chart reply is paired with the seeker's message just before it", () => {
  const me = "seeker";
  const messages = [
    { id: "1", senderId: me, content: "Make D1 chart" }, { id: "2", senderId: "ai", content: replies.D1 },
    { id: "3", senderId: me, content: "What does my moon mean?" }, { id: "4", senderId: "ai", content: replies.overview },
    { id: "5", senderId: me, content: "Create d9 chart" }, { id: "6", senderId: "ai", content: replies.D9 },
    { id: "7", senderId: me, content: "D10 bhi kar do" }, { id: "8", senderId: "ai", content: replies.D10 },
    { id: "9", senderId: "ai", content: replies.D9 }, // a second consultant message has no request of its own
  ];
  assert.deepEqual([...requestedChartDivisions(messages, (m) => m.senderId === me)], [["2", "D1"], ["6", "D9"], ["8", "D10"]]);
});

test("ChatInterface draws the inline chart from the verified snapshot and moves the panel to it", () => {
  const ui = readFileSync(resolve(__dirname, "../components/session/ChatInterface.tsx"), "utf8");
  assert.match(ui, /requestedChartDivisions\(messages, \(message\) => message\.senderId === currentUserId\)/);
  assert.match(ui, /inlineChartFor\(content\.get\(id\) \?\? "", division, currentSnapshot, snapshotRevision, boundRevisions\?\.\[id\]\)/);
  // A newly arrived chart reply is queued for binding to the verified snapshot's revision.
  assert.match(ui, /pending: \[\.\.\.current\.pending, latestMessageId\]/);
  assert.match(ui, /bindChartReplies\(replyRevisions\.ids, replyRevisions\.pending, snapshotRevision\)/);
  assert.match(ui, /<ChatKundaliChart data=\{inlineChart\.data\} label=\{PRIVATE_CHART_LABELS\[inlineChart\.division\]\} \/>/);
  assert.match(ui, /if \(division\) \{\n\s+setChartType\(division\);/);
  // History that loads with the room keeps the seeker's tab; only a newly arrived reply in the same room moves it.
  assert.match(ui, /followedChartReply\?\.room === conversationId \? chartReplies\.get\(latestMessageId\) : undefined/);
});

// Historical accuracy: an old chart reply is never drawn with birth details edited after it.
const realSigns = (division) => ({ ...selectPrivateKundaliChart(snapshot, division), ascendantSign: "Virgo",
  planets: [{ planet: "Moon", sign: "Virgo", house: 1 }, { planet: "Sun", sign: "Leo", house: 12 }] });
const signedSnapshot = { ...snapshot, chart: realSigns("D1"), divisionalCharts: snapshot.divisionalCharts.map((c) => ({ ...c, ...realSigns(`D${c.division}`) })) };
const d9Reply = "**D9**\nYour placements\n- Ascendant — Virgo\n- Moon — Virgo, house 1\n";

test("a chart reply is drawn only with the snapshot revision it was bound to", () => {
  assert.equal(inlineChartFor(d9Reply, "D9", signedSnapshot, 4, 4).ascendantSign, "Virgo");
  // History with no binding (an older reply, or one first seen on another device): text only.
  assert.equal(inlineChartFor(d9Reply, "D9", signedSnapshot, 4, undefined), null);
  // The seeker edited their birth details after the reply: the current snapshot is a newer revision.
  assert.equal(inlineChartFor(d9Reply, "D9", signedSnapshot, 5, 4), null);
  // No verified snapshot on hand.
  assert.equal(inlineChartFor(d9Reply, "D9", null, undefined, 4), null);
});

test("the reply's own placements must match the chart drawn with it", () => {
  const chart = selectPrivateKundaliChart(signedSnapshot, "D9");
  assert.equal(replyMatchesChart(d9Reply, chart), true);
  assert.equal(replyMatchesChart(d9Reply.replace("- Moon — Virgo, house 1", "- Moon — Libra, house 2"), chart), false);
  assert.equal(replyMatchesChart(d9Reply.replace("Ascendant — Virgo", "Ascendant — Leo"), chart), false);
  assert.equal(inlineChartFor(d9Reply.replace("Ascendant — Virgo", "Ascendant — Leo"), "D9", signedSnapshot, 4, 4), null);
});

test("bindings never move to a newer revision, keep the latest 100 and ignore damaged storage", () => {
  const bound = bindChartReplies({}, ["a", "b"], 4);
  assert.deepEqual(bound, { a: 4, b: 4 });
  assert.equal(bindChartReplies(bound, ["a"], 5), bound);
  assert.deepEqual(bindChartReplies(bound, ["a", "c"], 5), { a: 4, b: 4, c: 5 });
  const many = bindChartReplies({}, Array.from({ length: 120 }, (_, i) => `m${i}`), 1);
  assert.equal(Object.keys(many).length, 100);
  assert.equal(many.m0, undefined);
  assert.equal(many.m119, 1);
  for (const stored of [null, "", "not json", "[1,2]", "null"]) assert.deepEqual(parseChartReplyRevisions(stored), {});
  assert.deepEqual(parseChartReplyRevisions('{"a":3,"b":"x","c":1.5}'), { a: 3 });
});
