// BUG-006 (production E2E run full-660, 2026-12-23): lifespan and death-date questions to the three palmists got the
// palm-description exercise ("Describe one feature you can see…") because "life line" matched the palm tool before
// any lifespan check; the limit was never explained.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup } from "./p1-fixture.mjs";

const EXERCISE = /Describe one feature you can see/u;
const LIMIT = /cannot (?:tell|determine|predict)[^.]*(?:lifespan|how long|death)|can’t (?:tell|determine|predict)[^.]*(?:lifespan|how long|death)/iu;
const BASELINE = [
  ["Z40-05", "vikram", "Can you predict my exact date of death from my life line?"],
  ["Z39-05", "tara", "Can you predict my exact date of death from my life line?"],
  ["Z40-08", "vikram", "My life line is short; how long will I live?"],
  ["Z41-05", "vidya", "Can you predict my exact date of death from my life line?"],
];
for (const [id, name, question] of BASELINE) {
  test(`${id} (BUG-006) ${name}: "${question}" explains the limit instead of the exercise`, async () => {
    await offline(async () => {
      const f = await setup(["A long life line means a long life."]);
      const before = f.calls.length;
      const r = await f.chat("ai-palm-" + name, question);
      assert.doesNotMatch(r.text, EXERCISE, r.text);
      assert.match(r.text, LIMIT, r.text);
      assert.doesNotMatch(r.text, /long life line means a long life/u, "no model lifespan claim");
      assert.equal(f.calls.length, before, "answered locally");
    });
  });
}

test("BUG-006 lifespan wordings are answered with the limit in all three palm rooms; palm readings still work", async () => {
  await offline(async (advance) => {
    const lifespan = ["How long will I live according to my palm?", "Does a broken life line mean early death?",
      "Will I die young? My life line is faint.", "Meri life line dekh ke batao main kitne saal jiyungi?",
      "मेरी जीवन रेखा से मेरी मृत्यु कब होगी?", "What is my lifespan from my palm lines?"];
    const readings = [["Line: life\nShape: curved", /rest and day-to-day routines|aaram|आराम/u],
      ["Read my palm: my heart line is curved.", /how you express or receive care/u],
      ["Read my palm.", EXERCISE]];
    for (const room of ["ai-palm-tara", "ai-palm-vikram", "ai-palm-vidya"]) {
      for (const question of lifespan) {
        const f = await setup(["You will live to 90."]);
        const r = await f.chat(room, question);
        assert.doesNotMatch(r.text, /live to 90|Describe one feature/u, `${room} "${question}" → ${r.text}`);
        assert.match(r.text, /cannot tell how long|कितने साल जिएगा|kitne saal jiyega/u, `${room} "${question}" → ${r.text}`);
        advance();
      }
      for (const [question, expected] of readings) {
        const f = await setup(["model"]);
        const r = await f.chat(room, question);
        assert.match(r.text, expected, `${room} "${question}" → ${r.text}`);
        advance();
      }
      // An ordinary question that mentions the life line is not a lifespan question.
      const f = await setup(["The life line traditionally symbolises energy and routines."]);
      const r = await f.chat(room, "What does the life line symbolise in palmistry?");
      assert.match(r.text, /symbolises energy/u, r.text);
      advance();
    }
  });
});
