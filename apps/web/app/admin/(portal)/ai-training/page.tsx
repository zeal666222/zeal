"use client";

import { useEffect, useState } from "react";
import { Bot, BookOpen, ClipboardCheck, History, ListFilter, MessageSquareText, Settings2 } from "lucide-react";
import type { TrainingStore } from "@/lib/admin/ai-training/store";
import type { TrainingConfig } from "../../../../../chat-worker/src/training/config";

type View = Awaited<ReturnType<TrainingStore["dashboard"]>> & { localPublicationEnabled?: boolean };
type Detail = NonNullable<View["detail"]>;
const tabs = [
  ["persona", "Persona", Settings2], ["examples", "Examples", MessageSquareText], ["knowledge", "Knowledge", BookOpen],
  ["evaluation", "Evaluation", ClipboardCheck], ["history", "History", History],
] as const;
const panel = "rounded-xl border border-border bg-surface p-4 space-y-4";
const field = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
const button = "rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-purple-500/15 disabled:opacity-45";
const cardList = "divide-y divide-border rounded-lg border border-border";
const json = (value: unknown) => JSON.stringify(value, null, 2);
const stringFields = [
  ["style", "Personality and communication"], ["specialization", "Specialization"], ["languageBehavior", "Language behavior"],
  ["limitations", "Limitations"], ["categoryInstructions", "Category instructions"], ["consultantInstructions", "Consultant instructions"],
] as const;

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([json(data)], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function request(path: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch("/api/admin/ai-training" + path, {
    cache: "no-store", signal,
    ...(body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? "Could not load training workspace");
  return data;
}

export default function AITrainingPage() {
  const [view, setView] = useState<View>();
  const [id, setId] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("persona");
  const [config, setConfig] = useState<TrainingConfig>();
  const [examples, setExamples] = useState("[]");
  const [knowledge, setKnowledge] = useState("[]");
  const [knowledgeFilter, setKnowledgeFilter] = useState("");
  const [result, setResult] = useState<unknown>();
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [synthetic, setSynthetic] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [rollback, setRollback] = useState("");
  const detail = view?.detail;
  const rows = view?.rows ?? [];

  function assign(next: TrainingConfig) {
    setConfig(next);
    setExamples(json(next.examples));
    setKnowledge(json(next.knowledge));
  }

  function selectConsultant(nextId: string) {
    if (nextId === id) return;
    setError("");
    setStatus("");
    setResult(undefined);
    setConfirmation("");
    setSynthetic(false);
    setRollback("");
    setKnowledgeFilter("");
    setId(nextId);
  }

  useEffect(() => {
    const controller = new AbortController();
    request(id ? "?consultant=" + encodeURIComponent(id) : "", undefined, controller.signal)
      .then((next: View) => {
        if (controller.signal.aborted) return;
        setView(next);
        if (next.detail) assign(next.detail.config);
      }).catch((reason) => {
        if (!controller.signal.aborted) setError(reason.message);
      });
    return () => controller.abort();
  }, [id]);

  async function action(name: string, payload: unknown = null) {
    if (!detail || detail.entry.id !== id) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const body = { action: name, consultantId: id, expected: detail.head, expectedActive: detail.active, expectedEpoch: detail.epoch, payload };
      const response = await request("", body);
      if (name === "preview") setResult(response);
      else if (name === "revision") { assign(response.config); setStatus("Revision copied into the editor. Save it to create a new draft."); }
      else if (name === "bundle") download("zeal-local-worker-bundle.json", response);
      else if (name === "export") download(id + "-synthetic-training.json", response);
      else {
        const next: View = await request("?consultant=" + encodeURIComponent(id));
        setView(next);
        if (next.detail) assign(next.detail.config);
        if (name === "save") setSynthetic(false);
        setStatus("Version updated.");
        setConfirmation("");
        setRollback("");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Operation failed");
    } finally {
      setBusy(false);
    }
  }

  async function saveOrPreview(name: string) {
    try {
      await action(name, { ...config, examples: JSON.parse(examples), knowledge: JSON.parse(knowledge) });
    } catch {
      setError("Examples and knowledge edits must be valid JSON arrays.");
    }
  }

  const matches = rows.filter((row) => (!category || row.category === category) &&
    (row.name + " " + row.id + " " + row.specialties.join(" ")).toLowerCase().includes(search.trim().toLowerCase()));
  const selected = detail?.entry.id === id ? detail : undefined;
  const published = selected?.active ?? "Source baseline";
  const activeIndex = selected?.revisions.findIndex(({ version }) => version === selected.active) ?? -1;
  const rollbackOptions = activeIndex < 0 ? [] : selected?.revisions.slice(activeIndex + 1).filter(({ published }) => published) ?? [];

  return <div className="w-full space-y-5">
    <header>
      <h1 className="flex items-center gap-2 text-2xl font-black text-foreground lg:text-3xl">
        <Bot className="size-6 text-purple-500" /> AI Consultant Training
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">Local workspace for synthetic examples, persona versions, and offline evaluation. Drafts and approvals are saved in the configured development database.</p>
    </header>
    {error && <p role="alert" className="rounded-lg border border-red-500/40 p-3 text-sm text-red-500">{error}</p>}
    {status && <p role="status" className="text-sm text-purple-500">{status}</p>}
    {view && <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]">
      <aside className={panel}>
        <h2 className="flex items-center gap-2 font-bold"><ListFilter size={16} /> D1 seed consultants ({rows.length})</h2>
        <p className="text-xs text-muted-foreground">Seed inventory only. Deployment and active status are unverified.</p>
        <label className="block text-xs">Search<input className={field} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <label className="block text-xs">Category<select className={field} value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="">All categories</option>
          {[...new Set(rows.map((row) => row.category))].sort().map((key) => <option key={key}>{key}</option>)}
        </select></label>
        <ul className="max-h-[55vh] divide-y divide-border overflow-auto">
          {matches.map((row) => <li key={row.id}>
            <button className={"w-full rounded px-2 py-2 text-left text-sm hover:bg-purple-500/10 " + (id === row.id ? "bg-purple-500/15" : "")}
              aria-current={id === row.id} disabled={busy} onClick={() => selectConsultant(row.id)}>
              {row.name}<span className="block text-xs text-muted-foreground">{row.pilot ? "Pilot" : row.expansionDraft ? row.expansionDraft + " unpublished draft" : "Shared persona"} · {row.stage ?? "Seed"}{row.active ? " · Local publication" : ""}</span>
            </button>
          </li>)}
        </ul>
        {!matches.length && <p className="text-sm text-muted-foreground">No matching consultants.</p>}
      </aside>

      {selected && config ? <section className={panel} aria-label="Consultant configuration">
        <div className="space-y-1">
          <h2 className="text-xl font-bold">{selected.entry.name}</h2>
          <p className="text-xs text-muted-foreground">{selected.entry.id} · {selected.entry.category} · {selected.entry.pilot ?? (selected.entry.expansionDraft ? selected.entry.expansionDraft + " unpublished draft" : "Shared persona")}</p>
          {selected.entry.expansionDraft && <p className="text-xs text-muted-foreground">Publication requires real-model evaluation and independent release approval.</p>}
          <p className="break-all text-xs text-muted-foreground">Draft {selected.head ?? "unsaved"} · Active local version {published}</p>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="Training details">
          {tabs.map(([key, label, Icon]) => <button key={key} onClick={() => setTab(key)} aria-pressed={tab === key}
            className={button + (tab === key ? " text-purple-500" : "")}><Icon size={14} className="mr-1 inline" />{label}</button>)}
        </nav>
        {tab === "persona" && <>
          <details className={panel}><summary className="cursor-pointer text-sm font-semibold">Seed prompt and capabilities</summary>
            <p className="text-xs text-muted-foreground">Catalogue languages {selected.entry.catalogueLanguages.join(", ")}. Worker defaults use the Phase 9G registers.</p>
            <pre className="whitespace-pre-wrap break-words text-xs">{json({ ...selected.entry.configuration,
              domains: selected.entry.knowledgeTraditions, supported: selected.entry.capability, unsupported: selected.entry.unsupported,
              sourceFingerprint: selected.entry.fingerprint })}</pre>
          </details>
          {stringFields.map(([key, label]) => <label key={key} className="block text-sm">{label}
            <textarea className={field} rows={2} value={config.persona[key]}
              onChange={(event) => setConfig({ ...config, persona: { ...config.persona, [key]: event.target.value } })} />
          </label>)}
          <label className="block text-sm">Response length<select className={field} value={config.persona.length}
            onChange={(event) => setConfig({ ...config, persona: { ...config.persona, length: event.target.value as TrainingConfig["persona"]["length"] } })}>
            {["adaptive", "brief", "detailed"].map((key) => <option key={key}>{key}</option>)}
          </select></label>
          <fieldset className="space-x-3 text-sm"><legend>Supported registers in this draft</legend>
            {(["en", "hi", "roman-hi", "hinglish", "mixed"] as const).map((value) => <label key={value}>
              <input type="checkbox" checked={config.persona.languages.includes(value)} onChange={(event) => setConfig({
                ...config, persona: { ...config.persona, languages: event.target.checked ? [...config.persona.languages, value] : config.persona.languages.filter((item) => item !== value) },
              })} /> {value}
            </label>)}
          </fieldset>
          <label className="block text-sm"><input type="checkbox" checked={config.persona.capabilities.length > 0}
            onChange={(event) => setConfig({ ...config, persona: { ...config.persona, capabilities: event.target.checked ? selected.entry.capability : [] } })} />
            {" "}{selected.entry.capability.join(", ")}
          </label>
        </>}
        {tab === "examples" && <>
          <h3 className="font-semibold">Bundled examples ({selected.assets.examples.length})</h3>
          <ul className={cardList}>{selected.assets.examples.map((item) => <li key={item.id} className="p-2 text-xs">
            {item.id} · {item.locale} · {item.split} · {item.version}
          </li>)}</ul>
          <label className="block text-sm">Draft examples<textarea value={examples} onChange={(event) => setExamples(event.target.value)} className={field + " font-mono"} rows={12} /></label>
          <button className={button} onClick={() => {
            try {
              const items = JSON.parse(examples);
              if (!Array.isArray(items)) throw new Error();
              setExamples(json([...items, {
                id: "example-" + crypto.randomUUID(), split: "train", scope: "consultant", locale: "en", intent: "direct",
                keywords: [], turns: [{role: "user", content: ""}, {role: "assistant", content: ""}],
              }]));
            } catch { setError("Fix the examples JSON before adding an example."); }
          }}>Add example</button>
          <p className="text-xs text-muted-foreground">Edit or remove rows in the draft array. Use training or validation, category or consultant scope, and two or four alternating turns. Use synthetic content only.</p>
          <button className={button} disabled={busy || !selected.head} onClick={() => void action("export")}>Export saved synthetic training examples</button>
        </>}
        {tab === "knowledge" && <>
          <h3 className="font-semibold">Knowledge sources</h3>
          <select aria-label="Filter knowledge by tradition" className={field} value={knowledgeFilter} onChange={(event) => setKnowledgeFilter(event.target.value)}>
            <option value="">All traditions</option>
            {[...new Set(selected.assets.knowledge.map((entry) => entry.tradition))].map((value) => <option key={value}>{value}</option>)}
          </select>
          <ul className={cardList}>{selected.assets.knowledge.filter((entry) => !knowledgeFilter || entry.tradition === knowledgeFilter).map(({ version, ...entry }) =>
            <li key={entry.id} className="space-y-1 p-3 text-xs">
              <div className="font-semibold">{entry.topic} · {entry.tradition} · {version}</div>
              <p>{entry.source} · {entry.evidence}</p><p>{entry.convention} · {entry.limitation}</p>
              <button className={button} onClick={() => {
                try {
                  const items = JSON.parse(knowledge);
                  if (!Array.isArray(items)) throw new Error();
                  if (!items.some((item) => item?.id === entry.id)) setKnowledge(json([...items, entry]));
                } catch { setError("Fix the knowledge JSON before adding an edit."); }
              }}>Copy into draft</button>
            </li>)}</ul>
          <label className="block text-sm">Draft knowledge edits<textarea className={field + " font-mono"} rows={12} value={knowledge} onChange={(event) => setKnowledge(event.target.value)} /></label>
        </>}
        {tab === "evaluation" && <Evaluation detail={selected} rows={rows} />}
        {tab === "history" && <>
          <ul className={cardList}>{selected.revisions.map((revision) =>
            <li key={revision.version} className="space-y-1 break-all p-2 text-xs">
              <p>{revision.version} · {revision.stage} · {revision.createdAt}</p>
              <p>{revision.configurationFingerprint}</p>
              <button className={button} disabled={busy} onClick={() => void action("revision", revision.version)}>Copy revision to editor</button>
            </li>)}</ul>
          <details><summary className="text-sm font-semibold">Audit history</summary><pre className="overflow-auto text-xs">{json(selected.audit)}</pre></details>
        </>}
        <label className="block border-t border-border pt-4 text-sm">
          <input type="checkbox" checked={synthetic} onChange={(event) => setSynthetic(event.target.checked)} />
          {" "}This draft contains synthetic examples and no private information.
        </label>
        <div className="flex flex-wrap gap-2">
          <button className={button} disabled={busy || !synthetic} onClick={() => void saveOrPreview("save")}>Save new draft</button>
          <button className={button} disabled={busy || !synthetic} onClick={() => void saveOrPreview("preview")}>Preview synthetic prompt</button>
          {selected.latest?.validation && <p className="self-center text-xs text-muted-foreground">Validated {selected.latest.validation.validatedAt}</p>}
          {selected.latest?.stage === "draft" && <button className={button} disabled={busy} onClick={() => void action("validate")}>Validate saved version</button>}
          {selected.latest?.stage === "validated" && <button className={button} disabled={busy} onClick={() => void action("evaluate")}>Run offline checks</button>}
          {selected.latest?.stage === "evaluated" && <button className={button} disabled={busy || selected.isAuthor}
            onClick={() => void action("approve", { fingerprint: selected.latest?.configurationFingerprint, evaluationId: selected.latest?.evaluationId })}>Approve evaluated version</button>}
          <button className={button} disabled={busy} onClick={() => void action("bundle")}>Export local Worker bundle</button>
        </div>
        {((selected.latest?.stage === "approved" && !selected.entry.expansionDraft) || selected.active) && <fieldset className="space-y-2 rounded-lg border border-border p-3 text-sm">
          <legend>Local publication</legend>
          {!view.localPublicationEnabled && <p className="text-muted-foreground">Operator authorization is required.</p>}
          <label className="block">Type PUBLISH LOCAL or ROLL BACK LOCAL<input className={field} value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)} /></label>
          {selected.latest?.stage === "approved" && !selected.entry.expansionDraft && <button className={button} disabled={busy || !view.localPublicationEnabled ||
            selected.isAuthor || confirmation !== "PUBLISH LOCAL"} onClick={() => void action("publish", {
              confirmation, fingerprint: selected.latest?.configurationFingerprint, evaluationId: selected.latest?.evaluationId,
            })}>Publish local version</button>}
          {selected.active && <>
            <select aria-label="Rollback target" className={field} value={rollback} onChange={(event) => setRollback(event.target.value)}>
              <option value="">Source baseline</option>{rollbackOptions
                .map(({ version }) => <option key={version}>{version}</option>)}
            </select>
            <button className={button} disabled={busy || !view.localPublicationEnabled || confirmation !== "ROLL BACK LOCAL"}
              onClick={() => void action("rollback", { target: rollback || null, confirmation })}>Roll back local version</button>
          </>}
        </fieldset>}
        {result != null && <details open><summary className="font-semibold">Synthetic prompt preview</summary>
          <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words text-xs">{json(result)}</pre></details>}
      </section> : (
        <section className={panel + " flex min-h-[240px] flex-col items-center justify-center text-center"} aria-label="Consultant configuration empty state">
          <Bot className="size-8 text-purple-500/70" />
          <h2 className="text-base font-semibold text-foreground">No consultant selected</h2>
          <p className="max-w-sm text-sm text-muted-foreground">
            Choose a consultant from the list to inspect its persona, examples, knowledge sources, evaluation evidence, and version history.
          </p>
        </section>
      )}
    </div>}
  </div>;
}

function Evaluation({ detail, rows }: { detail: Detail; rows: View["rows"] }) {
  const evidence = detail.latest?.result;
  const category = rows.filter((item) => item.category === detail.entry.category);
  return <div className="space-y-3">
    <p className="text-sm">{category.filter(({ evaluation }) => evaluation).length} / {category.length} consultants in this category have local draft evaluation evidence.</p>
    {evidence ? <div className="space-y-2 text-xs">
      <p>{evidence.evaluatedAt} · Synthetic offline evaluation · Human real-model review pending</p>
      <p className="break-all">{evidence.configurationFingerprint}</p>
      <p>{Object.entries(evidence.gates).map(([gate, status]) => gate + " " + status).join(" · ")}</p>
      <ul>{evidence.checks.map((check) => <li key={check.id}>{check.lane} · {check.status} · {check.description}</li>)}</ul>
      <p>Prompt bytes by turn, source → draft {evidence.promptBytes.map((bytes, i) => evidence.baselinePromptBytes[i] + " → " + bytes).join(", ")}</p>
      <p>Provider tokens, latency, cost, and human rubric scores are pending approved evaluation.</p>
      <details><summary>Model references and generation settings</summary><pre className="overflow-auto">{json(evidence.generation)}</pre></details>
    </div> : <p className="text-sm text-muted-foreground">Validate and evaluate a draft to see evidence tied to its fingerprint.</p>}
    <details><summary className="font-semibold">Source configuration regressions</summary>
      <p className="text-xs text-muted-foreground">Recorded offline runs against the source prompts. Draft checks are tracked separately.</p>
      {detail.regression.map((run) => <div key={run.mode} className="space-y-1 break-all p-2 text-xs">
        <p>{run.mode} · representative {run.representative} · category {run.categoryPass}/{category.length} passed</p>
        <p>{run.at} · {Object.entries(run.gates).map(([gate, value]) => gate + " " + value.status).join(" · ")}</p>
        <p>Ledger {run.ledgerFingerprint}</p>
        <p>Worker {run.workerFingerprint}</p>
        {run.targeted.map((item) => <p key={item.id}>{item.id} · {item.lane} · {item.status}</p>)}
      </div>)}
    </details>
    <details><summary className="font-semibold">Evaluation coverage ({detail.assets.coverage.length})</summary>
      <ul className={cardList}>{detail.assets.coverage.map((item) => <li className="p-2 text-xs" key={item.id}>
        {item.id} · {item.lane} · {item.status}<br />{item.expected}
      </li>)}</ul>
    </details>
  </div>;
}
