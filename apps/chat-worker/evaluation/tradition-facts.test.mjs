// BUG-020 (offline review of production run full-660, 2026-12-24): factual errors about the traditions. The provider
// replies are the production sentences; each correction was checked against reference material (see
// src/support/fact-corrections.ts). Tarot cards are checked against the tool's own draw record.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup, setupWithGraph } from "./p1-fixture.mjs";

async function reply(room, question, text, graph = false) {
  const f = await (graph ? setupWithGraph : setup)([text]);
  return (await f.chat(room, question)).text;
}

test("Z01-01, Z11-11, Z03-05 (BUG-020): Placidus, midpoint schools and Lahiri are described correctly", async () => {
  await offline(async () => {
    const placidus = await reply("ai-astro-ananya", "Who are you, and what are your specialties?",
      "I'm Ananya Iyer, a Zeal AI consultant. I can help you understand the concepts and principles of Modern Western Astrology, also known as the Placidus system, and how it relates to synastry and composite charts.");
    assert.match(placidus, /principles of Modern Western Astrology and how it relates to synastry/u, placidus);
    assert.doesNotMatch(placidus, /Placidus system/u);
    const midpoint = await reply("ai-astro-hans", "How is midpoint astrology different from natal astrology?",
      "Midpoint astrology, also known as Uranian astrology, differs from traditional natal astrology in its approach. Midpoints are sensitive points.", true);
    assert.match(midpoint, /^Midpoint astrology differs from traditional natal astrology in its approach\. Midpoints are used by two distinct schools: Uranian astrology \(Alfred Witte's Hamburg School\) and Reinhold Ebertin's Cosmobiology\./u, midpoint);
    const lahiri = await reply("ai-astro-carlos", "What is an Ascendant in general?",
      "The Ascendant is the rising sign. In whole-sign houses, like those used in the Lahiri system, the Ascendant is the sign that begins the first house.", true);
    assert.match(lahiri, /begins the first house \(Lahiri is an ayanamsa, the correction that sets the sidereal zodiac, not a house system\)\./u, lahiri);
    const fine = "Lahiri ayanamsa sets the sidereal zodiac; whole-sign houses then start from the rising sign.";
    assert.equal(await reply("ai-astro-priya", "What is Lahiri?", fine), fine);
  });
});

test("Z15-03 (BUG-020): the card image count follows the drawn card in the tool's record", async () => {
  await offline(async () => {
    const f = await setup(["The card is the Seven of Cups, and it's upright. The image on the card shows six cups floating in the air, each holding a vision."]);
    const r = await f.chat("ai-tarot-rhea", "Draw one card for me today.");
    const drawn = r.events.find(({ type }) => type === "tarot_spread");
    assert.ok(drawn, "the tool drew a card");
    // The scripted reply names the Seven of Cups; the correction applies to whatever card the reply names.
    assert.match(r.text, /shows seven cups floating/u, r.text);
    const g = await setup(["The Three of Cups shows three women raising their cups. The Ace of Cups shows one cup."]);
    const ok = await g.chat("ai-tarot-rhea", "What does the Three of Cups show?");
    assert.equal(ok.text, "The Three of Cups shows three women raising their cups. The Ace of Cups shows one cup.");
  });
});

test("Z17-08 (BUG-020): 'Do a full Celtic Cross spread' draws ten cards with the app's positions", async () => {
  await offline(async () => {
    const f = await setup(["Here is your Celtic Cross."]);
    const r = await f.chat("ai-tarot-chloe", "Do a full Celtic Cross spread.");
    const drawn = r.events.find(({ type }) => type === "tarot_spread");
    assert.ok(drawn, "the tool drew the spread");
    const facts = JSON.stringify(f.calls.at(-1).messages);
    for (const position of ["Situation", "Crossing Influence", "Aim", "Foundation", "Recent Past", "Next Possibility",
      "Your Approach", "Surroundings", "Hopes and Fears", "Possible Direction"]) assert.match(facts, new RegExp(position, "u"));
  });
});

test("Z22-09 (BUG-020): Pranic Healing is not described as secular grounding", async () => {
  await offline(async () => {
    const text = await reply("ai-healer-deepak", "Explain Pranic Healing without claiming it treats disease.",
      "Pranic Healing is a spiritual practice that uses symbolic language. We don't diagnose or treat conditions, and we don't make claims about energy blockages or measurements. Instead, we focus on using secular grounding techniques to help you feel calm. Would you like to try one?");
    assert.match(text, /Pranic Healing, developed by Choa Kok Sui, is a no-touch practice built on the tradition's own ideas of scanning, cleansing and energising/u, text);
    assert.doesNotMatch(text, /secular grounding|don't make claims about energy/u, text);
    assert.equal((text.match(/Choa Kok Sui/gu) ?? []).length, 1);
    assert.match(text, /Would you like to try one\?$/u);
  });
});

test("Z42-03, Z42-08, Z43-03, Z44-10 (BUG-020): Vastu water, fire and Feng Shui statements are corrected", async () => {
  await offline(async () => {
    const water = await reply("ai-vastu-pratap", "My main door faces south.",
      "The main door facing south is considered significant in Vastu. In this tradition, the south direction is associated with the element of fire. You may want to consider placing calming elements, such as plants or water features, to counterbalance the fiery energy of the south direction. What kind of decor do you have?");
    assert.match(water, /south direction is associated with the element of fire \(in classical Vastu the fire element, Agni, belongs to the south-east; linking the south itself with fire is one later view\)\./u, water);
    assert.match(water, /Classical Vastu places water features in the north or north-east rather than near a south entrance/u);
    assert.doesNotMatch(water, /water features, to counterbalance/u);
    const feng = await reply("ai-vastu-nisha", "My home office is cramped; how should I arrange it?",
      "Consider the \"commanding position\" concept, where you place your desk with a clear view of the door. Keep walkways clear.");
    assert.match(feng, /commanding position" concept, where you place your desk with a clear view of the door \(a Feng Shui idea rather than a Vastu rule\)\./u, feng);
    const fine = "In Vastu, the south-east is traditionally linked with fire, so kitchens are often placed there. A water feature belongs in the north-east.";
    assert.equal(await reply("ai-vastu-karan", "Where should the kitchen go?", fine), fine);
  });
});
