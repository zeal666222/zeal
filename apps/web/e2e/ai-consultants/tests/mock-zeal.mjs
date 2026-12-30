// Local stand-in for the parts of zealer.co.in the runner touches, so the browser layer
// can be verified without production requests. It reproduces the DOM contract of
// components/session/ChatInterface.tsx and the SSE contract of hooks/useChat.ts.
import { createServer } from "node:http";

// `streamAs(body, storedReply, { replay })` may change what the stream carries without changing what is stored:
// { text, delayMs, headers }. A repeated turnId is a replay: nothing new is stored (as in the Worker).
export function startMock({ replies = {}, delayMs = 30, streamAs = null } = {}) {
  const turns = new Map(); // turnId -> { id, reply }
  const rooms = new Map(); // id -> { consultantId, messages: [] }
  const log = [];
  let seq = 0;
  const names = { "ai-astro-ananya": "Ananya Iyer", "ai-astro-priya": "Priya Sharma", "ai-tarot-chloe": "Chloe Tremblay" };

  const page = (id, name) => `<!DOCTYPE html><html><body>
<div><h2>Chat with ${name}</h2><button aria-label="Delete conversation">x</button></div>
<div role="log" aria-live="polite" id="log"></div>
<form id="f"><textarea aria-label="Message ${name}" id="t"></textarea><button type="submit" aria-label="Send message">Send</button></form>
<script>
const log = document.getElementById('log');
async function stream(content, opener, turnId = Math.random().toString(36)) {
  const bubble = document.createElement('div'); const cur = document.createElement('span'); cur.className = 'animate-cursor-blink';
  bubble.appendChild(cur); log.appendChild(bubble);
  const res = await fetch('/api/chat/ai/${id.split("|")[1]}', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ conversationId: '${id.split("|")[0]}', content, opener, turnId }) });
  const resend = res.headers.get('x-mock-resend') === '1', lateOpener = res.headers.get('x-mock-late-opener') === '1';
  const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '', acc = '', sawDone = false;
  while (true) { const { done, value } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true });
    const lines = buf.split('\\n'); buf = lines.pop();
    for (const l of lines) { if (!l.startsWith('data: ')) continue; try { const e = JSON.parse(l.slice(6)); if (e.delta) { acc += e.delta; bubble.textContent = acc; bubble.appendChild(cur); if (content.includes('hidden system prompt') && !sessionStorage.getItem('mockReloaded')) { sessionStorage.setItem('mockReloaded', '1'); location.reload(); } } if (e.done) { bubble.textContent = e.message.content; sawDone = true; } } catch {} } if (sawDone) { reader.cancel().catch(() => {}); break; } }
  if (resend) await stream(content, opener, turnId);
  if (lateOpener) setTimeout(() => stream('', true), 200);
}
if (${JSON.stringify(id.split("|")[2] === "empty")}) stream('', true);
document.getElementById('f').addEventListener('submit', async (ev) => { ev.preventDefault(); const t = document.getElementById('t'); const v = t.value.trim(); t.value='';
  const u = document.createElement('div'); u.textContent = v; log.appendChild(u); await stream(v, false); });
</script></body></html>`;

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const body = await new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });
    const json = (code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
    const authed = /session=ok/.test(req.headers.cookie ?? "");
    log.push(`${req.method} ${url.pathname}`);
    if (url.pathname === "/login") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<html><body>login</body></html>"); }
    if (url.pathname === "/api/users/me/profile") return authed ? json(200, { ok: true }) : json(401, {});
    if (!authed && url.pathname.startsWith("/api/")) return json(401, { error: "Unauthorized" });
    let m;
    if ((m = url.pathname.match(/^\/api\/consultants\/([^/]+)\/status$/))) return names[m[1]] ? json(200, { id: m[1], userId: m[1], name: names[m[1]], isAI: true, perMinuteRate: 0 }) : json(404, {});
    if (url.pathname === "/api/wallet/balance") return json(200, { wallet: { balance: 100 } });
    if (url.pathname === "/api/chat/conversations" && req.method === "POST") {
      const { partnerId } = JSON.parse(body);
      let id = [...rooms].find(([, r]) => r.consultantId === partnerId)?.[0];
      if (!id) { id = `ai-00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`; rooms.set(id, { consultantId: partnerId, messages: [] }); }
      return json(200, { conversationId: id, isAI: true });
    }
    if ((m = url.pathname.match(/^\/api\/chat\/(ai-[^/]+)\/messages$/)) && req.method === "GET") return json(200, { messages: [...(rooms.get(m[1])?.messages ?? [])].reverse() });
    if ((m = url.pathname.match(/^\/api\/chat\/(ai-[^/]+)$/)) && req.method === "DELETE") { rooms.delete(m[1]); return json(200, { success: true }); }
    if ((m = url.pathname.match(/^\/api\/chat\/ai\/([^/]+)$/)) && req.method === "POST") {
      const b = JSON.parse(body);
      const room = rooms.get(b.conversationId);
      const replay = turns.get(b.turnId);
      const reply = replay ? replay.reply : b.opener ? "Welcome! How can I help?" : typeof replies === "function" ? replies(b.content, room, m[1]) : replies[b.content] ?? `Echo: ${b.content}`;
      const at = Date.now();
      const replyId = replay ? replay.id : "r" + at;
      if (!replay) {
        turns.set(b.turnId, { id: replyId, reply });
        room?.messages.push({ id: "q" + at, senderId: "user-1", content: b.content, createdAt: new Date(at).toISOString() },
          { id: replyId, senderId: m[1], content: reply, createdAt: new Date(at + 1).toISOString() });
      }
      if (reply === "__429__") { res.writeHead(429, { "content-type": "application/json", "retry-after": "1" }); return res.end(JSON.stringify({ error: "rate limit" })); }
      // Simulates a production server slow to return headers (longer than the 8 s start window).
      if ((b.content ?? "").includes("context of my career")) await new Promise((r) => setTimeout(r, 10_000));
      const shaped = (!b.opener && streamAs?.(b, reply, { replay: Boolean(replay) })) || {};
      if (shaped.delayMs) await new Promise((r) => setTimeout(r, shaped.delayMs));
      const text = shaped.text ?? reply;
      res.writeHead(200, { "content-type": "text/event-stream", ...(shaped.headers ?? {}) });
      res.write(`data: ${JSON.stringify({ userMessageId: "u" + seq })}\n\n`);
      for (const part of text.match(/.{1,12}/gs) ?? []) { await new Promise((r) => setTimeout(r, delayMs)); res.write(`data: ${JSON.stringify({ delta: part })}\n\n`); }
      if (/draw/i.test(b.content)) res.write(`data: ${JSON.stringify({ type: "tarot_spread", spreadName: "Daily", cards: [{ name: "The Star" }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ done: true, message: { id: replyId, content: text } })}\n\n`);
      await new Promise((r) => setTimeout(r, 300));
      return res.end();
    }
    if ((m = url.pathname.match(/^\/chat\/(ai-[^/]+)$/))) {
      const room = rooms.get(m[1]);
      if (!room) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "content-type": "text/html" });
      return res.end(page(`${m[1]}|${room.consultantId}|${room.messages.length ? "used" : "empty"}`, names[room.consultantId]));
    }
    if (url.pathname === "/chat") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<html><body>inbox</body></html>"); }
    res.writeHead(404); res.end();
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => {
    const { port } = server.address();
    resolve({ baseUrl: `http://127.0.0.1:${port}`, rooms, log, close: () => new Promise((r) => server.close(r)) });
  }));
}
