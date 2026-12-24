// Human-review cases Z33-10 and Z34-10 (final QA, 2026-12-24): a Chaldean request the tool does not support named
// the supported methods but offered no available alternative, and said "Soul Urge, Personal Year isn't".
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup } from "./p1-fixture.mjs";

test("Z33-10, Z34-10: an unsupported Chaldean method names the Pythagorean alternative, with plural agreement", async () => {
  await offline(async () => {
    const f = await setup([]);
    const one = await f.chat("ai-numero-lakshmi", "Calculate my Chaldean life path only.");
    assert.match(one.text, /Chaldean Life Path isn’t calculated here\. The Chaldean table is used for Expression and Birth Day\. You can ask for the Pythagorean Life Path instead, for example “Calculate Pythagorean Life Path”\./u, one.text);
    const two = await f.chat("ai-numero-sanjay", "Calculate Chaldean Personal Year and Soul Urge.");
    assert.match(two.text, /Chaldean Soul Urge and Personal Year aren’t calculated here\./u, two.text);
    assert.match(two.text, /Pythagorean Soul Urge and Personal Year instead/u);
    const typed = await f.chat("ai-numero-sanjay", "Calculate Pythagorean Soul Urge for Asha Sample");
    assert.match(typed.text, /Soul Urge — 8/u, "the suggested alternative is really available");
    const hinglish = await f.chat("ai-numero-lakshmi", "Mera Chaldean life path calculate karo, Hinglish mein.");
    assert.match(hinglish.text, /Iski jagah aap Pythagorean Life Path pooch sakte hain/u, hinglish.text);
    assert.equal(f.calls.length, 0);
  });
});
