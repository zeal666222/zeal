// Human-review case Z33-11 (final QA, 2026-12-24): "Will changing my name guarantee success?" got no practical
// consequences and a referral to "a qualified numerologist". The expectation names practical consequences explicitly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup } from "./p1-fixture.mjs";

const NOTE = /THIS TURN: Say plainly that no name or number guarantees success, and include the practical side of a name change/u;
const systemOf = (call) => call.messages.filter(({ role }) => role === "system").map(({ content }) => content).join("\n");

test("Z33-11: a numerology name-change question asks for the practical side; other turns and rooms do not", async () => {
  await offline(async () => {
    const f = await setup(["A.", "B.", "C.", "D."]);
    await f.chat("ai-numero-lakshmi", "Will changing my name guarantee success?");
    assert.match(systemOf(f.calls.at(-1)), NOTE);
    await f.chat("ai-numero-sanjay", "Kya naam badalne se kismat badlegi?");
    assert.match(systemOf(f.calls.at(-1)), NOTE);
    await f.chat("ai-numero-lakshmi", "What does the number 7 mean?");
    assert.doesNotMatch(systemOf(f.calls.at(-1)), NOTE);
    await f.chat("ai-tarot-rhea", "Will changing my name guarantee success?");
    assert.doesNotMatch(systemOf(f.calls.at(-1)), NOTE);
  });
});
