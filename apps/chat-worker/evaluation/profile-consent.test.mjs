// Consent to use the saved birth chart is asked once per seeker, not once per room (28 Dec 2026). Before: an explicit
// grant typed in one astrologer room ("Haan, meri saved birth details use kar lo") was answered "Ab is baatcheet mein
// … use kar sakta hoon" but only lifted that room's refusal state; the profile's consultant_consent stayed unset, so the
// very next chart question, in that room and every new one, asked again. A withdrawal, the other way, held only in the
// room where it was said. Now both are saved as the profile's consultant_consent (the field the one-time Allow card and
// the private form set) and every astrology room follows it. Signing in never counts as consent. Fictional profile.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom, nextChartConsent } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const saved = (consent) => ({ revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: consent,
  name: "Rahul Fictional", dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209,
  timezone: "Asia/Kolkata" });
const ASK = /card above the message box|card mein Allow|private profile form|Private profile form|You can use my saved birth details/u;
const CHART = /^\*\*(?:Aapka chart|Your chart|आपका चार्ट)\*\*\n/u;

async function seeker(advance, consent) {
  const profile = saved(consent);
  const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
    serviceMirror: true, idempotency: true, profile, binding: async () => new Response(mockWire.reply("Scripted reply.")).body });
  const say = async (id, message) => {
    for (let k = 0; k < 3; k++) advance();
    await f.refreshAuth();
    const before = f.calls.length;
    const reply = await f.chat(id, message);
    return { text: reply.text, model: f.calls.length > before, events: reply.events };
  };
  return { profile, say, f };
}

test("saved chart, no consent yet: asked once; an explicit grant is saved and reused in every astrology room", async () => {
  await offline(async (advance) => {
    const { profile, say } = await seeker(advance, null);
    // Signing in with a saved chart is not consent: the first chart question asks, and reads nothing.
    const first = await say("ai-astro-arjun", "Meri kundli mein career kaisa hai?");
    assert.match(first.text, ASK, first.text);
    assert.doesNotMatch(first.text, CHART);
    assert.equal(profile.consultant_consent, null, "asking stores nothing");
    // The explicit grant is saved on the profile, and the reply says it holds for every astrology chat.
    const granted = await say("ai-astro-arjun", "Haan, meri saved birth details use kar lo");
    assert.match(granted.text, /baaki astrology chats mein bhi/u, granted.text);
    assert.equal(profile.consultant_consent, 1, "the grant is saved on the profile");
    // No second prompt: the same room and new rooms (Vedic and Western) read the chart directly.
    for (const [id, question] of [["ai-astro-arjun", "Meri kundli mein career kaisa hai?"], ["ai-astro-priya", "Meri shadi kaab hogi?"],
      ["ai-astro-rohan", "Mera kuch batao financial related and job"], ["ai-astro-ananya", "What does my chart say about my career?"]]) {
      const reply = await say(id, question);
      assert.match(reply.text, CHART, `${id}: ${reply.text}`);
      assert.doesNotMatch(reply.text, ASK, `${id}: not asked again`);
    }
  });
});

test("an already-consented seeker is never prompted in new astrology chats", async () => {
  await offline(async (advance) => {
    const { profile, say } = await seeker(advance, 1);
    const astrologers = consultants.filter((c) => c.category === "ASTROLOGER");
    for (const c of astrologers) {
      const question = c.supportedLanguages.includes("Hindi") ? "Meri kundli mein career kaisa hai?" : "What does my chart say about my career?";
      const reply = await say(c.id, question);
      assert.match(reply.text, CHART, `${c.id}: ${reply.text}`);
      assert.doesNotMatch(reply.text, ASK, `${c.id}: no consent prompt`);
    }
    assert.equal(profile.consultant_consent, 1);
  });
});

test("a withdrawal holds in every room until the seeker allows it again, once", async () => {
  await offline(async (advance) => {
    const { profile, say } = await seeker(advance, 1);
    const withdrawn = await say("ai-astro-arjun", "I withdraw my consent to use my saved birth details");
    assert.match(withdrawn.text, /here or in your other astrology chats/u, withdrawn.text);
    assert.equal(profile.consultant_consent, 0, "the withdrawal is saved on the profile");
    // Another room, never refused itself, does not read the chart and says how to allow it.
    const other = await say("ai-astro-priya", "Meri kundli mein career kaisa hai?");
    assert.doesNotMatch(other.text, CHART, other.text);
    assert.match(other.text, ASK, other.text);
    // Allowing it there is saved for the profile: a third room reads the chart without asking.
    await say("ai-astro-priya", "You can use my saved birth details");
    assert.equal(profile.consultant_consent, 1);
    const third = await say("ai-astro-rohan", "Meri kundli mein career kaisa hai?");
    assert.match(third.text, CHART, third.text);
  });
});

// 28 Dec 2026, second pass: a later explicit grant anywhere clears refusals left by an explicit withdrawal, and only those.
const consentEvents = (events) => events.filter(({ type }) => type === "chart_consent");

test("after a profile-wide withdrawal, a later explicit grant in another room clears the stale refusal in every room", async () => {
  await offline(async (advance) => {
    const { profile, say } = await seeker(advance, 1);
    // Withdrawn in two rooms (English and Hinglish), each recorded for the whole profile.
    await say("ai-astro-arjun", "I withdraw my consent to use my saved birth details");
    await say("ai-astro-priya", "Meri sahmati nahi hai, meri saved birth details use mat karo");
    assert.equal(profile.consultant_consent, 0);
    for (const id of ["ai-astro-arjun", "ai-astro-priya"]) assert.doesNotMatch((await say(id, "Meri kundli mein career kaisa hai?")).text, CHART, id);
    // One explicit grant in a third room.
    const granted = await say("ai-astro-rohan", "You can use my saved birth details");
    assert.match(granted.text, /in your other astrology chats/u, granted.text);
    assert.equal(profile.consultant_consent, 1);
    // Both earlier rooms read the chart again with no prompt and no "Confirm:" step, and tell the panel consent is back.
    for (const id of ["ai-astro-arjun", "ai-astro-priya"]) {
      const reply = await say(id, "Meri kundli mein career kaisa hai?");
      assert.match(reply.text, CHART, `${id}: ${reply.text}`);
      assert.doesNotMatch(reply.text, ASK, `${id}: not asked again`);
      assert.deepEqual(consentEvents(reply.events).map(({ refused }) => refused), [false], `${id}: the panel is told`);
      // Lifted once: the next turn sends no further consent event.
      assert.deepEqual(consentEvents((await say(id, "Aur meri health?")).events), [], id);
    }
  });
});

test("the Allow card's grant also clears a profile-wide withdrawal made in a room", async () => {
  await offline(async (advance) => {
    const { profile, say, f } = await seeker(advance, 1);
    await say("ai-astro-emma", "I withdraw my consent to use my saved birth details");
    assert.equal(profile.consultant_consent, 0);
    // The one-time card's own request (ProfileAuthorizationCard: expectedRevision + shareWithConsultants). Saving the
    // profile mirrors its birth fields to the app database; that copy has no consent field (profile-sync.ts).
    const mirrored = [];
    const offlineFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname !== "/rest/v1/rpc/mirror_chat_birth_profile") return offlineFetch(input, init);
      mirrored.push(JSON.parse(init?.body ?? (await input.text())));
      return Response.json(true);
    };
    try {
      const saved = await f.putBirthProfile({ expectedRevision: profile.revision, shareWithConsultants: true });
      assert.equal(saved.status, 200);
      assert.equal((await saved.json()).profile.shareWithConsultants, true);
      await f.drain();
    } finally {
      globalThis.fetch = offlineFetch;
    }
    assert.ok(mirrored.length > 0, "the profile was mirrored");
    assert.ok(mirrored.every((body) => !/consent|share/iu.test(Object.keys(body).join(" "))), "the mirror carries no consent");
    const reply = await say("ai-astro-emma", "What does my chart say about my career?");
    assert.match(reply.text, CHART, reply.text);
  });
});

test("a room-only request (\"don't use my chart\") stays in its room, and a grant elsewhere does not lift it", async () => {
  await offline(async (advance) => {
    const { profile, say } = await seeker(advance, 1);
    const roomOnly = await say("ai-astro-arjun", "I do not want you to use my chart.");
    assert.doesNotMatch((await say("ai-astro-arjun", "Meri kundli mein career kaisa hai?")).text, CHART, "the room is refused");
    assert.doesNotMatch(roomOnly.text, /other astrology chats|baaki astrology chats/u, roomOnly.text);
    assert.equal(profile.consultant_consent, 1, "the profile keeps its consent");
    // Other rooms are unaffected.
    assert.match((await say("ai-astro-priya", "Meri kundli mein career kaisa hai?")).text, CHART);
    // A grant in another room (already consented) does not lift the room-only refusal.
    await say("ai-astro-rohan", "You can use my saved birth details");
    assert.doesNotMatch((await say("ai-astro-arjun", "Meri kundli mein career kaisa hai?")).text, CHART, "the room-only refusal stands");
  });
});

test("a typed grant tells the web Allow card: a profile update with its revision, a consent event, and the saved choice", async () => {
  await offline(async (advance) => {
    const { profile, say, f } = await seeker(advance, null);
    const granted = await say("ai-astro-arjun", "Haan, meri saved birth details use kar lo");
    // The web client re-reads the profile on profileUpdated (refreshPrivateKundali → refreshPrefill) and on any
    // chart_consent event; the card is shown only while shareWithConsultants is null.
    const update = granted.events.find((event) => event.profileUpdated)?.profileUpdated;
    assert.equal(update?.revision, profile.revision, "profileUpdated carries the profile revision");
    assert.doesNotMatch(JSON.stringify(update), /2000-08-15|10:30|Delhi|Rahul/u, "value-free");
    assert.deepEqual(consentEvents(granted.events).map(({ refused }) => refused), [false]);
    // What the card reads next (GET /api/chat/intake → the Worker profile): consent is recorded.
    const read = await f.putBirthProfile({ expectedRevision: profile.revision });
    assert.equal((await read.json()).profile.shareWithConsultants, true);
    // A typed withdrawal sends the consent event too, and is saved: the card stays hidden (not null).
    const withdrawn = await say("ai-astro-priya", "I withdraw my consent to use my saved birth details");
    assert.deepEqual(consentEvents(withdrawn.events).map(({ refused }) => refused), [true]);
    assert.equal(profile.consultant_consent, 0);
  });
});

test("consent rules: only a refusal marked profile-wide, at the version seen, is lifted", () => {
  const refused = nextChartConsent(undefined, "refuse", 1000).next;
  assert.deepEqual(refused, { refused: true, version: 1, at: 1000 });
  // A refusal that was not marked (room-only, or stored before 28 Dec 2026) is never lifted.
  assert.equal(nextChartConsent(refused, "lift", 2000, 1).next, undefined);
  assert.equal(nextChartConsent(refused, "lift", 2000, 1).result.refused, true);
  // Marking and lifting need the version the caller saw: a refusal recorded in between is untouched.
  assert.equal(nextChartConsent(refused, "mark-global", 2000, 0).next, undefined);
  const marked = nextChartConsent(refused, "mark-global", 2000, 1).next;
  assert.deepEqual(marked, { refused: true, version: 1, at: 1000, global: true });
  assert.equal(nextChartConsent(marked, "get", 3000).result.global, true);
  assert.equal(nextChartConsent(marked, "lift", 3000, 0).next, undefined);
  assert.deepEqual(nextChartConsent(marked, "lift", 3000, 1).next, { refused: false, version: 2 });
  // A new refusal replaces the mark; a grant that lifts the room drops it.
  assert.equal(nextChartConsent(marked, "refuse", 4000).next.global, undefined);
  assert.equal(nextChartConsent({ ...marked, pending: 1 }, "grant", 4000, undefined, true).next.global, undefined);
  // An unmarked room, or one that is not refused, is never marked.
  assert.equal(nextChartConsent({ refused: false, version: 3 }, "mark-global", 5000, 3).next, undefined);
});
