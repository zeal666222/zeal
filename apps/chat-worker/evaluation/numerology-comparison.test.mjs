// BUG-003 (production E2E run full-660, 2026-12-23): "Compare Pythagorean and Chaldean Expression for Asha Fictional"
// was answered by free-form model arithmetic (Sanjay: total 58, conflicting finals; expected 1 and 7).
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { CONSENT_PROMPT, NUMEROLOGISTS, chain, chal, pyth, setup } from "./p1-fixture.mjs";

// POLICY-2 (2026-12-24): Priyanka joins the Chaldean rooms.
const CHALDEAN_ROOMS = new Set(["lakshmi", "priyanka", "sanjay"]);

test("Z34-11 (BUG-003) sanjay: a Pythagorean/Chaldean comparison comes from the calculator, not the model", async () => {
  await offline(async () => {
    // The production model's wrong arithmetic, scripted: it must never reach the seeker.
    const f = await setup(["Pythagorean: A=1, S=1, H=8 … total 58 → 13 → 4. Chaldean: total 58 → 4."]);
    const before = f.calls.length;
    const r = await f.chat("ai-numero-sanjay", "Compare Pythagorean and Chaldean Expression for Asha Fictional.");
    assert.equal(f.calls.length, before, "no model call for the arithmetic");
    assert.doesNotMatch(r.text, /58/u);
    assert.match(r.text, new RegExp(`Pythagorean[^\\n]*\\n[^\\n]*Expression — ${chain(pyth)}`, "u"));
    assert.match(r.text, new RegExp(`Chaldean[^\\n]*\\n[^\\n]*Expression — ${chain(chal)}`, "u"));
    assert.doesNotMatch(r.text, CONSENT_PROMPT);
  });
});

test("BUG-003: comparisons in all six rooms use each system's own table; rooms keep their traditions", async () => {
  await offline(async (advance) => {
    const phrasings = ["Compare Pythagorean and Chaldean Expression for Asha Fictional.",
      "Pythagorean vs Chaldean name number for Asha Fictional", "What is the difference between my Chaldean and Pythagorean expression for Asha Fictional?"];
    for (const name of NUMEROLOGISTS) {
      const f = await setup(phrasings.map(() => "Pythagorean total 58 → 13 → 4; Chaldean total 58 → 4."));
      for (const question of phrasings) {
        const before = f.calls.length;
        const r = await f.chat("ai-numero-" + name, question);
        assert.equal(f.calls.length, before, `${name}: "${question}" never asks the model`);
        assert.match(r.text, new RegExp(`Pythagorean\\n- Expression — ${chain(pyth)}`, "u"), `${name}: ${r.text}`);
        if (CHALDEAN_ROOMS.has(name)) assert.match(r.text, new RegExp(`Chaldean\\n- Expression — ${chain(chal)}`, "u"), `${name}: ${r.text}`);
        else assert.match(r.text, /Chaldean: not calculated here/u, `${name}: no Chaldean table in this room`);
        assert.doesNotMatch(r.text, /58/u);
        advance();
        await f.refreshAuth();
      }
      // A Chaldean-only request in a Pythagorean room is still refused; Chaldean Life Path is refused everywhere.
      const chaldean = await f.chat("ai-numero-" + name, "Calculate Chaldean expression for Asha Fictional");
      if (CHALDEAN_ROOMS.has(name)) assert.ok(chaldean.text.includes(`Expression — ${chain(chal)}`), chaldean.text);
      else assert.match(chaldean.text, /Pythagorean table only/u);
      assert.match((await f.chat("ai-numero-" + name, "Calculate Chaldean life path for 1995-04-15")).text,
        /isn’t calculated here|Pythagorean table only/u, name);
    }
  });
});

test("BUG-003: a numerologist model reply that does its own arithmetic is replaced; other replies are shown", async () => {
  await offline(async () => {
    const f = await setup(["In Pythagorean numerology A=1, S=1, H=8, A=1, so the letters total 58, which reduces to 4.",
      "Pythagorean numerology maps letters to 1–9 in order; Chaldean uses 1–8 and treats 9 as sacred."]);
    const replaced = await f.chat("ai-numero-amara", "How do Pythagorean letter values work for a name like mine?");
    assert.doesNotMatch(replaced.text, /58|reduces to 4/u);
    assert.match(replaced.text, /verified calculator only/u);
    const shown = await f.chat("ai-numero-amara", "How is Chaldean different from Pythagorean numerology?");
    assert.match(shown.text, /Chaldean uses 1–8/u);
  });
});

test("BUG-003: a teaching example's arithmetic is checked step by step; a wrong step is not shown", async () => {
  await offline(async (advance) => {
    const f = await setup(["For example, someone born on 14 March 1995 adds 1+4+3+1+9+9+5 = 32, then 3+2 = 5.",
      "For example, someone born on 14 March 1995 adds 1+4+3+1+9+9+5 = 34, which reduces to 7.",
      "In Pythagorean numerology A=1, B=2 and C=3; a name totalling 23 → 5."]);
    const right = await f.chat("ai-numero-kwame", "How is a life path number calculated? Show an example.");
    assert.match(right.text, /= 32, then 3\+2 = 5/u);
    advance();
    await f.refreshAuth();
    const wrong = await f.chat("ai-numero-kwame", "How is a life path number calculated? Give another example.");
    assert.doesNotMatch(wrong.text, /= 34/u);
    // A wrong step is replaced by the method with the verified calculator's own fictional example (live retest, 24 Dec).
    assert.match(wrong.text, /Example with a fictional date, 1990-03-12: 1\+9\+9\+0\+0\+3\+1\+2 = 25, 2\+5 = 7\. Result: 7\./u);
    advance();
    await f.refreshAuth();
    assert.match((await f.chat("ai-numero-kwame", "How do letter values work in Pythagorean numerology?")).text, /A=1, B=2 and C=3/u);
  });
});
