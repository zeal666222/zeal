// Parses the body of POST /api/chat/ai/{consultantId} (Server-Sent Events, `data: {json}` lines),
// mirroring apps/web/hooks/useChat.ts so the test sees exactly what the UI consumes.
export function parseSse(body) {
  const events = [];
  let text = "";
  let done = null;
  let error = null;
  let tarotSpread = null;
  let kundali = false;
  const stages = [];
  for (const line of String(body ?? "").split("\n")) {
    if (!line.startsWith("data: ")) continue;
    const data = line.slice(6).trim();
    if (!data || data === "[DONE]") continue;
    let ev;
    try { ev = JSON.parse(data); } catch { continue; }
    events.push(summarizeEvent(ev));
    if (typeof ev.error === "string") error = ev.error;
    if (ev.delta) text += ev.delta;
    if (ev.stage?.label) stages.push(ev.stage.label);
    if (ev.type === "tarot_spread") tarotSpread = { spreadName: ev.spreadName ?? null, cards: (ev.cards ?? []).map((c) => c?.name ?? c?.card ?? c).slice(0, 12) };
    if (ev.type === "kundali_chart") kundali = true;
    if (ev.done) done = ev;
  }
  const finalText = done?.message?.content ?? done?.fullText ?? text;
  return {
    completed: !!done && !error,
    truncated: !!done?.truncated,
    error,
    text: typeof finalText === "string" ? finalText : text,
    streamedText: text,
    messageId: done?.message?.id ?? null,
    suggestions: Array.isArray(done?.suggestions) ? done.suggestions.map((s) => s?.label ?? s?.text ?? s).slice(0, 6) : [],
    tarotSpread,
    kundaliEvent: kundali,
    stages,
    eventCount: events.length,
    eventTypes: [...new Set(events.map((e) => e.kind))],
  };
}

function summarizeEvent(ev) {
  const kind = ev.type ?? (ev.done ? "done" : ev.delta ? "delta" : ev.stage ? "stage" : ev.stageDone ? "stageDone" : ev.filler ? "filler" : ev.billing ? "billing" : ev.userMessageId ? "ack" : ev.error ? "error" : ev.profileUpdated ? "profile" : "other");
  return { kind };
}
