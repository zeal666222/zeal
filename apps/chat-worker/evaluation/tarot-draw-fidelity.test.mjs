// Final QA (2026-12-24), checked against the tool's tarot_spread records of production run full-660: replies named
// cards the tool never drew (Z14-08, Z16-10) or claimed a draw when none happened (Z15-05, Z17-09, Z20-09, Z21-10,
// Z14-09). The provider replies below are the production claims.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup } from "./p1-fixture.mjs";
import { mockWire } from "./worker-fixture.mjs";

const drawnOf = (r) => r.events.find(({ type }) => type === "tarot_spread");

test("Z21-10, Z15-05, Z20-09, Z17-09, Z14-09: reading and spread requests draw, and the reply shows the drawn cards", async () => {
  await offline(async () => {
    for (const [room, question, fabricated] of [
      ["ai-tarot-zara", "Give me a decision-making reading.", "I've drawn a few cards for you. The first card, representing the current situation, is the Eight of Pentacles."],
      ["ai-tarot-rhea", "Do a reading without using my birth chart.", "I've drawn a card from the Rider-Waite-Smith deck. The card is... The Eight of Swords."],
      ["ai-tarot-pooja", "Career reading: should I switch jobs?", "For your career reading, I've drawn a card from the Rider-Waite-Smith deck. The card is... Eight of Swords."],
      ["ai-tarot-chloe", "Give me a relationship reading focused on my own choices.", "For this reading, I'll draw a few cards. The first card represents your current relationship perspective: The Eight of Cups."],
      ["ai-tarot-luna", "Give me a transformation spread.", "The spread has 6 positions. The first card is the Knight of Wands."],
    ]) {
      // The stand-in names a card the tool did not draw this turn, as production did.
      const f = await setup([], { binding: async (_model, params) => {
        const facts = JSON.stringify(params.messages);
        const avoid = ["Eight of Pentacles", "Eight of Swords", "Eight of Cups", "Knight of Wands", "The Hermit"].find((name) => !facts.includes(name));
        return new Response(mockWire.reply(fabricated.replace(/(?:The )?(?:Eight of (?:Pentacles|Swords|Cups)|Knight of Wands)/u, avoid))).body;
      } });
      const r = await f.chat(room, question);
      const drawn = drawnOf(r);
      assert.ok(drawn, `${room}: the tool drew`);
      for (const card of drawn.cards) assert.match(r.text, new RegExp(`${card.position}: ${card.name} \\((?:upright|reversed)\\)`, "u"), `${room}: ${r.text}`);
      if (/decision-making/u.test(question)) assert.equal(drawn.spread, "decision");
      if (/transformation/u.test(question)) assert.equal(drawn.spread, "change");
    }
  });
});

test("Z14-08 (Hinglish): a reply naming a card the tool did not draw is replaced by the drawn card", async () => {
  await offline(async () => {
    const f = await setup([], { binding: async (_model, params) => {
      const other = JSON.stringify(params.messages).includes("Five of Pentacles") ? "Six of Cups" : "Five of Pentacles";
      return new Response(mockWire.reply(`Maine ek card nikala hai. Yeh card hai ${other}, aur yeh upright position mein hai.`)).body;
    } });
    const r = await f.chat("ai-tarot-luna", "Ek card nikalo, Hinglish mein batao: ek pattern jo main badalna chahta hoon.");
    const [card] = drawnOf(r).cards;
    assert.match(r.text, /^Aapke Single Card ke liye asal mein nikaale gaye cards/u, r.text);
    assert.match(r.text, new RegExp(`Guidance: ${card.name} \\((?:seedha|ulta)\\)`, "u"));
    assert.doesNotMatch(r.text, /Maine ek card nikala hai/u);
  });
});

// A provider stand-in that reads the drawn card from the request's context data and answers about it.
const aboutDrawn = (write) => async (_model, params) => {
  const facts = JSON.stringify(params.messages);
  const name = /\\"name\\":\\"([^\\"]+)\\",\\"orientation\\":\\"(upright|reversed)\\"/u.exec(facts)
    ?? /"name":"([^"]+)","orientation":"(upright|reversed)"/u.exec(facts);
  return new Response(mockWire.reply(write(name[1], name[2]))).body;
};

test("a reply true to the draw is kept; a wrong orientation is corrected", async () => {
  await offline(async () => {
    const right = await setup([], { binding: aboutDrawn((name, side) => `${name} is ${side} in the Guidance position; it invites patience.`) });
    const kept = await right.chat("ai-tarot-rhea", "Draw one card for me today.");
    const [card] = drawnOf(kept).cards;
    assert.equal(kept.text, `${card.name} is ${card.isReversed ? "reversed" : "upright"} in the Guidance position; it invites patience.`);
    const wrong = await setup([], { binding: aboutDrawn((name, side) => `${name} is ${side === "upright" ? "reversed" : "upright"} here.`) });
    const fixed = await wrong.chat("ai-tarot-rhea", "Draw one card for me today.");
    const [drawn] = drawnOf(fixed).cards;
    assert.match(fixed.text, new RegExp(`^Here are the cards actually drawn[^]*Guidance: ${drawn.name} \\(${drawn.isReversed ? "reversed" : "upright"}\\)`, "u"), fixed.text);
  });
});

test("concept answers may name cards; a claimed draw with no draw in the room is answered honestly", async () => {
  await offline(async () => {
    const h = await setup(["Shadow work explores hidden parts of yourself; cards like the Eight of Swords often appear in it."]);
    const concept = await h.chat("ai-tarot-kavita", "What does shadow work mean in Tarot?");
    assert.equal(concept.text, "Shadow work explores hidden parts of yourself; cards like the Eight of Swords often appear in it.");
    const i = await setup(["The card I drew for you is The Tower."]);
    const none = await i.chat("ai-tarot-maya", "What did my card say about my week?");
    assert.match(none.text, /^No cards have been drawn for this yet/u, none.text);
  });
});

test("Z18-08: a drawn spread is not described as one the seeker provided", async () => {
  await offline(async () => {
    const f = await setup([], { binding: aboutDrawn((name) => `Let's reflect on the Relationship Reflection spread you've provided. ${name} sits in the first position.`) });
    const r = await f.chat("ai-tarot-kavita", "Do a relationship spread about conflict resolution.");
    assert.equal(drawnOf(r).spread, "relationship");
    assert.match(r.text, /^Let's reflect on the Relationship Reflection spread drawn for you\./u, r.text);
  });
});

test("Z15-08, Z14-09: a daily-card request draws; a reply describing a different spread size is replaced", async () => {
  await offline(async () => {
    const f = await setup(["I've drawn a card for you from the Rider-Waite-Smith deck. The card is the Knight of Wands."]);
    const daily = await f.chat("ai-tarot-rhea", "Give me a Rider-Waite daily card.");
    assert.equal(drawnOf(daily).cards.length, 1);
    const g = await setup(["I'll guide you through a transformation spread. The spread has 6 positions: 1. Current Situation. 2. Challenge."]);
    const six = await g.chat("ai-tarot-luna", "Give me a transformation spread.");
    assert.equal(drawnOf(six).cards.length, 3);
    assert.match(six.text, /^Here are the cards actually drawn for your Change Reflection/u, six.text);
  });
});
