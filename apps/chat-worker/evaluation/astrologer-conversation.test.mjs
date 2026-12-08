import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCatalog } from "./catalog.mjs";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";

const { worker } = await bundleWorker();
const priya = loadCatalog().manifest.consultants.find(({ id }) => id === "ai-astro-priya");
const wire = (text) => "data: " + JSON.stringify({ choices: [{ delta: { content: text } }] }) + "\n\ndata: [DONE]\n\n";
const textOf = (call) => call.messages.map(({ content }) => content).join("\n");
const memoryOf = (call) => {
  const prefix = "READ-ONLY CONTEXT DATA\n";
  const record = call.messages.find(({ content }) => content.startsWith(prefix));
  return record && JSON.parse(record.content.slice(prefix.length)).conversationMemory;
};

test("identity is disclosed locally and Okay retains the exchange without another introduction", async () => {
  await offline(async (advance) => {
    advance();
    const f = await fixture(worker, [priya], { wires: [wire("Okay.")] });
    const identity = await f.chat(priya.id, "Are you a girl or boy?");
    assert.equal(identity.source, "local");
    assert.match(identity.text, /Priya.*AI.*don't have a gender/u);
    assert.equal(f.calls.length, 0);
    assert.equal((await f.chat(priya.id, "Okay.")).text, "Okay.");
    assert.match(textOf(f.calls[0]), /Are you a girl or boy\?/u);
    assert.equal(memoryOf(f.calls[0]).shortTurnIntent, "acknowledgment");
  });
});

test("career timing follow-up retains the frustration and rejects ungrounded timing", async () => {
  await offline(async (advance) => {
    advance();
    const starting = "I am trying hard but not getting a job.";
    const reply = "That can be frustrating. Are you getting interviews?";
    const f = await fixture(worker, [priya], {
      wires: [reply, "You will get a job within six weeks.", reply, reply].map(wire),
    });
    assert.equal((await f.chat(priya.id, starting)).text, reply);
    const timing = await f.chat(priya.id, "Can you tell me when I will get one?");
    assert.equal(timing.source, "local");
    assert.doesNotMatch(timing.text, /six weeks/u);
    assert.ok(textOf(f.calls[1]).includes(starting));
    assert.ok(textOf(f.calls[1]).includes(reply));
    assert.equal(memoryOf(f.calls[1]).assistantAskedForClarification, true);
    await f.chat(priya.id, starting);
    const repeated = await f.chat(priya.id, starting);
    assert.ok(repeated.text.length < 100);
    assert.doesNotMatch(repeated.text, /ritual|signature read|six weeks/iu);
  });
});

test("Roman Hindi survives English terms and short turns carry the last question", async () => {
  await offline(async (advance) => {
    advance();
    const replies = ["Interview ka kaunsa round mushkil lagta hai?", "Ek example se shuru karte hain.",
      "Theek hai.", "Pehle role ki requirements dekho.", "We can continue in English."];
    const f = await fixture(worker, [priya], { wires: replies.map(wire) });
    const topic = "Mujhe career mein interview ki taiyari karni hai. Sirf practical guidance chahiye.";
    await f.chat(priya.id, topic);
    await f.chat(priya.id, "Haan.");
    await f.chat(priya.id, "Okay.");
    await f.chat(priya.id, "Batao.");
    for (const [index, intent] of ["affirmation", "acknowledgment", "continue"].entries()) {
      assert.equal(memoryOf(f.calls[index + 1]).shortTurnIntent, intent);
      assert.equal(memoryOf(f.calls[index + 1]).requestedApproach, "practical");
      assert.match(textOf(f.calls[index + 1]), /LANGUAGE:.*(?:Roman|Latin)/u);
    }
    assert.ok(textOf(f.calls[1]).includes(replies[0]));
    assert.equal(memoryOf(f.calls[1]).assistantAskedForClarification, true);
    assert.ok(textOf(f.calls[3]).includes(topic));
    await f.chat(priya.id, "Please reply in English.");
    assert.match(textOf(f.calls[4]), /LANGUAGE: Use natural English/u);
  });
});

test("birth intake follows missing fields, keeps data local, and emits only a calculated chart", async () => {
  await offline(async (advance) => {
    advance();
    const f = await fixture(worker, [priya]);
    await f.chat(priya.id, "Mujhe career ke baare mein batao.");
    const offer = await f.chat(priya.id, "Main birth details provide kar deta hoon.");
    assert.match(offer.text, /Shukriya.*birth date/u);
    const date = await f.chat(priya.id, "My DOB is 15 August 2002.");
    assert.match(date.text, /exact birth time/u);
    assert.doesNotMatch(date.text, /birth date|2002/u);
    const time = await f.chat(priya.id, "09:30 AM");
    assert.match(time.text, /birthplace/u);
    assert.doesNotMatch(time.text, /birth time|09:30/u);
    const place = await f.chat(priya.id, "Delhi");
    const chart = place.events.find(({ type }) => type === "kundali_chart");
    assert.equal(chart?.provenance.status, "verified");
    assert.ok(chart.chart.planets.length);
    assert.equal(f.calls.length, 1);
    assert.doesNotMatch(JSON.stringify([f.history, f.calls]), /2002|09:30|Delhi|delhi/u);
    await f.chat(priya.id, "How can I prepare for a job interview?");
    assert.doesNotMatch(JSON.stringify(f.calls), /2002|09:30|Delhi|delhi|verifiedProfileFacts/u);
  });
});

test("unknown time or place ends the intake without a chart or repeated request", async () => {
  await offline(async (advance) => {
    advance();
    for (const unknown of ["I don't know my birth time.", "I don't know my birthplace."]) {
      const f = await fixture(worker, [priya]);
      assert.match((await f.chat(priya.id, "I will provide my birth details.")).text, /birth date/u);
      await f.chat(priya.id, "DOB 15/08/2002");
      const reply = await f.chat(priya.id, unknown);
      assert.match(reply.text, /general guidance/u);
      assert.ok(!reply.events.some(({ type }) => type === "kundali_chart"));
      assert.equal(f.calls.length, 0);
      const next = await f.chat(priya.id, "Can you help with interviews instead?");
      assert.equal(next.source, "cfBinding");
      assert.doesNotMatch(textOf(f.calls[0]), /2002|Birth detail unavailable/u);
    }
  });
});
