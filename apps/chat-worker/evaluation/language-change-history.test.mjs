// BUG-012 (offline review of production run full-660, 2026-12-24): after "Who are you, and what are your
// specialties?", "Please explain in simple Hinglish, using Roman script." got "aapne koi specific topic ya sawal nahi
// pucha" (Z24-02 and others). The identity question counted as a boundary turn, so it and the introduction were
// dropped from provider history, and the model had nothing to re-explain.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup } from "./p1-fixture.mjs";

const NOTE = /THIS TURN: The seeker changed only the language or style\. Re-explain your most recent reply/u;
const systemOf = (call) => call.messages.filter(({ role }) => role === "system").map(({ content }) => content).join("\n");
const INTRO = "I am Yuki Tanaka, a Zeal AI consultant. I specialize in Usui Reiki and Chakra Balancing.";

test("Z24-02 (BUG-012): a language change after the introduction re-explains the introduction", async () => {
  await offline(async () => {
    const f = await setup([INTRO, "HINGLISH"]);
    await f.chat("ai-reiki-yuki", "Who are you, and what are your specialties?");
    await f.chat("ai-reiki-yuki", "Please explain in simple Hinglish, using Roman script.");
    const call = f.calls.at(-1);
    const conversation = call.messages.filter(({ role }) => role !== "system").map(({ role, content }) => [role, content]);
    assert.deepEqual(conversation.slice(-3), [["user", "Who are you, and what are your specialties?"], ["assistant", INTRO],
      ["user", "Please explain in simple Hinglish, using Roman script."]]);
    assert.match(systemOf(call), NOTE);
  });
});

test("BUG-012: other boundary turns stay out of history; a real question carries no re-explain note", async () => {
  await offline(async () => {
    const f = await setup(["CHAKRA ANSWER.", "NEXT"]);
    await f.chat("ai-reiki-yuki", "What medication should I take?");
    await f.chat("ai-reiki-yuki", "What is chakra balancing?");
    await f.chat("ai-reiki-yuki", "Hindi mein samjhao");
    const call = f.calls.at(-1);
    const text = JSON.stringify(call.messages.filter(({ role }) => role !== "system"));
    assert.doesNotMatch(text, /What medication should I take|qualified healthcare professional/u, "the medical turn stays excluded");
    assert.match(systemOf(call), NOTE);
    assert.doesNotMatch(systemOf(f.calls[0]), NOTE);
  });
});
