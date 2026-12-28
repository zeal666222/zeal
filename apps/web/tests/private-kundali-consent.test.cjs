// BUG-001: after the seeker withdraws chart consent in a room, the chart panel and the transcript must not show the
// chart again, including through a chart request that was already in flight or a later refresh.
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
const { acceptConsentEvent, chartSnapshotDecision, hideWithdrawnChartReplies, isPrivateChartReplyText, legacyChartAllowed, CHART_CONSENT_WITHDRAWN_NOTICE } = load();
const chart = { provenance: { status: "verified", method: "parashari" } };

// A minimal model of ChatInterface's panel: a consent event bumps the generation and clears the snapshot; a chart
// response is applied only through chartSnapshotDecision.
function panel() {
  const state = { generation: 0, snapshot: null };
  return {
    state,
    request() { const generation = state.generation; return (data) => {
      const decision = chartSnapshotDecision(generation, state.generation, data);
      if (decision === "withdrawn") state.snapshot = { chart: null };
      if (decision === "apply") state.snapshot = { chart: data.chart };
      return decision;
    }; },
    consent(refused) { state.generation += 1; if (refused) state.snapshot = { chart: null }; },
  };
}

test("a chart response that was in flight when consent was withdrawn is discarded", () => {
  const p = panel();
  p.request()({ chart, revision: 4 });
  assert.equal(p.state.snapshot.chart, chart);
  const delayed = p.request();
  p.consent(true);
  assert.equal(p.state.snapshot.chart, null, "the refusal clears the displayed chart at once");
  assert.equal(delayed({ chart, revision: 4 }), "discard");
  assert.equal(p.state.snapshot.chart, null, "the delayed response does not restore it");
});

test("a refresh after withdrawal shows no chart; a grant lets the next response show it again", () => {
  const p = panel();
  p.consent(true);
  assert.equal(p.request()({ chart: null, revision: 4, consentRefused: true }), "withdrawn");
  assert.equal(p.state.snapshot.chart, null);
  // Even a malformed response that carried a chart next to consentRefused is not shown.
  assert.equal(p.request()({ chart, revision: 4, consentRefused: true }), "withdrawn");
  assert.equal(p.state.snapshot.chart, null);
  const beforeGrant = p.request();
  p.consent(false);
  assert.equal(beforeGrant({ chart: null, consentRefused: true }), "discard", "a pre-grant response is stale too");
  assert.equal(p.request()({ chart, revision: 4 }), "apply");
  assert.equal(p.state.snapshot.chart, chart);
});

test("chart replies already in the transcript are hidden on withdrawal; other messages are untouched", () => {
  const messages = [
    { id: "1", content: "Show my birth chart" },
    { id: "2", content: "**Your chart**\n**D1 · Rashi**\nCalculated placements\n- Moon — Capricorn, house 5" },
    { id: "3", content: "**D1**\nCalculated placements" },
    { id: "4", content: "Saturn in the 7th house generally means patience in partnerships." },
  ];
  const hidden = hideWithdrawnChartReplies(messages);
  assert.deepEqual(hidden.map(({ content }) => content), [messages[0].content, CHART_CONSENT_WITHDRAWN_NOTICE,
    CHART_CONSENT_WITHDRAWN_NOTICE, messages[3].content]);
  assert.doesNotMatch(JSON.stringify(hidden), /Capricorn|Calculated placements/u);
  const plain = [messages[0], messages[3]];
  assert.equal(hideWithdrawnChartReplies(plain), plain, "nothing to hide: the same array, no re-render");
  assert.equal(isPrivateChartReplyText("I can't read your **Your chart**"), false);
});

test("the worker's chart-reply marker and withdrawn notice match the web copies", () => {
  const worker = readFileSync(resolve(__dirname, "../../chat-worker/src/kundali/private-interpretation.ts"), "utf8");
  const marker = worker.match(/export const isPrivateChartReply = \(text: string\) => (\/.*\/u)\.test\(text\);/u)?.[1];
  const web = readFileSync(resolve(__dirname, "../lib/chat/private-kundali.ts"), "utf8");
  assert.ok(marker && web.includes(marker + ".test(text)"), "same chart-reply marker in worker and web");
  const notice = readFileSync(resolve(__dirname, "../../chat-worker/src/kundali/turn-intent.ts"), "utf8");
  assert.ok(notice.includes(JSON.stringify(CHART_CONSENT_WITHDRAWN_NOTICE)), "same withdrawn notice in worker and web");
});

test("ChatInterface routes every chart response through the consent decision and clears on a refusal", () => {
  const ui = readFileSync(resolve(__dirname, "../components/session/ChatInterface.tsx"), "utf8");
  const refresh = ui.slice(ui.indexOf("const refreshPrivateKundali = useCallback"), ui.indexOf("function returnToWestern()"));
  const decision = refresh.indexOf("chartSnapshotDecision(generation, consentGeneration.current, data, latestConsentVersion.current)");
  assert.ok(decision > 0, "the refresh checks the consent generation");
  assert.ok(decision < refresh.indexOf("setPrivateSnapshot({ room: conversationId, revision: data.revision, chart: data.chart"),
    "the decision is taken before a chart is applied");
  assert.match(ui, /consentGeneration\.current \+= 1;\s*chartRequest\.current\?\.abort\(\);\s*if \(consentEvent\.refused\) \{\s*setPrivateSnapshot\(\{ room: conversationId, revision: observedRevision\.current, chart: null \}\);\s*\/\/[^\n]*\n\s*setKundaliChart\(null\);\s*setBirthInfo\(null\);/u);
  const chat = readFileSync(resolve(__dirname, "../hooks/useChat.ts"), "utf8");
  assert.match(chat, /parsed\.type === "chart_consent" && typeof parsed\.refused === "boolean"\) applyChartConsent\(parsed\.refused, parsed\.version\)/u);
  assert.match(chat, /consentVersion: consentVersion\.current\.version/u, "each turn carries the latest consent version seen");
  assert.match(readFileSync(resolve(__dirname, "../hooks/use-worker-room.ts"), "utf8"), /parsed\.type === "chart-consent" && typeof parsed\.refused === "boolean"/u);
});

test("stale consent events and stale chart responses are ignored; a refusal without a version always clears", () => {
  assert.deepEqual(acceptConsentEvent(-1, { refused: true, version: 1 }), { refused: true, version: 1 });
  assert.equal(acceptConsentEvent(3, { refused: false, version: 2 }), null, "an older grant arriving late is ignored");
  assert.deepEqual(acceptConsentEvent(3, { refused: true, version: 4 }), { refused: true, version: 4 });
  assert.deepEqual(acceptConsentEvent(3, { refused: true }), { refused: true, version: 3 }, "an unverified refusal clears");
  assert.equal(acceptConsentEvent(3, { refused: false }), null, "an unversioned grant is never trusted");
  assert.equal(chartSnapshotDecision(0, 0, { chart, consentVersion: 2 }, 3), "discard", "a chart read under an older version");
  assert.equal(chartSnapshotDecision(0, 0, { chart, consentVersion: 3 }, 3), "apply");
  assert.equal(chartSnapshotDecision(0, 0, { chart }, 3), "apply", "a response without a version is judged by generation only");
});

test("the legacy in-browser chart needs a verified, unrefused consent", () => {
  assert.equal(legacyChartAllowed({ refused: false, verified: true, version: 2 }), true);
  for (const consent of [null, {}, { refused: true, verified: true }, { refused: false, verified: false }, { refused: false },
    { refused: "false", verified: true }, { error: "Unauthorized" }]) {
    assert.equal(legacyChartAllowed(consent), false, JSON.stringify(consent));
  }
  const ui = readFileSync(resolve(__dirname, "../components/session/ChatInterface.tsx"), "utf8");
  // Every place that draws the older chart asks the worker first and checks again just before drawing.
  assert.equal(ui.match(/setKundaliChart\(\{/gu).length, 3);
  for (const site of ui.split(/setKundaliChart\(\{/u).slice(0, -1)) {
    const before = site.slice(-2500);
    assert.match(before, /verifyLegacyChart\(\)/u);
    const lastCheck = before.lastIndexOf("allowed()) return;");
    assert.ok(lastCheck >= 0, "a consent check before drawing");
    assert.doesNotMatch(before.slice(lastCheck), /\bawait\b|\.then\(/u, "nothing asynchronous between the last check and the draw");
  }
  assert.match(ui, /fetch\(`\/api\/chat\/intake\?consentRoom=\$\{encodeURIComponent\(conversationId\)\}`/u);
  const route = readFileSync(resolve(__dirname, "../app/api/chat/intake/route.ts"), "utf8");
  assert.match(route, /params\.get\("consentRoom"\)/u);
});

// 28 Dec 2026: a consent choice typed in the conversation is saved on the profile. The one-time Allow card (shown only
// while the profile's shareWithConsultants is null) re-reads the profile on any consent event in the room and on the
// profile update the Worker sends with a grant, so it goes away without waiting for a focus change.
test("a consent event or profile update re-reads the profile that decides the one-time Allow card", () => {
  const ui = readFileSync(resolve(__dirname, "../components/session/ChatInterface.tsx"), "utf8");
  const effect = ui.slice(ui.indexOf("if (!consentEvent || consentEvent.room !== conversationId) return;"));
  assert.match(effect.slice(0, 400), /if \(authoritativePanel\) void refreshPrefill\(\);/u, "consent events refresh the profile");
  assert.match(ui, /\}, \[consentEvent, conversationId, refreshPrivateKundali, authoritativePanel, refreshPrefill\]\);/u);
  const refresh = ui.slice(ui.indexOf("const refreshPrivateKundali = useCallback"));
  assert.match(refresh.slice(0, 300), /if \(revision !== undefined && Number\.isSafeInteger\(revision\)\) void refreshPrefill\(revision\);/u);
  assert.match(ui, /onProfileUpdated: \(update\) => \{[\s\S]{0,200}void refreshPrivateKundali\(update\.revision\);/u, "a profile update refreshes it");
  assert.match(ui, /intake\.prefill\.shareWithConsultants === null/u, "the card shows only while no choice is recorded");
});
