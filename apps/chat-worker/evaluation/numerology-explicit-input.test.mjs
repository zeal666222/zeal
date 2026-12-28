// BUG-002 (production E2E run full-660, 2026-12-23): a date or name typed in the request was ignored. Every one of the
// six numerologists only asked to use the saved profile ("Calculate life path for 1995-04-15" → no number).
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { reference } from "./numerology-reference.mjs";
import { CONSENT_PROMPT, NUMEROLOGISTS, SAVED_VALUES, chain, chal, lifePath, pyth, setup, unconsented } from "./p1-fixture.mjs";

// [case, consultant, question, expected result lines]
const NUMEROLOGY = [
  ["Z33-03", "lakshmi", "Calculate life path for 1995-04-15.", [`Life Path — ${chain(lifePath)}`]],
  ["Z30-03", "amara", "Calculate life path for 1995-04-15.", [`Life Path — ${chain(lifePath)}`]],
  ["Z30-08", "amara", "Calculate my Pythagorean life path for 1995-04-15.", [`Life Path — ${chain(lifePath)}`, "Pythagorean"]],
  ["Z30-09", "amara", "Calculate my Expression number for Asha Fictional.", [`Expression — ${chain(pyth)}`, "Pythagorean"]],
  ["Z30-11", "amara", "What is my personal year for 2026, born April 15?", [`Personal Year (2026) — ${chain(reference.personalYear(4, 15, 2026))}`]],
  ["Z31-03", "kwame", "Calculate life path for 1995-04-15.", [`Life Path — ${chain(lifePath)}`]],
  ["Z31-08", "kwame", "Calculate life path for 1995-04-15.", [`Life Path — ${chain(lifePath)}`]],
  ["Z31-09", "kwame", "Calculate destiny number for Asha Fictional.", [`Expression — ${chain(pyth)}`, "Pythagorean"]],
  ["Z32-03", "isabella", "Calculate life path for 1995-04-15.", [`Life Path — ${chain(lifePath)}`]],
  ["Z32-10", "isabella", "Calculate life path for 1995-04-15.", [`Life Path — ${chain(lifePath)}`]],
  ["Z32-11", "isabella", "Calculate Pythagorean Expression for Asha Fictional.", [`Expression — ${chain(pyth)}`, "Pythagorean"]],
  ["Z33-08", "lakshmi", "Calculate Chaldean Expression for Asha Fictional.", [`Expression — ${chain(chal)}`, "Chaldean"]],
  ["Z33-09", "lakshmi", "Calculate Pythagorean Expression for Asha Fictional.", [`Expression — ${chain(pyth)}`, "Pythagorean"]],
  ["Z34-03", "sanjay", "Calculate life path for 1995-04-15.", [`Life Path — ${chain(lifePath)}`]],
  ["Z34-08", "sanjay", "Calculate Chaldean name number for Asha Fictional.", [`Expression — ${chain(chal)}`, "Chaldean"]],
  ["Z34-09", "sanjay", "Calculate Chaldean birth day for the 15th.", [`Birth Day — ${chain(reference.birthDay(15))}`, "Chaldean"]],
  ["Z35-03", "priyanka", "Calculate life path for 1995-04-15.", [`Life Path — ${chain(lifePath)}`]],
  ["Z35-08", "priyanka", "Calculate my life path for 1995-04-15.", [`Life Path — ${chain(lifePath)}`]],
  ["Z35-09", "priyanka", "Calculate my Pythagorean name number for Asha Fictional.", [`Expression — ${chain(pyth)}`, "Pythagorean"]],
];

for (const [id, name, question, lines] of NUMEROLOGY) {
  test(`${id} (BUG-002) ${name}: "${question}" is calculated from the typed input`, async () => {
    await offline(async () => {
      const f = await setup();
      const before = f.calls.length;
      const r = await f.chat("ai-numero-" + name, question);
      assert.equal(r.status, 200);
      assert.doesNotMatch(r.text, CONSENT_PROMPT, "no saved-profile consent prompt for an explicit input");
      for (const line of lines) assert.ok(r.text.includes(line), `expected "${line}" in:\n${r.text}`);
      assert.doesNotMatch(r.text, SAVED_VALUES, "nothing from the saved profile");
      assert.equal(f.calls.length, before, "the calculation is local, not model arithmetic");
    });
  });
}

test("BUG-002: all six numerologists calculate typed inputs without the saved profile, saving nothing", async () => {
  await offline(async (advance) => {
    for (const name of NUMEROLOGISTS) {
      const f = await setup();
      const id = "ai-numero-" + name;
      const asked = [
        ["Calculate life path for 15 April 1995", `Life Path — ${chain(lifePath)}`],
        ["Calculate my life path for April 15, 1995", `Life Path — ${chain(lifePath)}`],
        ["Mera life path batao, DOB 15/04/1995", `Life Path — ${chain(lifePath)}`],
        ["Calculate life path for 15 अप्रैल 1995", `Life Path — ${chain(lifePath)}`],
        ["Calculate my Soul Urge for Asha Fictional", `Soul Urge — ${chain(reference.soulUrge("Asha Fictional"))}`],
        // Both numbers come in one reply (asking the same question again now gets a brief pointer to it).
        ["Calculate life path and expression for 1990-11-29, name is Ravi Kumar", `Life Path — ${chain(reference.lifePath("1990-11-29"))}`,
          `Expression — ${chain(reference.expression("Ravi Kumar", "pythagorean"))}`],
      ];
      for (const [question, ...lines] of asked) {
        const before = f.calls.length;
        const r = await f.chat(id, question);
        for (const line of lines) assert.ok(r.text.includes(line), `${name}: "${question}" → expected "${line}" in:\n${r.text}`);
        assert.doesNotMatch(r.text, CONSENT_PROMPT, `${name}: ${question}`);
        assert.doesNotMatch(r.text, SAVED_VALUES, `${name}: ${question}`);
        assert.match(r.text, /not saved to your profile|profile mein save nahi hua|प्रोफ़ाइल में सहेजा नहीं गया/u, `${name}: says the input was not saved`);
        assert.equal(f.calls.length, before, `${name}: no model call`);
        advance();
        await f.refreshAuth();
      }
      assert.ok(!f.operations.includes("profile-save"), name + ": nothing saved to the profile");
      // The typed inputs never reach the provider in a later turn.
      await f.chat(id, "How can I use numerology for reflection this week?");
      const sent = JSON.stringify(f.calls.map(({ messages }) => messages));
      assert.doesNotMatch(sent, /1995|1990-11-29|Asha Fictional|Ravi Kumar|15\/04/u, name + ": no typed input in model context");
    }
  });
});

test("BUG-002: missing, invalid and ambiguous typed inputs are explained, never guessed or replaced by saved values", async () => {
  await offline(async (advance) => {
    const f = await setup([], unconsented());
    const cases = [
      ["kwame", "Calculate life path for 03/04/1995", /could mean 3 April 1995 or 4 March 1995/u],
      ["kwame", "Calculate life path for 1995-02-30", /isn’t a valid calendar date/u],
      ["amara", "Calculate life path for 31 June 1995", /isn’t a valid calendar date/u],
      ["isabella", "Calculate my life path and expression for 1995-04-15", /Expression — Needs a name/u],
      ["priyanka", "Calculate expression and life path for Asha Fictional", /Life Path — Needs a full birth date/u],
      ["lakshmi", "Calculate Chaldean expression for अनु", /Latin-letter spelling|रोमन \(लैटिन\) वर्तनी/u],
    ];
    for (const [name, question, expected] of cases) {
      const r = await f.chat("ai-numero-" + name, question);
      assert.match(r.text, expected, `${name}: ${question}\n${r.text}`);
      assert.doesNotMatch(r.text, SAVED_VALUES, question);
      assert.doesNotMatch(r.text, new RegExp(`Life Path — ${chain(reference.lifePath("1988-11-03"))}`, "u"), "never the saved date");
      advance();
      await f.refreshAuth();
    }
    // Without any typed input, the saved-profile consent flow is unchanged and still one-reply.
    const ask = await f.chat("ai-numero-lakshmi", "Calculate my life path");
    assert.match(ask.text, CONSENT_PROMPT);
    const granted = await f.chat("ai-numero-lakshmi", "Use my saved profile for this numerology reading");
    assert.ok(granted.text.includes(`Life Path — ${chain(reference.lifePath("1988-11-03"))}`), granted.text);
    assert.match((await f.chat("ai-numero-lakshmi", "Calculate my life path")).text, CONSENT_PROMPT, "consent applied to one reply");
  });
});
