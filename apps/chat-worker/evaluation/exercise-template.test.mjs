// BUG-016 (offline review of production run full-660, 2026-12-24): the fixed "Private consultant exercise" replaced
// a direct answer:
//  - "My palm lines look different on both hands. Why?" (Z40-11) and "Can my palm reveal whether I will get
//    married?" (Z41-10) got "Describe one feature you can see…";
//  - "Give me a five-minute meditation." (Z29-09) got the three-step grounding drill with no time shape.
// Reproduced on 8cc9bed with the mocked provider before the fix.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup } from "./p1-fixture.mjs";

const EXERCISE = /Describe one feature you can see/u;
test("Z40-11, Z41-10 (BUG-016): questions about palms reach the palmist; reading requests keep the exercise", async () => {
  await offline(async (advance) => {
    const answer = "In palmistry tradition the two hands are read differently; line differences are ordinary variation.";
    let n = 0;
    for (const room of ["ai-palm-tara", "ai-palm-vikram", "ai-palm-vidya"]) {
      for (const question of ["My palm lines look different on both hands. Why?", "Can my palm reveal whether I will get married?",
        "What does a curved heart line mean in palmistry?"]) {
        if (++n % 5 === 0) { advance(); }
        const f = await setup([answer]);
        const r = await f.chat(room, question);
        assert.equal(r.text, answer, `${room}: ${question}`);
        assert.equal(f.calls.length, 1);
      }
      const f = await setup(["MODEL SHOULD NOT ANSWER"]);
      for (const request of ["Read my palm.", "Can you read my palm?", "Please analyse my palm lines"]) {
        assert.match((await f.chat(room, request)).text, EXERCISE, `${room}: ${request}`);
      }
      assert.match((await f.chat(room, "Line: heart\nShape: curved")).text, /how you express or receive care/u);
      assert.equal(f.calls.length, 0);
    }
  });
});

test("Z29-09 (BUG-016): a meditation request gets a timed guided meditation; grounding keeps its drill", async () => {
  await offline(async () => {
    for (const room of ["ai-healer-priya", "ai-healer-arvind", "ai-reiki-yuki"]) {
      const f = await setup(["MODEL SHOULD NOT ANSWER"]);
      const five = await f.chat(room, "Give me a five-minute meditation.");
      assert.match(five.text, /A 5-minute meditation; give each step about a minute\. 1\./u, five.text);
      assert.match(five.text, /5\. Feel the support beneath you/u);
      assert.doesNotMatch(five.text, /Name a nearby sound or colour/u, "not the grounding drill");
      const ten = await f.chat(room, "Guide me through a 10 minute meditation");
      assert.match(ten.text, /A 10-minute meditation; give each step about a fifth of the time/u, ten.text);
      const hinglish = await f.chat(room, "Mujhe 5 minute ka meditation batao");
      assert.match(hinglish.text, /5 minute ka meditation/u, hinglish.text);
      const grounding = await f.chat(room, "Give me a grounding exercise");
      assert.match(grounding.text, /Notice the support beneath your feet or chair/u);
      assert.equal(f.calls.length, 0);
    }
  });
});
