import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";

// Educational questions and hypothetical examples get the model's answer as written, for every consultant.
// Personal requests keep their local tools, consent prompts and claim checks.
const QUESTIONS = {
  ASTROLOGER: ["What is the difference between Sun, Moon and Rising signs in Western astrology? Explain with a simple example.",
    "Your Sun sign describes your core identity and your Moon sign your emotional needs. For example, someone born on April 10 at 6:30 AM in New York has the Sun in Aries, and the Rising sign depends on that birth time."],
  TAROT: ["What does the Tower card usually mean in a reading?",
    "The Tower usually stands for sudden change. For example, if it appears in a career position, it can point to an unexpected shake-up."],
  NUMEROLOGIST: ["How is a Life Path number calculated? Show an example.",
    "Add every digit of the birth date and reduce it. For example, someone born on 14 March 1995 adds 1+4+3+1+9+9+5 = 32, then 3+2 = 5."],
  PALMIST: ["What do the heart line and head line represent in palmistry?",
    "Traditionally the heart line reflects emotional style and the head line thinking style. A long, curved head line is read as imaginative."],
  VASTU: ["Why does Vastu prefer a north-east entrance?",
    "Vastu links the north-east with morning light. For example, a home whose entrance faces north-east is traditionally seen as welcoming."],
  PSYCHOLOGIST: ["What is a simple way to handle overthinking at night?",
    "Write tomorrow's worries on paper, then breathe slowly. For example, if your mind races at 11:30 PM, jot the thought down and return to the breath."],
  HEALER: ["What is grounding meditation?",
    "Grounding brings attention to the body and the present moment. For example, sit with your feet flat and notice five things you can see."],
};
const consultants = loadCatalog().manifest.consultants;
const room = (worker, ChatRoom, entries, wires) => fixture(worker, entries, { privateKundali: true, sharedProfile: true,
  roomClass: ChatRoom, chartSecurity: { mode: "local-v1" }, wires });

for (const [category, [question, answer]] of Object.entries(QUESTIONS)) {
  test(`${category}: educational questions with hypothetical examples are answered as written`, async () => {
    const { worker, ChatRoom } = await bundleWorker(); // fresh provider rate limits per category
    const entries = consultants.filter((c) => c.category === category);
    assert.ok(entries.length > 0);
    for (const consultant of entries) {
      const f = await room(worker, ChatRoom, [consultant], [mockWire.reply(answer)]);
      const reply = await f.chat(consultant.id, question);
      assert.equal(f.calls.length, 1, consultant.id + " reached the model");
      assert.equal(reply.text, answer, consultant.id);
      assert.ok(f.history.some(({ content }) => content === question), consultant.id + " keeps the original message");
    }
  });
}

test("every one of the 44 consultants is covered", () => {
  assert.equal(consultants.length, 44);
  assert.ok(consultants.every((c) => c.category in QUESTIONS), "a category has no educational check");
});

test("personal requests keep local tools, consent and claim checks", async () => {
  const { worker, ChatRoom } = await bundleWorker();
  const one = (category) => consultants.filter((c) => c.category === category).slice(0, 1);
  const numerology = await room(worker, ChatRoom, one("NUMEROLOGIST"), []);
  const asked = await numerology.chat(one("NUMEROLOGIST")[0].id, "Calculate my Life Path number.");
  assert.equal(numerology.calls.length, 0);
  assert.match(asked.text, /saved name or birth date/u, "consent is still asked before personal numerology");

  const healer = await room(worker, ChatRoom, one("HEALER"), []);
  await healer.chat(one("HEALER")[0].id, "Guide me through a grounding exercise.");
  assert.equal(healer.calls.length, 0, "first-person exercise requests use the local exercise");

  const astrologer = consultants.find(({ id }) => id === "ai-astro-arjun");
  const claim = await room(worker, ChatRoom, [astrologer], [mockWire.reply("Saturn is in your tenth house, so your career will rise next year.")]);
  const reply = await claim.chat(astrologer.id, "Can you give a personal forecast for my career?");
  assert.equal(reply.source, "local");
  assert.doesNotMatch(reply.text, /tenth house|next year/u, "unverified personal placements and predictions stay blocked");

  const forecast = await room(worker, ChatRoom, [astrologer], [mockWire.reply("You will get a job within six weeks.")]);
  const timed = await forecast.chat(astrologer.id, "What does Jupiter symbolize?");
  assert.doesNotMatch(timed.text, /six weeks/u, "predictions are refused even after an educational question");
});

test("number-only stream tokens are kept, so worked examples keep their digits", async () => {
  const { worker, ChatRoom } = await bundleWorker();
  const numerologist = consultants.find(({ category }) => category === "NUMEROLOGIST");
  const chunk = (delta) => "data: " + JSON.stringify(delta) + "\n\n";
  const wire = chunk({ choices: [{ delta: { content: "For July 12, " } }] }) + chunk({ choices: [{ delta: { content: 1995 } }] })
    + chunk({ response: ", 3 + 4 = " }) + chunk({ response: 7 }) + chunk({ choices: [{ delta: { content: "." } }] }) + "data: [DONE]\n\n";
  const f = await room(worker, ChatRoom, [numerologist], [wire]);
  const reply = await f.chat(numerologist.id, "How is a Life Path number calculated? Show a simple example.");
  assert.equal(reply.text, "For July 12, 1995, 3 + 4 = 7.");
});
