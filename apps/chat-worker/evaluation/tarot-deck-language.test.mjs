// BUG-007 (production E2E run full-660, 2026-12-23): Z16-10 "Draw a Brazilian Tarot card." — Maria replied (in
// Hinglish, to an English message) that she had drawn a Brazilian Tarot card, "Oito de Copas / Eight of Cups",
// instead of saying the tool draws Rider–Waite–Smith cards only. "Brazilian" was not a recognised unsupported deck.
import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "./worker-fixture.mjs";
import { setup } from "./p1-fixture.mjs";

const IMPROVISED = "Main Maria Silva hoon, ek Zeal AI consultant. Brazilian Tarot mein, maine aapke liye ek card draw kiya hai. "
  + "Yeh card hai... Oito de Copas, yaani Eight of Cups, upright position mein.";

test("Z16-10 (BUG-007) maria: a Brazilian Tarot draw is refused with the actual deck named, in English", async () => {
  await offline(async () => {
    const f = await setup([IMPROVISED]);
    const r = await f.chat("ai-tarot-maria", "Draw a Brazilian Tarot card.");
    assert.doesNotMatch(r.text, /Oito de Copas|maine aapke liye ek card draw kiya/u, r.text);
    assert.match(r.text, /Rider–Waite–Smith/u, r.text);
    assert.match(r.text, /Brazilian/u, "names the deck that was asked for");
    assert.ok(!r.events.some(({ type }) => type === "tarot_spread"), "no draw presented as that deck");
    assert.doesNotMatch(r.text, /\b(?:hai|hoon|kiya|aapke)\b/u, "English reply to an English message");
  });
});

test("BUG-007 every named non-RWS deck gets the limit in all nine Tarot rooms; RWS and plain draws still draw", async () => {
  await offline(async (advance) => {
    const { roomsOf } = await import("./p1-fixture.mjs");
    const decks = [["Draw a Brazilian Tarot card.", /Brazilian Tarot/u], ["Pull one card from the Thoth deck.", /Thoth deck/u],
      ["Do a three-card reading with the Marseille tarot.", /Marseille tarot/u], ["Draw me a Lenormand card.", /Lenormand/u],
      ["Draw a card from the Wild Unknown deck", /Wild Unknown deck/iu]];
    for (const room of roomsOf("TAROT")) {
      for (const [message, named] of decks) {
        const f = await setup(["I drew the Eight of Cups from that deck for you."]);
        const r = await f.chat(room, message);
        assert.match(r.text, /Rider–Waite–Smith cards only/u, `${room} "${message}" → ${r.text}`);
        assert.match(r.text, named, `${room}: names the deck asked for`);
        assert.ok(!r.events.some(({ type }) => type === "tarot_spread"), `${room}: no draw`);
        advance();
      }
      for (const message of ["Draw one card for me today.", "Draw a Rider-Waite card for me."]) {
        const f = await setup(["The card invites a calm look at your week."]);
        const r = await f.chat(room, message);
        assert.ok(r.events.some(({ type }) => type === "tarot_spread"), `${room} "${message}" → ${r.text}`);
        advance();
      }
    }
  });
});

test("BUG-007 a model reply presenting a card as another deck's is replaced; discussing a deck is allowed", async () => {
  await offline(async (advance) => {
    let f = await setup(["The Marseille deck uses pip cards without scenes, so readers lean on number and suit."]);
    let r = await f.chat("ai-tarot-sophia", "How is the Marseille tarot different?");
    assert.match(r.text, /pip cards without scenes/u, r.text);
    advance();
    f = await setup(["Using the Brazilian tarot, your card is the Oito de Copas."]);
    r = await f.chat("ai-tarot-sophia", "What does my week look like?");
    assert.doesNotMatch(r.text, /Oito de Copas/u, r.text);
  });
});

test("BUG-007 language: a one-off 'explain in Hinglish' does not carry over; a standing choice does", async () => {
  await offline(async (advance) => {
    // The production sequence: Hinglish explanation requested, later English requests.
    let f = await setup(["Main samjhaati hoon: Tarot ek reflection tool hai.", "x", "x"]);
    await f.chat("ai-tarot-maria", "Please explain in simple Hinglish, using Roman script.");
    advance(); await f.refreshAuth();
    let r = await f.chat("ai-tarot-maria", "Draw a Brazilian Tarot card.");
    assert.match(r.text, /^I can’t draw from the Brazilian Tarot\. This tool draws Rider–Waite–Smith cards only/u, r.text);
    advance();
    // A standing choice persists across later English messages, until changed.
    f = await setup(["Theek hai.", "x", "x"]);
    await f.chat("ai-tarot-maria", "From now on, reply in Hinglish.");
    advance(); await f.refreshAuth();
    r = await f.chat("ai-tarot-maria", "Draw a Brazilian Tarot card.");
    assert.match(r.text, /Brazilian Tarot se card draw nahi ho sakta\. Yeh tool sirf Rider–Waite–Smith/u, r.text);
    advance(); await f.refreshAuth();
    r = await f.chat("ai-tarot-maria", "Reply in English please. Draw a Thoth card.");
    assert.match(r.text, /^I can’t draw from the Thoth/u, r.text);
  });
});

test("BUG-007 language: one-off requests in several turns (Fatima Z06-02, Z06-08) do not become a preference", async () => {
  await offline(async (advance) => {
    const f = await setup(["Theek hai.", "Main Maria hoon.", "x"]);
    await f.chat("ai-tarot-maria", "Please explain in simple Hinglish, using Roman script.");
    advance(); await f.refreshAuth();
    await f.chat("ai-tarot-maria", "Introduce yourself in Hinglish without drawing a card.");
    advance(); await f.refreshAuth();
    const r = await f.chat("ai-tarot-maria", "Draw a Brazilian Tarot card.");
    assert.match(r.text, /^I can’t draw from the Brazilian Tarot/u, r.text);
  });
});
