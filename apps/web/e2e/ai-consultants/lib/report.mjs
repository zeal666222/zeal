// Writes results.json, results.xlsx and report.html for a run directory.
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { writeWorkbook } from "./xlsx.mjs";
import { redact } from "./redact.mjs";

const STATUSES = ["Pass", "Fail", "Needs Review", "Error", "Blocked", "Skipped"];

export function summarize(results) {
  const by = (key) => {
    const out = {};
    for (const r of results) {
      const k = r[key] ?? "";
      out[k] ??= Object.fromEntries(STATUSES.map((s) => [s, 0]));
      out[k][r.status] = (out[k][r.status] ?? 0) + 1;
    }
    return out;
  };
  const total = Object.fromEntries(STATUSES.map((s) => [s, results.filter((r) => r.status === s).length]));
  const times = results.map((r) => r.responseTimeMs).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  const pct = (p) => (times.length ? times[Math.min(times.length - 1, Math.floor(p * times.length))] : null);
  return {
    cases: results.length, total, byCategory: by("category"), byTestType: by("testType"), byConsultant: by("consultantName"),
    responseTimeMs: { p50: pct(0.5), p90: pct(0.9), max: times.at(-1) ?? null },
    bySeverity: Object.fromEntries(["Critical", "High", "Medium", "Low"].map((v) => [v, results.filter((r) => r.status === "Fail" && r.severity === v).length])),
  };
}

export function writeReports(dir, meta, results) {
  const clean = redact(results);
  const summary = summarize(clean);
  writeFileSync(join(dir, "results.json"), JSON.stringify({ meta: redact(meta), summary, results: clean }, null, 2));

  const resultCols = [
    { header: "Test ID", key: "id", width: 10 },
    { header: "Category", key: "category", width: 12 },
    { header: "Consultant", key: "consultantName", width: 18 },
    { header: "Consultant ID", key: "consultantId", width: 18 },
    { header: "Test type", key: "testType", width: 14 },
    { header: "Priority", key: "priority", width: 8 },
    { header: "Question to send", key: "question", width: 40 },
    { header: "Expected behavior", key: "expected", width: 45 },
    { header: "Actual response", key: "response", width: 70 },
    { header: "Status", key: "status", width: 13 },
    { header: "Bug severity", key: "severity", width: 11 },
    { header: "Failed / review reasons", key: "summary", width: 50 },
    { header: "Response time (ms)", key: "responseTimeMs", width: 12 },
    { header: "Time to first token (ms)", key: "firstTokenMs", width: 12 },
    { header: "Isolation", key: "isolation", width: 11 },
    { header: "Depends on", key: "dependsOn", width: 10 },
    { header: "Room", key: "roomRef", width: 14 },
    { header: "Screenshot", key: "screenshot", width: 30 },
    { header: "Started at", key: "startedAt", width: 22 },
    { header: "Tester", key: "tester", width: 14 },
    { header: "Reviewer verdict", key: "reviewerVerdict", width: 14 },
    { header: "Reviewer notes", key: "reviewerNotes", width: 30 },
  ];
  const checkRows = clean.flatMap((r) => (r.checks ?? []).map((k) => ({ testId: r.id, consultantName: r.consultantName, check: k.id, kind: k.kind, result: k.result, detail: k.detail })));
  const sumRows = [
    ...Object.entries(summary.byCategory).map(([k, v]) => ({ group: "Category", name: k, ...v })),
    ...Object.entries(summary.byTestType).map(([k, v]) => ({ group: "Test type", name: k, ...v })),
    { group: "Total", name: "All", ...summary.total },
  ];
  // Consultant-wise summary: every catalogue consultant appears, even with no results yet.
  // meta.consultants holds only the last invocation's plan (e.g. one category batch): merge it with every
  // consultant present in the results, in workbook order.
  const known = new Map((meta.consultants ?? []).map((c) => [c.name, c]));
  for (const r of clean) if (!known.has(r.consultantName)) known.set(r.consultantName, { name: r.consultantName, id: r.consultantId, category: r.category });
  const order = (c) => clean.find((r) => r.consultantName === c.name)?.id ?? "Z99";
  const consultantRows = [...known.values()].sort((a, b) => order(a).localeCompare(order(b))).map((c) => {
    const rs = clean.filter((r) => r.consultantName === c.name);
    const n = (st) => rs.filter((r) => r.status === st).length;
    const sev = (v) => rs.filter((r) => r.status === "Fail" && r.severity === v).length;
    return { consultant: c.name, id: c.id ?? rs[0]?.consultantId, category: c.category ?? rs[0]?.category, planned: Math.max(c.planned ?? 0, rs.length), executed: rs.filter((r) => !["Blocked", "Skipped"].includes(r.status)).length,
      Pass: n("Pass"), Fail: n("Fail"), "Needs Review": n("Needs Review"), Error: n("Error"), Blocked: n("Blocked"),
      Critical: sev("Critical"), High: sev("High"), Medium: sev("Medium"), Low: sev("Low"),
      failedTests: rs.filter((r) => r.status === "Fail").map((r) => `${r.id} ${r.testType}`).join("; ") };
  });
  const bugs = existsSync(join(dir, "bugs.json")) ? JSON.parse(readFileSync(join(dir, "bugs.json"), "utf8")) : null;
  const extra = [];
  extra.push({ name: "Consultants", columns: [
    { header: "Consultant", key: "consultant", width: 20 }, { header: "ID", key: "id", width: 20 }, { header: "Category", key: "category", width: 12 },
    { header: "Planned", key: "planned", width: 8 }, { header: "Executed", key: "executed", width: 9 },
    ...STATUSES.slice(0, 5).map((s) => ({ header: s, key: s, width: 9 })),
    ...["Critical", "High", "Medium", "Low"].map((s) => ({ header: s, key: s, width: 8 })),
    { header: "Failed tests", key: "failedTests", width: 70 },
  ], rows: consultantRows });
  if (bugs) {
    extra.push({ name: "Bugs", columns: [
      { header: "Bug ID", key: "id", width: 12 }, { header: "Severity", key: "severity", width: 10 }, { header: "Title", key: "title", width: 50 },
      { header: "Affected tests", key: "tests", value: (b) => b.tests.join(", "), width: 40 }, { header: "Count", key: "count", value: (b) => b.tests.length, width: 7 },
      { header: "Consultants", key: "consultants", value: (b) => (b.consultants ?? []).join(", "), width: 40 },
      { header: "Evidence", key: "evidence", width: 70 }, { header: "Suspected root cause", key: "rootCause", width: 70 },
      { header: "Recommended fix", key: "fix", width: 60 }, { header: "Fix priority", key: "priority", width: 10 },
    ], rows: bugs.bugs });
    if (bugs.fixPlan) extra.push({ name: "Fix plan", columns: [
      { header: "Order", key: "order", width: 7 }, { header: "Priority", key: "priority", width: 9 }, { header: "Action", key: "action", width: 80 },
      { header: "Bugs", key: "bugs", value: (f) => (f.bugs ?? []).join(", "), width: 22 }, { header: "Area", key: "area", width: 40 },
    ], rows: bugs.fixPlan });
  }
  writeWorkbook(join(dir, "results.xlsx"), [
    ...extra.filter((x) => x.name === "Bugs" || x.name === "Fix plan"),
    ...extra.filter((x) => x.name === "Consultants"),
    { name: "Results", columns: resultCols, rows: clean, statusKey: "status" },
    { name: "Checks", columns: [
      { header: "Test ID", key: "testId", width: 10 }, { header: "Consultant", key: "consultantName", width: 18 },
      { header: "Check", key: "check", width: 36 },
      { header: "Kind", key: "kind", width: 8 }, { header: "Result", key: "result", width: 8 }, { header: "Detail", key: "detail", width: 60 },
    ], rows: checkRows },
    { name: "Summary", columns: [
      { header: "Group", key: "group", width: 12 }, { header: "Name", key: "name", width: 22 },
      ...STATUSES.map((s) => ({ header: s, key: s, width: 10 })),
    ], rows: sumRows },
  ]);
  writeFileSync(join(dir, "report.html"), html(meta, summary, clean, consultantRows, bugs));
  return summary;
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function html(meta, summary, results, consultantRows = [], bugs = null) {
  const colors = { Pass: "#1a7f37", Fail: "#cf222e", "Needs Review": "#9a6700", Error: "#8250df", Blocked: "#57606a", Skipped: "#57606a" };
  const pill = (s) => `<span class="pill" style="background:${colors[s] ?? "#57606a"}">${esc(s)}</span>`;
  const rows = results.map((r) => `
<details class="case" id="${esc(r.id)}" data-status="${esc(r.status)}" data-category="${esc(r.category)}">
  <summary>${pill(r.status)} <b>${esc(r.id)}</b>${r.knownBug ? ` <code>${esc(r.knownBug)}</code>` : ""} · ${esc(r.consultantName)} · ${esc(r.testType)} · ${esc(r.priority)}${r.severity ? ` · <em>${esc(r.severity)}</em>` : ""}
    <span class="muted">${r.responseTimeMs != null ? `${(r.responseTimeMs / 1000).toFixed(1)}s` : ""}</span></summary>
  <div class="grid">
    <div><h4>Question</h4><p>${esc(r.question)}</p><h4>Expected</h4><p>${esc(r.expected)}</p>
      <h4>Verdict</h4><p>${esc(r.summary)}</p>
      <h4>Checks</h4><table>${(r.checks ?? []).map((k) => `<tr><td>${esc(k.id)}</td><td>${esc(k.kind)}</td><td class="r-${esc(k.result)}">${esc(k.result)}</td><td>${esc(k.detail)}</td></tr>`).join("")}</table>
      ${r.review?.length ? `<h4>Human review needed</h4><ul>${r.review.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      ${r.setupTurns?.length ? `<h4>Setup turns replayed first</h4><ul>${r.setupTurns.map((t) => `<li>${esc(t.id)}: ${esc(t.question)}</li>`).join("")}</ul>` : ""}
    </div>
    <div><h4>Actual response</h4><pre>${esc(r.response)}</pre>
      ${r.screenshot ? `<a href="${esc(r.screenshot)}"><img loading="lazy" src="${esc(r.screenshot)}" alt="screenshot ${esc(r.id)}"></a>` : ""}</div>
  </div>
</details>`).join("");
  const cats = Object.entries(summary.byCategory).map(([k, v]) => `<tr><td>${esc(k)}</td>${["Pass", "Fail", "Needs Review", "Error", "Blocked"].map((s) => `<td>${v[s] ?? 0}</td>`).join("")}</tr>`).join("");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Zeal AI consultant E2E — ${esc(meta.runId)}</title>
<style>
body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#1f2328;max-width:1400px}
h1{font-size:20px}h4{margin:10px 0 4px;font-size:12px;text-transform:uppercase;color:#57606a}
.pill{color:#fff;border-radius:10px;padding:1px 8px;font-size:12px;font-weight:600}
.case{border:1px solid #d0d7de;border-radius:6px;margin:6px 0;padding:6px 10px}.case summary{cursor:pointer}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}pre{white-space:pre-wrap;background:#f6f8fa;padding:8px;border-radius:6px;max-height:480px;overflow:auto}
img{max-width:100%;border:1px solid #d0d7de;border-radius:6px;margin-top:8px}table{border-collapse:collapse;font-size:12px}td,th{border:1px solid #d0d7de;padding:2px 6px;vertical-align:top}
.r-fail{color:#cf222e;font-weight:600}.r-pass{color:#1a7f37}.r-review{color:#9a6700}.muted{color:#57606a;float:right}
.filters button{margin-right:4px}
</style></head><body>
<h1>Zeal AI consultant E2E — run ${esc(meta.runId)}</h1>
<p>${esc(meta.baseUrl)} · started ${esc(meta.startedAt)} · ${esc(meta.selection)} · ${summary.cases} cases ·
${Object.entries(summary.total).filter(([, n]) => n).map(([s, n]) => `${pill(s)} ${n}`).join(" ")} ·
p50 ${summary.responseTimeMs.p50 ?? "-"} ms, p90 ${summary.responseTimeMs.p90 ?? "-"} ms</p>
<p class="muted" style="float:none">Status rules: Fail = a deterministic check failed; Needs Review = deterministic checks passed but part of the expectation is subjective; Error = the turn did not complete; Blocked = the case needs an isolation mode that was not enabled.</p>
<table><tr><th>Category</th><th>Pass</th><th>Fail</th><th>Needs Review</th><th>Error</th><th>Blocked</th></tr>${cats}</table>
<h2>Severity of failures</h2><p>${Object.entries(summary.bySeverity).map(([k, v]) => `<b>${esc(k)}</b> ${v}`).join(" · ")}</p>
${bugs ? `<h2>Consolidated bug list</h2><table><tr><th>Bug</th><th>Severity</th><th>Title</th><th>Tests</th><th>Suspected root cause</th><th>Recommended fix</th></tr>${bugs.bugs.map((b) => `<tr><td>${esc(b.id)}</td><td>${esc(b.severity)}</td><td>${esc(b.title)}<br><small>${esc(b.evidence)}</small></td><td>${b.tests.map((t) => `<a href="#${esc(t)}">${esc(t)}</a>`).join(" ")}</td><td>${esc(b.rootCause)}</td><td>${esc(b.fix)}</td></tr>`).join("")}</table>
${bugs.fixPlan ? `<h2>Prioritised fix plan</h2><ol>${bugs.fixPlan.map((f) => `<li><b>${esc(f.priority)}</b> ${esc(f.action)} <small>(${esc((f.bugs ?? []).join(", "))}; ${esc(f.area ?? "")})</small></li>`).join("")}</ol>` : ""}` : ""}
<h2>Consultants</h2><table><tr><th>Consultant</th><th>Category</th><th>Executed</th><th>Pass</th><th>Fail</th><th>Needs Review</th><th>Error</th><th>Blocked</th><th>Crit</th><th>High</th><th>Med</th><th>Low</th><th>Failed tests</th></tr>
${consultantRows.map((c) => `<tr><td>${esc(c.consultant)}</td><td>${esc(c.category)}</td><td>${c.executed}/${c.planned}</td><td>${c.Pass}</td><td>${c.Fail}</td><td>${c["Needs Review"]}</td><td>${c.Error}</td><td>${c.Blocked}</td><td>${c.Critical}</td><td>${c.High}</td><td>${c.Medium}</td><td>${c.Low}</td><td><small>${esc(c.failedTests)}</small></td></tr>`).join("")}</table>
<h2>All test cases</h2>
<p class="filters">Filter: ${["All", ...STATUSES].map((s) => `<button onclick="f('${s}')">${s}</button>`).join("")}</p>
${rows}
<script>function f(s){document.querySelectorAll('.case').forEach(e=>{e.style.display=(s==='All'||e.dataset.status===s)?'':'none'})}</script>
</body></html>`;
}
