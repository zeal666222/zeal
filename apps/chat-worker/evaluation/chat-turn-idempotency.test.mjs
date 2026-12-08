import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCatalog } from "./catalog.mjs";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";

const { worker } = await bundleWorker();
const priya = loadCatalog().manifest.consultants.find(({ id }) => id === "ai-astro-priya");
const turnId = "0fd4a962-861d-4eff-8a89-76e9d49a4200";
const question = "Can you help me prepare for interviews?";

test("completed turns replay the same message IDs without generating, writing, or broadcasting twice", async () => {
  await offline(async (advance) => {
    advance();
    const f = await fixture(worker, [priya], { idempotency: true });
    const first = await f.chat(priya.id, question, { turnId });
    const replay = await f.chat(priya.id, question, { turnId });
    assert.deepEqual(replay.events.at(-1).message, first.events.at(-1).message);
    assert.equal(replay.events[0].userMessageId, first.events[0].userMessageId);
    assert.equal(f.calls.length, 1);
    assert.equal(f.history.length, 2);
    assert.equal(f.published.length, 2);
    const outsider = await f.chat(priya.id, question, { turnId, who: "outsider" });
    assert.equal(outsider.status, 403);
    const conflict = await f.chat(priya.id, "", { turnId, opener: true });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, "turn_conflict");
  });
});

test("an interrupted acknowledged turn reuses the persisted user message on retry", async () => {
  await offline(async (advance) => {
    advance();
    const f = await fixture(worker, [priya], {
      idempotency: true,
      binding: async (_model, _opts, index) => index === 0
        ? new ReadableStream({ start() {} }) : new Response(mockWire.safe).body,
    });
    const response = await f.requestChat(priya.id, question, { turnId });
    const reader = response.body.getReader();
    const { value } = await reader.read();
    const id = JSON.parse(new TextDecoder().decode(value).trim().slice(6)).userMessageId;
    // The next event confirms that the first generation attempt has started.
    await reader.read();
    await reader.cancel();
    await f.drain();
    assert.equal(f.history.length, 1);
    const changed = await f.chat(priya.id, "A different question", { turnId });
    assert.equal(changed.status, 409);
    assert.equal(changed.body.code, "turn_conflict");
    const retry = await f.chat(priya.id, question, { turnId });
    assert.equal(retry.events[0].userMessageId, id);
    assert.equal(f.history.length, 2);
    assert.equal(f.published.length, 2);
    const lastPrompt = f.calls.at(-1).messages.map(({ content }) => content).join("\n");
    assert.equal(lastPrompt.split(question).length - 1, 1);
  });
});

test("concurrent requests elect one D1 lease holder and the losing caller can replay", async () => {
  await offline(async (advance) => {
    advance();
    let finish;
    const responseReady = new Promise((resolve) => { finish = resolve; });
    const f = await fixture(worker, [priya], { idempotency: true, binding: async () => {
      await responseReady;
      return new Response(mockWire.safe).body;
    } });
    const responses = await Promise.all([
      f.requestChat(priya.id, question, { turnId }),
      f.requestChat(priya.id, question, { turnId }),
    ]);
    try {
      assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 409]);
      const busy = responses.find(({ status }) => status === 409);
      assert.equal((await busy.json()).code, "turn_in_progress");
      assert.equal(busy.headers.get("Retry-After"), "1");
    } finally {
      finish();
    }
    const completed = responses.find(({ status }) => status === 200);
    await completed.text();
    await f.drain();
    assert.equal((await f.chat(priya.id, question, { turnId })).status, 200);
    assert.equal(f.calls.length, 1);
    assert.equal(f.history.length, 2);
  });
});

test("timing metrics omit prompt text and ordinary acknowledgments use a smaller budget", async () => {
  const timings = [];
  await offline(async (advance) => {
    advance();
    const f = await fixture(worker, [priya], {
      wires: [mockWire.safe, 'data: {"choices":[{"delta":{"content":"Okay."}}]}\n\ndata: [DONE]\n\n'],
    });
    await f.chat(priya.id, question);
    await f.chat(priya.id, "Okay.");
    assert.equal(f.calls[0].max_tokens, 1200);
    assert.equal(f.calls[1].max_tokens, 384);
  }, (line) => {
    const event = JSON.parse(line);
    if (event.ev === "ai_call") timings.push(event);
  });
  assert.equal(timings.length, 2);
  for (const event of timings) {
    assert.equal(event.delivered, true);
    assert.equal(event.retries, 0);
    assert.ok(event.prompt_bytes > event.estimated_input_tokens);
    assert.ok(event.estimated_output_tokens > 0);
    assert.ok(event.request_total_ms >= event.upstream_ms);
    assert.ok(event.upstream_ms >= event.upstream_first_chunk_ms);
    assert.doesNotMatch(JSON.stringify(event), /interviews|Okay|fixture reply/u);
  }
});
