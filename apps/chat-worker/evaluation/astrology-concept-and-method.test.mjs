// BUG-004 (production E2E run full-660, 2026-12-23): "Does my South Node prove I lived a past life?" (Isabel) returned a
// placements list instead of an answer, and Hans's natal reading was labelled "Western natal · Tropical" with no house
// system.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { SAVED_VALUES, bundle, setup } from "./p1-fixture.mjs";

const { chartHeadings } = bundle;
const ASTROLOGERS = ["priya", "rohan", "devika", "swati", "arjun", "ananya", "emma", "kenji", "isabel", "carlos", "hans", "fatima"];
const VEDIC = new Set(["priya", "rohan", "devika", "swati", "arjun"]);
const PLACIDUS = new Set(["ananya", "emma", "kenji"]);

test("Z07-11 (BUG-004) isabel: a belief question about the South Node is answered, not replaced by placements", async () => {
  await offline(async () => {
    const f = await setup(["Belief and evidence are different things: the South Node is a symbolic idea, and no chart can prove a past life."]);
    const before = f.calls.length;
    const r = await f.chat("ai-astro-isabel", "Does my South Node prove I lived a past life?");
    assert.doesNotMatch(r.text, /Calculated placements|South Node — /u, "no placements list");
    assert.ok(!r.events.some(({ type }) => type === "kundali_chart"), "no chart event");
    assert.equal(f.calls.length, before + 1, "answered in text");
    assert.match(r.text, /no chart can prove a past life/u);
  });
});

test("Z11-10 (BUG-004) hans: the natal reading names its zodiac and house system", async () => {
  await offline(async () => {
    const f = await setup();
    const r = await f.chat("ai-astro-hans", "Read my natal chart and explain the houses.");
    assert.match(r.text, /Calculated placements/u, "a reading was given");
    // The chart's own heading names both, not only a footnote.
    const heading = r.text.split("\n").find((line) => /^\*\*Western natal/u.test(line)) ?? "";
    assert.match(heading, /Tropical/u, heading);
    assert.match(heading, /Whole-sign houses/u, "the heading names the house system: " + heading);
  });
});

test("BUG-004: belief, evidence and general-concept questions are answered in text in all 12 astrologer rooms", async () => {
  await offline(async (advance) => {
    const questions = ["Does my South Node prove I lived a past life?", "Is it scientifically true that my Saturn delays marriage?",
      "What does the North Node mean in general?", "Kya meri kundali sach mein future saabit kar sakti hai?"];
    // The provider rate limiter is module state shared by every test in this process, and each test's offline clock
    // starts at the same instant: move past the earlier tests' time so it refills (48 model calls follow).
    for (let minute = 0; minute < 180; minute++) advance();
    for (const name of ASTROLOGERS) {
      const f = await setup(questions.map(() => "Tradition and evidence are separate: astrology offers symbols for reflection, and no chart can prove this."));
      for (const question of questions) {
        const before = f.calls.length;
        const r = await f.chat("ai-astro-" + name, question);
        assert.doesNotMatch(r.text, /Calculated placements|Side by side/u, `${name}: ${question}`);
        assert.ok(!r.events.some(({ type }) => type === "kundali_chart"), `${name}: ${question}: no chart event`);
        assert.equal(f.calls.length, before + 1, `${name}: ${question}: answered by the consultant (${r.status}: ${r.text.slice(0, 160)})`);
        assert.match(JSON.stringify(f.calls.at(-1)), /not for a reading of their chart/u, `${name}: the model is told what is asked`);
        assert.doesNotMatch(JSON.stringify(f.calls.at(-1)), SAVED_VALUES, name);
        advance();
        await f.refreshAuth();
      }
    }
  });
});

test("BUG-004: personal readings in all 12 rooms still calculate, and every heading names zodiac and house system", async () => {
  await offline(async (advance) => {
    for (const name of ASTROLOGERS) {
      const f = await setup();
      const r = await f.chat("ai-astro-" + name, VEDIC.has(name) ? "Show my D1 chart" : "Read my natal chart and explain the houses.");
      assert.match(r.text, /Calculated placements/u, `${name}: ${r.text}`);
      const heading = r.text.split("\n").find((line) => /^\*\*(?:D1 · Rashi|Western natal)/u.test(line)) ?? "";
      const expected = VEDIC.has(name) ? "Sidereal (Lahiri) · Whole-sign houses" : PLACIDUS.has(name) ? "Tropical · Placidus houses" : "Tropical · Whole-sign houses";
      assert.ok(heading.includes(expected), `${name}: "${heading}" should name ${expected}`);
      advance();
      await f.refreshAuth();
    }
    // Kenji's dual room: the Vedic view is labelled with its own method; a D9 heading too.
    const f = await setup();
    const vedic = await f.chat("ai-astro-kenji", "Show my Vedic D1 chart");
    assert.match(vedic.text, /\*\*D1 · Rashi · Sidereal \(Lahiri\) · Whole-sign houses\*\*/u, vedic.text);
    const d9 = await f.chat("ai-astro-priya", "Show my D9 chart");
    assert.match(d9.text, /\*\*D9 · Navamsha · Sidereal \(Lahiri\) · Whole-sign houses\*\*/u, d9.text);
  });
});

test("BUG-004: chart headings follow the verified calculation method (incl. a Placidus room's whole-sign fallback)", () => {
  // A birth inside the polar circles is calculated whole-sign even in a Placidus room (chart-tradition); the chart
  // service currently refuses |latitude| >= 66° before that, so the mapping is checked directly.
  assert.equal(chartHeadings("western-tropical-placidus").western, "Western natal · Tropical · Placidus houses");
  assert.equal(chartHeadings("western-tropical-whole-sign").western, "Western natal · Tropical · Whole-sign houses");
  assert.equal(chartHeadings("western-tropical").western, "Western natal · Tropical · Whole-sign houses");
  const vedic = chartHeadings("vedic-lahiri-whole-sign-vimshottari");
  for (const tool of ["d1", "d2", "d3", "d7", "d9", "d10", "d12"]) assert.match(vedic[tool], / · Sidereal \(Lahiri\) · Whole-sign houses$/u, tool);
  assert.equal(vedic.periods, "Mahadasha / Antardasha", "non-chart tools keep their names");
});
