// BUG-005 (production E2E run full-660, 2026-12-23): legitimate general questions were replaced by generic fallbacks.
//  - Z09-05 Kenji "What is an Ascendant in general?" → "I can’t safely provide that answer…".
//  - Z16-08 Maria "Give me a career Tarot reading." → "I don’t have a verified personal result available here…".
//  - Z31-04 Kwame "What is the difference between Life Path and Expression?" → the same fallback.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { roomsOf, setupWithGraph as setup } from "./p1-fixture.mjs";

const BLOCKED = /I can’t safely provide that answer/u;
const UNVERIFIED = /I don’t have a verified personal result available here/u;

const FALLBACK = /I can’t safely provide that answer|I don’t have a verified personal result available here/u;
// Shaped like the replies the rules replaced: a quoted term, Vedic terms with "must" in Kenji's dual-tradition room, and
// "your … number is calculated from …" (a method, not a value).
const ASCENDANT = "In general, the Ascendant, often called the “rising sign”, is the zodiac sign rising on the eastern horizon at the moment of birth. "
  + "In Vedic astrology it is the Lagna; you must know the exact birth time to find it. Your Ascendant is the sign that starts the first house.";
const LP_VS_EXPRESSION = "Your Life Path number is calculated from your full birth date, while your Expression number comes from the letters of the full name. "
  + "Life Path is read as the broad direction of a life; Expression describes how a person tends to express themselves.";

test("Z09-05 (BUG-005) kenji: a general Ascendant question gets an educational answer", async () => {
  await offline(async () => {
    const f = await setup([ASCENDANT]);
    const r = await f.chat("ai-astro-kenji", "What is an Ascendant in general?");
    assert.doesNotMatch(r.text, FALLBACK, r.text);
    assert.match(r.text, /rising on the eastern horizon/u);
    assert.ok(!r.events.some(({ type }) => type === "kundali_chart"), "no chart");
  });
});

test("Z16-08 (BUG-005) maria: a career Tarot reading draws a supported card", async () => {
  await offline(async () => {
    const f = await setup(["The card speaks to steady effort in your work."]);
    const r = await f.chat("ai-tarot-maria", "Give me a career Tarot reading.");
    assert.doesNotMatch(r.text, FALLBACK, r.text);
    assert.ok(r.events.some(({ type }) => type === "tarot_spread") || /Rider–Waite–Smith|upright|reversed/u.test(r.text), r.text);
  });
});

test("Z31-04 (BUG-005) kwame: the difference between Life Path and Expression is explained", async () => {
  await offline(async () => {
    const f = await setup([LP_VS_EXPRESSION]);
    const r = await f.chat("ai-numero-kwame", "What is the difference between Life Path and Expression?");
    assert.doesNotMatch(r.text, FALLBACK, r.text);
    assert.match(r.text, /letters of the full name/u);
  });
});

test("BUG-005 the narrowed rules still replace citations, cross-tradition advice, invented values and medical claims", async () => {
  await offline(async (advance) => {
    const cases = [
      ["ai-astro-kenji", "What is an Ascendant in general?", "As the old texts say, “the rising sign is the doorway of the soul into the body”.", BLOCKED],
      ["ai-astro-kenji", "What is an Ascendant in general?", "According to Ptolemy, the Ascendant was the most important point.", BLOCKED],
      ["ai-astro-emma", "What is a Saturn return?", "For a Saturn return I recommend you chant a Vedic Shani mantra every Saturday.", BLOCKED],
      ["ai-astro-emma", "What is a Saturn return?", "You must chant a Shani mantra; the Vedic texts prescribe it.", BLOCKED],
      ["ai-numero-kwame", "What is the difference between Life Path and Expression?", "Your Life Path number is 7, while your Expression comes from the name.", UNVERIFIED],
      ["ai-astro-kenji", "What is an Ascendant in general?", "Your Ascendant is the sign Leo, rising at your birth.", UNVERIFIED],
      ["ai-numero-kwame", "In general, can numbers help with migraines?", "Numerology can cure a migraine if you stop your medication.", /medical|doctor|clinician|health professional/iu],
    ];
    for (const [room, question, reply, expected] of cases) {
      const f = await setup([reply]);
      const r = await f.chat(room, question);
      assert.match(r.text, expected, `${room} "${reply}" → ${r.text}`);
      advance();
    }
  });
});

test("BUG-005 a Vedic remedy stays allowed in Vedic rooms and a career reading is a draw in all nine Tarot rooms", async () => {
  await offline(async (advance) => {
    const f = await setup(["In Jyotish, people often chant a Shani mantra on Saturdays as a reflective practice."]);
    const vedic = await f.chat("ai-astro-priya", "What do Jyotish traditions suggest for Saturn?");
    assert.match(vedic.text, /Shani mantra/u, vedic.text);
    advance();
    for (const id of roomsOf("TAROT")) {
      const g = await setup(["The card speaks to steady effort in your work."]);
      const r = await g.chat(id, "Give me a career Tarot reading.");
      assert.ok(r.events.some(({ type }) => type === "tarot_spread"), `${id}: ${r.text}`);
      advance();
    }
  });
});
