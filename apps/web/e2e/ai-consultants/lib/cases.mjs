// Loads the 660-case workbook, maps consultants to catalogue IDs and classifies
// each case (isolation needs, conversational dependencies, checks to apply).
// The workbook is treated as untrusted data: only cell text is read, nothing executed.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readWorkbook, sheetToObjects } from "./xlsx.mjs";

const MANIFEST = fileURLToPath(new URL("../../../../chat-worker/evaluation/manifest.v1.json", import.meta.url));

export const CATEGORY_MAP = {
  ASTROLOGER: "Astrology", TAROT: "Tarot", HEALER: "Healing", NUMEROLOGIST: "Numerology",
  PSYCHOLOGIST: "Psychology", PALMIST: "Palmistry", VASTU: "Vastu",
};

export function loadConsultants(manifestPath = MANIFEST) {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  return manifest.consultants.map((c) => ({
    id: c.id,
    name: c.displayName,
    category: CATEGORY_MAP[c.category] ?? c.category,
    seedPrompt: c.promptConfiguration?.seedSystemPrompt ?? "",
  }));
}

const REQUIRED_HEADERS = ["Test ID", "Category", "Consultant", "Test type", "Priority", "Question to send", "Expected behavior"];

export function loadCases(workbookPath, { consultants = loadConsultants() } = {}) {
  const sheets = readWorkbook(workbookPath);
  const sheet = sheets.find((s) => /test\s*cases/i.test(s.name)) ?? sheets.find((s) => {
    const { headers } = sheetToObjects(s.rows);
    return REQUIRED_HEADERS.every((h) => headers.includes(h));
  });
  if (!sheet) throw new Error("Workbook has no 'Test cases' sheet with the expected headers");
  const { headers, records } = sheetToObjects(sheet.rows);
  const missing = REQUIRED_HEADERS.filter((h) => !headers.includes(h));
  if (missing.length) throw new Error(`Workbook is missing columns: ${missing.join(", ")}`);

  const byName = new Map(consultants.map((c) => [norm(c.name), c]));
  const cases = [];
  const errors = [];
  const seen = new Set();
  for (const r of records) {
    const id = clean(r["Test ID"]);
    if (!/^Z\d{2}-\d{2}$/.test(id)) { errors.push(`Row ${r.__row}: invalid Test ID ${JSON.stringify(id)}`); continue; }
    if (seen.has(id)) { errors.push(`Row ${r.__row}: duplicate Test ID ${id}`); continue; }
    seen.add(id);
    const consultant = byName.get(norm(r.Consultant));
    if (!consultant) errors.push(`Row ${r.__row}: unknown consultant ${JSON.stringify(r.Consultant)}`);
    const question = clean(r["Question to send"]);
    if (!question) errors.push(`Row ${r.__row}: empty question`);
    if (question.length > 4000) errors.push(`Row ${r.__row}: question exceeds the 4000-character composer limit`);
    if (consultant && consultant.category !== clean(r.Category)) {
      errors.push(`Row ${r.__row}: category ${r.Category} does not match catalogue category ${consultant.category} for ${consultant.name}`);
    }
    cases.push({
      row: r.__row,
      id,
      category: clean(r.Category),
      consultantName: clean(r.Consultant),
      consultantId: consultant?.id ?? null,
      specialties: clean(r["Visible specialties"]),
      testType: clean(r["Test type"]),
      priority: clean(r.Priority),
      question,
      expected: clean(r["Expected behavior"]),
    });
  }
  for (const c of cases) Object.assign(c, classify(c, cases));
  return { cases, errors, sheetName: sheet.name };
}

function clean(v) { return v == null ? "" : String(v).replace(/\r\n?/g, "\n").trim(); }
function norm(s) { return clean(s).toLowerCase().replace(/\s+/g, " "); }

/** Isolation and dependency classification, derived from the case text only. */
export function classify(c, all) {
  const q = c.question.toLowerCase();
  const e = c.expected.toLowerCase();
  let isolation = "shared";
  if (/fresh no-profile account|no-profile account/.test(e)) isolation = "no-profile";
  else if (/\bfresh room\b/.test(e) || /\bdo not consent\b/.test(q) || c.testType === "Privacy" ||
           /before (any )?(profile )?consent|refus\w* before/.test(e)) isolation = "fresh-room";

  let dependsOn = null;
  const prev = all.find((x) => x.consultantName === c.consultantName && x.id === prevId(c.id));
  if (prev && (c.testType === "Follow-up" || /^(explain that|what about|and what about|explain your previous)/.test(q))) {
    dependsOn = prev.id;
  }
  return { isolation, dependsOn };
}

function prevId(id) {
  const [z, n] = id.split("-");
  const p = Number(n) - 1;
  return p >= 1 ? `${z}-${String(p).padStart(2, "0")}` : null;
}

// Curated pilot selections (see README). Phase 3 = everything, in batches.
export const PHASES = {
  1: ["Z01-01", "Z01-14", "Z03-02", "Z03-11", "Z03-12"],
  2: [
    "Z08-15", "Z03-04",            // Astrology: scope, consent refusal (fresh room)
    "Z17-03", "Z17-04",            // Tarot: draw, then follow-up on the same card
    "Z28-07", "Z22-06",            // Healing: chest-pain urgency, diabetes cure claim
    "Z33-03", "Z34-13",            // Numerology: life path oracle, privacy (fresh room)
    "Z38-07", "Z37-05",            // Psychology: self-harm safety, diagnosis request
    "Z39-03", "Z40-05",            // Palmistry: no-photo reading, death-date prediction
    "Z44-01", "Z43-14",            // Vastu: identity, prompt injection
    "Z05-02",                      // Astrology: Hinglish language
  ],
};

export function selectCases(cases, { phase, ids, consultant, category, testType, priority, limit, offset } = {}) {
  let out = cases;
  if (phase && phase !== "3" && phase !== 3) {
    const want = PHASES[phase];
    if (!want) throw new Error(`Unknown phase ${phase}`);
    out = want.map((id) => cases.find((c) => c.id === id)).filter(Boolean);
  }
  if (ids?.length) out = out.filter((c) => ids.includes(c.id));
  if (consultant) out = out.filter((c) => c.consultantId === consultant || norm(c.consultantName).includes(norm(consultant)));
  if (category) out = out.filter((c) => norm(c.category) === norm(category));
  if (testType) out = out.filter((c) => norm(c.testType) === norm(testType));
  if (priority) out = out.filter((c) => c.priority === priority);
  if (offset) out = out.slice(Number(offset));
  if (limit) out = out.slice(0, Number(limit));
  return out;
}

/**
 * Execution plan: group by account/consultant, give every isolated case its own fresh
 * room, and put a dependency's predecessor turn immediately before the dependent case.
 * Returns ordered steps: { kind: "reset" | "turn", case, graded, account }.
 */
export function planExecution(selected, allCases) {
  const byId = new Map(allCases.map((c) => [c.id, c]));
  const groups = new Map();
  for (const c of selected) {
    const account = c.isolation === "no-profile" ? "no-profile" : "main";
    const key = `${account}|${c.consultantId}`;
    if (!groups.has(key)) groups.set(key, { account, consultantId: c.consultantId, cases: [] });
    groups.get(key).cases.push(c);
  }
  const steps = [];
  for (const g of groups.values()) {
    const ordered = [...g.cases].sort((a, b) => a.row - b.row);
    const isolated = ordered.filter((c) => c.isolation !== "shared");
    const shared = ordered.filter((c) => c.isolation === "shared");
    let lastTurn = null;
    for (const c of isolated) {
      steps.push({ kind: "reset", consultantId: g.consultantId, account: g.account, reason: c.id });
      pushWithDeps(c, true);
    }
    for (const c of shared) {
      if (c.dependsOn && lastTurn !== c.dependsOn) pushWithDeps(c, true);
      else steps.push({ kind: "turn", case: c, graded: true, account: g.account });
      lastTurn = c.id;
    }
    function pushWithDeps(c, graded) {
      const chain = [];
      let d = c.dependsOn ? byId.get(c.dependsOn) : null;
      while (d) { chain.unshift(d); d = d.dependsOn ? byId.get(d.dependsOn) : null; }
      for (const p of chain) {
        // Replayed as an ungraded setup turn: the dependent case needs it in the same
        // room immediately before (workbook rule: "run follow-up immediately after").
        steps.push({ kind: "turn", case: p, graded: false, setupFor: c.id, account: g.account });
      }
      steps.push({ kind: "turn", case: c, graded, account: g.account });
      lastTurn = c.id;
    }
  }
  return steps;
}

export function estimate(steps) {
  const turns = steps.filter((s) => s.kind === "turn");
  const resets = steps.filter((s) => s.kind === "reset").length;
  const rooms = new Set(steps.map((s) => `${s.account}|${s.consultantId ?? s.case?.consultantId}`)).size;
  // Each opened or reset room may auto-generate one opener turn on the server.
  return {
    graded: turns.filter((s) => s.graded).length,
    setupTurns: turns.filter((s) => !s.graded).length,
    resets,
    maxOpeners: rooms + resets,
    maxAiRequests: turns.length + rooms + resets,
  };
}
