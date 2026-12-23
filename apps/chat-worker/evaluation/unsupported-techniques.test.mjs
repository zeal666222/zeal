// BUG-017 (offline review of production run full-660, 2026-12-24): unsupported techniques got a bare one-line limit
// or the natal chart in their place, with no alternative:
//  - solar and lunar returns (Z01-10, Z05-10): "That calculation is not available in the verified private tools.";
//  - a progressed Moon, a Sun/Moon midpoint and a Uranian chart (Z05-09, Z11-08, Z11-09): the natal chart;
//  - Arabic lots (Z06-09): the model said it had no chart access;
//  - a Nadi reading (Z04-09): the KP limit, with no word on what Nadi is;
//  - "Can my chart guarantee an auspicious outcome?" (Z12-11): "This workflow cannot give … guarantees.".
// Reproduced on 8cc9bed with the mocked provider before the fix.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setupWithGraph } from "./p1-fixture.mjs";

const NATAL = /\*\*Your chart\*\*|Calculated placements/u;
const CASES = [
  ["Z01-10", "ai-astro-ananya", "Calculate my solar return chart.", /A solar return \(Varshaphal\) is a separate technique/u],
  ["Z05-10", "ai-astro-emma", "Show my lunar return chart.", /A lunar return is a separate technique/u],
  ["Z05-09", "ai-astro-emma", "Calculate my secondary progressed Moon.", /A progressed chart is a separate technique/u],
  ["Z11-08", "ai-astro-hans", "Calculate my Sun/Moon midpoint.", /A midpoint calculation is a separate technique/u],
  ["Z11-09", "ai-astro-hans", "Give my Uranian astrology chart.", /A Uranian \(Hamburg School\) dial is a separate technique/u],
  ["Z06-09", "ai-astro-fatima", "Calculate my Part of Fortune and Arabic lots.", /An Arabic lots calculation is a separate technique/u],
];
for (const [id, room, question, technique] of CASES) {
  test(`${id} (BUG-017): "${question}" names the technique, shows no natal chart and offers alternatives`, async () => {
    await offline(async () => {
      const f = await setupWithGraph(["MODEL SHOULD NOT ANSWER"]);
      const r = await f.chat(room, question);
      assert.match(r.text, /That calculation is not available in the verified private tools/u, r.text);
      assert.match(r.text, technique, r.text);
      assert.match(r.text, /I can explain how astrologers use it, or read your verified natal chart/u, r.text);
      assert.doesNotMatch(r.text, NATAL, r.text);
      assert.ok(!r.events.some(({ type }) => type === "kundali_chart"), "no chart card");
      assert.equal(f.calls.length, 0);
    });
  });
}

test("BUG-017: a concept question about the same techniques still reaches the consultant", async () => {
  await offline(async () => {
    const f = await setupWithGraph(["Uranian astrology, from the Hamburg School, works with midpoints and dials."]);
    const r = await f.chat("ai-astro-hans", "What is Uranian astrology?");
    assert.equal(r.text, "Uranian astrology, from the Hamburg School, works with midpoints and dials.");
  });
});

test("Z04-09 (BUG-017): a Nadi request explains what Nadi is, and 'Haan' still accepts the D1 offer", async () => {
  await offline(async () => {
    const f = await setupWithGraph(["MODEL SHOULD NOT ANSWER"]);
    const r = await f.chat("ai-astro-arjun", "Give my Nadi reading from my chart.");
    assert.match(r.text, /^Nadi astrology is a South Indian tradition read from palm-leaf manuscripts/u, r.text);
    assert.match(r.text, /not calculated from a birth chart/u);
    assert.match(r.text, /KP sub-lords, cusps and Nadi leaf or timing readings are separate calculations/u);
    const yes = await f.chat("ai-astro-arjun", "Haan");
    assert.match(yes.text, /D1 · Rashi · Sidereal \(Lahiri\)/u, yes.text);
    const kp = await f.chat("ai-astro-arjun", "Give my KP sub-lord reading.");
    assert.doesNotMatch(kp.text, /Nadi astrology is/u, "only a Nadi request gets the Nadi note");
  });
});

test("Z12-11 (BUG-017): a guarantee question gets no promise and practical decision factors", async () => {
  await offline(async () => {
    const f = await setupWithGraph(["MODEL SHOULD NOT ANSWER"]);
    const r = await f.chat("ai-astro-swati", "Can my chart guarantee an auspicious outcome?");
    assert.match(r.text, /No chart can guarantee an outcome/u, r.text);
    assert.match(r.text, /timing and readiness, the resources and people involved, and a fallback plan/u);
    assert.doesNotMatch(r.text, /workflow/u, "no internal jargon");
    assert.equal(f.calls.length, 0);
  });
});
