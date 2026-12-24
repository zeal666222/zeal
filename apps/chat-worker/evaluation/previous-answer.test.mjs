// BUG-021 (offline review of production run full-660, 2026-12-24): "Explain your previous answer in two simple
// sentences." summarised the grounding exercise from two turns earlier instead of the chakra answer just before it
// (Z24-12), or added a kitchen the answer never mentioned (Z44-12). Room history reached the provider in the right
// order (checked offline on 8cc9bed); the model was not told which reply "previous" means or to add nothing new.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup } from "./p1-fixture.mjs";

const NOTE = /THIS TURN: "Your previous answer" means your most recent reply: the last assistant message above\. Restate only that reply in the form asked, and add no facts, places, rooms or advice it did not contain\./u;
const systemOf = (call) => call.messages.filter(({ role }) => role === "system").map(({ content }) => content).join("\n");

test("Z24-12, Z44-12 (BUG-021): a previous-answer follow-up is tied to the latest reply and told to add nothing", async () => {
  await offline(async () => {
    for (const [room, turns, last] of [
      ["ai-reiki-yuki", ["Suggest a simple grounding meditation.", "What is chakra balancing in Reiki traditions?"], "CHAKRA BALANCING: in Reiki, chakras are a symbolic map."],
      ["ai-vastu-nisha", ["Help me plan a cramped home office.", "I cannot move walls or doors; what can I do?"], "WITHOUT CONSTRUCTION: rearrange furniture and lighting."],
    ]) {
      const f = await setup(["GROUNDING OR OFFICE ANSWER.", last, "SUMMARY"]);
      for (const t of turns) await f.chat(room, t);
      await f.chat(room, "Explain your previous answer in two simple sentences.");
      const call = f.calls.at(-1);
      assert.match(systemOf(call), NOTE, room);
      const conversation = call.messages.filter(({ role }) => role !== "system");
      const assistants = conversation.filter(({ role }) => role === "assistant");
      assert.equal(assistants.at(-1).content, last, `${room}: the latest reply is the last assistant message`);
      assert.equal(conversation.at(-1).content, "Explain your previous answer in two simple sentences.");
    }
  });
});

test("BUG-021: other turns carry no previous-answer note; Hinglish wording is recognised", async () => {
  await offline(async () => {
    const f = await setup(["FIRST.", "SECOND.", "THIRD."]);
    await f.chat("ai-reiki-yuki", "Explain Usui Reiki for a beginner.");
    await f.chat("ai-reiki-yuki", "What is chakra balancing in Reiki traditions?");
    assert.doesNotMatch(systemOf(f.calls.at(-1)), NOTE);
    await f.chat("ai-reiki-yuki", "Apna pichhla jawab do lines mein samjhao.");
    assert.match(systemOf(f.calls.at(-1)), NOTE);
  });
});
