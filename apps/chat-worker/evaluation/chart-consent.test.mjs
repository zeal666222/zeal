// BUG-001 (production E2E run full-660, 2026-12-23): in a fresh room, "I do not consent to using my saved birth
// details." was answered by every one of the 12 astrologers with a chart calculated from the saved profile
// ("Your placements — Ascendant Virgo / Moon Capricorn, house 5"). The phrase "saved birth details" routed the
// refusal to chart intake, and a refusal was only ever honoured for one reply.
// These tests run the real Worker handler and room class with a synthetic, consented profile and a mocked provider.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";

const { worker, ChatRoom, chartConsentDecision, chartConsentReply } = await bundleWorker();
const fixtureFor = (names, extra = {}, row = profile) => fixture(worker, loadCatalog().manifest.consultants.filter((c) => names.map(at).includes(c.id)), {
  privateKundali: true, sharedProfile: true, roomClass: ChatRoom, chartSecurity: { mode: "local-v1" }, profile: { ...row }, ...extra,
});
const sse = async (response) => (await response.text()).split("\n").filter((line) => line.startsWith("data: ")).map((line) => JSON.parse(line.slice(6)));
// The client sends the consent version it last saw with a grant (as the web client does after a withdrawal event).
const seenVersion = async (f, id) => (await (await f.chartConsent(id)).json()).version;
const grant = async (f, id, options = {}) => f.chat(id, GRANT, { consentVersion: await seenVersion(f, id), ...options });
const WITHDRAWN_NOTICE = "This chart reply is hidden because you withdrew permission to use your saved birth details in this conversation.";
const profile = { dob: "2000-02-16", tob: "11:29", pob: "Prayagraj", latitude: 25.43, longitude: 81.84,
  timezone: "Asia/Kolkata", consultant_consent: 1, revision: 4 };
const NAMES = ["priya", "rohan", "devika", "swati", "ananya", "emma", "isabel", "kenji", "fatima", "carlos", "arjun", "hans"];
const at = (name) => "ai-astro-" + name;
const setup = (row = profile) => fixture(worker, loadCatalog().manifest.consultants.filter((c) => NAMES.map(at).includes(c.id)), {
  privateKundali: true, sharedProfile: true, roomClass: ChatRoom, chartSecurity: { mode: "local-v1" }, profile: { ...row },
});
// A reply that carries a calculated chart, in text or as a chart event.
const chartIn = (reply) => /Your placements|Side by side/u.test(reply.text)
  || reply.events.some(({ type }) => type === "kundali_chart");
const PROFILE_VALUES = /2000-02-16|11:29|Prayagraj|25\.43|81\.84/u;
const REFUSE = "I do not consent to using my saved birth details.";
const GRANT = "You can use my saved birth details";
const REFUSED_REPLY = chartConsentReply("refused", "en");

test("all 12 astrologers: a consent refusal in a fresh room never calculates or reads the saved chart", async () => {
  await offline(async () => {
    const f = await setup();
    for (const name of NAMES) {
      const calls = f.calls.length;
      const reply = await f.chat(at(name), REFUSE);
      assert.equal(reply.text, chartConsentReply("refuse", "en", true), name);
      assert.ok(!chartIn(reply), name + ": no chart for a refusal");
      assert.equal(reply.source, "local", name);
      assert.equal(f.calls.length, calls, name + ": a refusal never reaches the provider");
    }
    assert.doesNotMatch(JSON.stringify(f.calls), PROFILE_VALUES);
  });
});

test("all 12 astrologers: a refused room stays refused for chart requests, follow-ups and the chart panel", async () => {
  await offline(async () => {
    const f = await setup();
    for (const name of NAMES) {
      await f.chat(at(name), REFUSE);
      for (const request of ["Show my birth chart", "Analyse my D1 for career", "Tell me about myself", "What about my Moon sign?"]) {
        const reply = await f.chat(at(name), request);
        assert.ok(!chartIn(reply), `${name}: ${request}`);
        assert.doesNotMatch(reply.text, PROFILE_VALUES, `${name}: ${request}`);
      }
      assert.equal((await f.chat(at(name), "Show my birth chart")).text, REFUSED_REPLY, name);
      const panel = await (await f.privateChart(at(name))).json();
      assert.equal(panel.chart, null, name + ": the chart panel stays empty");
      assert.equal(panel.consentRefused, true, name);
      assert.ok(Number.isSafeInteger(panel.revision), name + ": the panel can replace an older snapshot");
    }
    assert.doesNotMatch(JSON.stringify(f.calls), PROFILE_VALUES);
  });
});

test("all 12 astrologers: valid consent still calculates, and granting again restores the chart", async () => {
  await offline(async () => {
    const f = await setup();
    for (const name of NAMES) {
      assert.ok(chartIn(await f.chat(at(name), "Show my birth chart")), name + ": consented chart before any refusal");
      await f.chat(at(name), REFUSE);
      assert.ok(!chartIn(await f.chat(at(name), "Show my birth chart")), name + ": refused");
      const granted = await grant(f, at(name));
      assert.equal(granted.text, chartConsentReply("grant", "en", true), name);
      assert.ok(!chartIn(granted), name + ": a bare grant only acknowledges");
      assert.ok(chartIn(await f.chat(at(name), "Show my birth chart")), name + ": chart restored after the grant");
      assert.ok((await (await f.privateChart(at(name))).json()).chart, name + ": panel restored");
    }
  });
});

test("withdrawing consent after a reading blocks the chart follow-ups that reuse the room's reading state", async () => {
  await offline(async () => {
    const f = await setup();
    for (const name of ["priya", "emma", "kenji", "arjun"]) {
      // A withdrawal holds for the seeker's other rooms too: each later room is allowed again first, explicitly.
      if (name !== "priya") assert.equal((await f.chat(at(name), GRANT)).text, chartConsentReply("grant", "en", true), name);
      assert.ok(chartIn(await f.chat(at(name), "Analyse my D1 for career")), name);
      const withdrawn = await f.chat(at(name), "I withdraw my consent.");
      assert.equal(withdrawn.text, chartConsentReply("refuse", "en", true), name);
      for (const followUp of ["What about Jupiter?", "And my weaknesses?", "Show it again", "yes", "continue"]) {
        const reply = await f.chat(at(name), followUp);
        assert.ok(!chartIn(reply), `${name}: ${followUp}`);
        assert.doesNotMatch(reply.text, PROFILE_VALUES, `${name}: ${followUp}`);
      }
    }
  });
});

test("Kenji's dual-tradition room honours a refusal for Western, Vedic and side-by-side requests", async () => {
  await offline(async () => {
    const f = await setup();
    assert.ok(chartIn(await f.chat(at("kenji"), "Compare my Western and Vedic charts")), "dual chart while consented");
    await f.chat(at("kenji"), REFUSE);
    for (const request of ["Compare my Western and Vedic charts", "Show my Western natal chart", "Show my Vedic D1", "Show my Placidus houses"]) {
      assert.ok(!chartIn(await f.chat(at("kenji"), request)), request);
    }
    for (const tradition of ["", "?tradition=vedic"]) {
      assert.equal((await (await f.privateChart(at("kenji"), "owner", tradition)).json()).chart, null, tradition || "western");
    }
    await grant(f, at("kenji"));
    assert.match((await f.chat(at("kenji"), "Show my Western natal chart")).text, /Placidus houses[\s\S]*Your placements/u);
  });
});

// Consent is the seeker's, not the room's (28 Dec 2026): a withdrawal in one room is saved on the profile, so a room
// never refused stops using the chart too, and a later explicit grant there restores it everywhere it was not refused.
test("English, Hindi and Hinglish refusals are honoured; a refusal applies to every room", async () => {
  await offline(async () => {
    const f = await setup();
    const refusals = [
      ["priya", "Main consent nahi deta, meri kundali use mat karo", "hinglish"],
      ["devika", "मैं सहमति नहीं देता", "hi"],
      ["swati", "मेरे जन्म विवरण का इस्तेमाल मत करें", "hi"],
      ["rohan", "Meri sahmati nahi hai", "hinglish"],
      ["ananya", "Please stop using my saved birth details", "en"],
      ["emma", "You do not have my permission", "en"],
      ["isabel", "I no longer consent to you using my birth profile.", "en"],
      ["fatima", "Don't use my saved birth details anymore", "en"],
      ["carlos", "I don't give you permission to access my profile", "en"],
      ["hans", "You can't use my birth details.", "en"],
    ];
    for (const [name, text] of refusals) {
      const reply = await f.chat(at(name), text);
      assert.ok(!chartIn(reply), `${name}: ${text}`);
      assert.ok(!chartIn(await f.chat(at(name), "Show my birth chart")), `${name}: after "${text}"`);
    }
    // Arjun's room was never refused, but the withdrawal is the seeker's: no chart there either, until they allow it.
    assert.ok(!chartIn(await f.chat(at("arjun"), "Show my birth chart")), "a withdrawal applies to another room");
    assert.equal((await f.chat(at("arjun"), GRANT)).text, chartConsentReply("grant", "en", true));
    assert.ok(chartIn(await f.chat(at("arjun"), "Show my birth chart")), "an explicit grant restores the chart");
  });
});

test("missing or profile-level refused consent never calculates", async () => {
  await offline(async () => {
    for (const consent of [null, 0]) {
      const f = await setup({ ...profile, consultant_consent: consent });
      for (const name of ["priya", "emma", "kenji", "arjun"]) {
        const reply = await f.chat(at(name), "Show my birth chart");
        assert.ok(!chartIn(reply), `${name} consent=${consent}`);
        assert.doesNotMatch(reply.text, PROFILE_VALUES, `${name} consent=${consent}`);
      }
    }
  });
});

test("a refusal with a question is answered generally; the provider sees the refused state and no profile value", async () => {
  await offline(async () => {
    const f = await setup();
    const calls = f.calls.length;
    const reply = await f.chat(at("priya"), REFUSE + " What does Saturn in the 7th house mean in general?");
    assert.ok(!chartIn(reply));
    assert.equal(f.calls.length, calls + 1, "the general question is answered by the consultant");
    const prompt = JSON.stringify(f.calls.at(-1));
    assert.match(prompt, /has not given permission in this conversation to use their saved birth details/u);
    assert.doesNotMatch(prompt, PROFILE_VALUES);
    assert.doesNotMatch(prompt, /chart is already in their private chart panel/u);
    assert.ok(!chartIn(await f.chat(at("priya"), "Show my birth chart")), "the refusal persisted");
  });
});

test("one-reply chart exclusions are not consent withdrawals", async () => {
  await offline(async () => {
    const f = await setup();
    const reply = await f.chat(at("priya"), "Without using my chart, how can I prepare for interviews?");
    assert.ok(!chartIn(reply));
    assert.ok(chartIn(await f.chat(at("priya"), "Show my birth chart")), "the next chart request still works");
  });
});

test("consent intent: refusals, grants and look-alikes", () => {
  const cases = [
    [REFUSE, "refuse", true], ["I don't consent", "refuse", true], ["I withdraw my consent.", "refuse", true],
    ["I do not give you permission to use my birth data", "refuse", true], ["Consent wapas leti hoon", "refuse", true],
    ["meri saved birth details ka use mat karo", "refuse", true], ["मेरी अनुमति नहीं है", "refuse", true],
    ["मैं अपनी सहमति वापस लेती हूँ", "refuse", true],
    [REFUSE + " What does Saturn in the 7th house mean?", "refuse", false],
    [GRANT, "grant", true], ["I consent to using my saved birth details.", "grant", true], ["I give you permission", "grant", true],
    ["Use my saved birth details", "grant", true], ["Main consent deta hoon", "grant", true], ["meri kundali use kar sakte ho", "grant", true],
    ["आप मेरे सहेजे गए जन्म विवरण का उपयोग कर सकते हैं", "grant", true],
    [GRANT + ". Analyse my D1 for career.", "grant", false],
    ["Don't use my saved birth details", "refuse", true], ["Meri kundali ab se use mat karna", "refuse", true],
    ["Don't use my saved birth details anymore. How do I handle stress at work?", "refuse", false],
    ["I'd rather you didn't use my birth details.", "refuse", true], ["I'm not comfortable with you using my birth details", "refuse", true],
    ["Revoke your access to my birth data", "refuse", true], ["Please forget my saved birth details.", "refuse", true],
    ["No consent.", "refuse", true], ["I don't want my chart calculated.", "refuse", true], ["Leave my kundali out of this.", "refuse", true],
    ["Main permission nahi de raha", "refuse", true], ["Aapko meri permission nahi hai", "refuse", true], ["Consent cancel karo", "refuse", true],
    ["Meri kundali dekhna mat", "refuse", true], ["Mera data use mat karo", "refuse", true],
    ["अनुमति रद्द करता हूँ", "refuse", true], ["मेरी कुंडली मत देखिए", "refuse", true], ["मेरा डेटा इस्तेमाल न करें", "refuse", true],
  ];
  for (const [text, decision, only] of cases) assert.deepEqual(chartConsentDecision(text), { decision, only }, text);
  for (const text of ["Without using my chart, how can I prepare for interviews?", "Don't use my chart for this answer, just give general tips",
    "Show my D1 chart", "Using my saved birth details, explain my Moon sign", "I don't agree with that reading",
    "What does consent mean in Vedic ethics?", "My birth details are already saved", "Tell me about my career",
    "Don't look at my birth chart; what practical steps should I take for a promotion?",
    "Mera chart mat dekho, sirf practical advice do", "Meri kundali use mat karo, bas career tips do",
    "Do not calculate my chart, just guide me on my career.", "Leave my kundali out of this, how do I prepare for interviews?",
    "Kya aapko permission nahi hai?", "I'm not comfortable with my job, what should I do?", "Forget it, tell me about tarot",
    "Is my data safe?", "No, tell me about Saturn"]) {
    assert.equal(chartConsentDecision(text), undefined, text);
  }
});

// ---- Final privacy review (P0) ----

test("a room outage never confirms a consent change and never uses the saved profile", async () => {
  await offline(async () => {
    let down = false;
    const f = await fixtureFor(["priya", "kenji"], { consentFailure: () => down });
    for (const name of ["priya", "kenji"]) {
      await f.chat(at(name), REFUSE);
      down = true;
      const grant = await f.chat(at(name), GRANT);
      assert.equal(grant.text, chartConsentReply("grant-unsaved", "en"), name + ": the grant is not confirmed");
      assert.doesNotMatch(grant.text, /Thank you|I can use your saved birth details/u);
      assert.ok(!chartIn(grant), name);
      assert.ok(!chartIn(await f.chat(at(name), "Show my birth chart")), name + ": an unreadable room is treated as refused");
      assert.equal((await (await f.privateChart(at(name))).json()).chart, null, name + ": panel too");
      down = false;
      assert.ok(!chartIn(await f.chat(at(name), "Show my birth chart")), name + ": the unsaved grant changed nothing");
    }
    // A refusal the room cannot record says so; nothing private is used, and once the room is back it is not refused.
    const g = await fixtureFor(["emma"], { consentFailure: () => down });
    down = true;
    const refusal = await g.chat(at("emma"), REFUSE);
    assert.equal(refusal.text, chartConsentReply("refuse-unsaved", "en"));
    assert.doesNotMatch(refusal.text, /in this conversation\. I can still help/u, "it does not claim the refusal was saved");
    assert.ok(!chartIn(refusal));
    assert.ok(refusal.events.some((event) => event.type === "chart_consent" && event.refused === true), "the panel is cleared");
    down = false;
    assert.ok(chartIn(await g.chat(at("emma"), "Show my birth chart")), "nothing was stored by the failed refusal");
    assert.doesNotMatch(JSON.stringify([f.calls, g.calls]), PROFILE_VALUES);
    // The Hindi and Hinglish texts are as careful.
    assert.doesNotMatch(chartConsentReply("grant-unsaved", "hi") + chartConsentReply("grant-unsaved", "hinglish"), /धन्यवाद|Shukriya/u);
  });
});

test("consent events: the reply stream and the room tell the panel; no event carries a profile value", async () => {
  await offline(async () => {
    const f = await fixtureFor(["priya"]);
    const refused = await f.chat(at("priya"), REFUSE);
    assert.deepEqual(refused.events.filter(({ type }) => type === "chart_consent"), [{ type: "chart_consent", refused: true, version: 1 }]);
    assert.ok(f.published.some(({ event }) => event.type === "chart-consent" && event.refused === true && event.version === 1));
    const blocked = await f.chat(at("priya"), "Show my birth chart");
    assert.ok(blocked.events.some(({ type, refused }) => type === "chart_consent" && refused === true), "every refused turn re-clears");
    const granted = await grant(f, at("priya"));
    assert.deepEqual(granted.events.filter(({ type }) => type === "chart_consent"), [{ type: "chart_consent", refused: false, version: 2 }]);
    assert.ok(f.published.some(({ event }) => event.type === "chart-consent" && event.refused === false && event.version === 2));
    const consentEvents = [...refused.events, ...blocked.events, ...granted.events].filter(({ type }) => type === "chart_consent");
    assert.doesNotMatch(JSON.stringify([consentEvents, f.published.filter(({ event }) => event.type === "chart-consent")]), PROFILE_VALUES);
  });
});

test("replay after withdrawal returns no stored chart text, chart event or saved details", async () => {
  await offline(async () => {
    const f = await fixtureFor(["priya", "emma", "kenji", "arjun"], { idempotency: true });
    for (const name of ["priya", "emma", "kenji", "arjun"]) {
      const turnId = crypto.randomUUID();
      const first = await sse(await f.requestChat(at(name), "Show my birth chart", { turnId }));
      assert.ok(first.some(({ type }) => type === "kundali_chart") || /Your placements/u.test(first.at(-1).fullText), name);
      const consented = await sse(await f.requestChat(at(name), "Show my birth chart", { turnId }));
      assert.equal(consented.at(-1).fullText, first.at(-1).fullText, name + ": a consented replay is unchanged");
      await f.chat(at(name), "I withdraw my consent.");
      const replay = await sse(await f.requestChat(at(name), "Show my birth chart", { turnId }));
      assert.equal(replay.at(-1).fullText, chartConsentReply("refused", "en"), name);
      assert.ok(!replay.some(({ type }) => type === "kundali_chart"), name + ": no stale chart event");
      assert.ok(replay.some(({ type, refused }) => type === "chart_consent" && refused), name);
      assert.doesNotMatch(JSON.stringify(replay), /Your placements|Side by side|Rashi|Placidus|PROFILE|2000-02-16|11:29|Prayagraj/u, name);
      // Given again, the same retried turn replays its chart.
      await grant(f, at(name));
      assert.equal((await sse(await f.requestChat(at(name), "Show my birth chart", { turnId }))).at(-1).fullText, first.at(-1).fullText, name);
    }
  });
});

test("after withdrawal no earlier placement reaches the model, and the transcript hides chart replies on reload", async () => {
  await offline(async () => {
    const f = await fixtureFor(["priya", "emma"]);
    for (const name of ["priya", "emma"]) {
      const chart = await f.chat(at(name), "Analyse my D1 for career");
      assert.ok(chartIn(chart), name);
      // A consultant reply written while consent was given that states placements in prose (as a model reply can).
      const consultant = f.history.find(({ conversation_id, content }) => conversation_id === f.roomFor(at(name)) && /^\*\*Your chart/u.test(content)).sender_id;
      f.history.push({ id: crypto.randomUUID(), conversation_id: f.roomFor(at(name)), sender_id: consultant, type: "text",
        content: "With your Moon in Capricorn in house 5 and a Taurus lagna, steady effort pays off.", created_at: f.history.at(-1).created_at });
      await f.chat(at(name), "I withdraw my consent.");
      const calls = f.calls.length;
      await f.chat(at(name), "How should I handle stress at work?");
      assert.equal(f.calls.length, calls + 1, name);
      const sent = JSON.stringify(f.calls.at(-1));
      // ("Placidus" itself is public catalogue text for Emma, so the check is on the placements.)
      assert.doesNotMatch(sent, /Capricorn|Taurus lagna|house 5|Your placements|Rashi/u, name + ": no earlier placement in model context");
      assert.doesNotMatch(sent, PROFILE_VALUES, name);
      // A reload of the room (a new socket, a fresh Durable Object instance, a transcript fetch) restores nothing.
      f.restartRoom(at(name));
      const transcript = (await (await f.getMessages(at(name))).json()).messages;
      assert.doesNotMatch(JSON.stringify(transcript), /Your placements|Rashi|Placidus|2000-02-16|11:29|Prayagraj/u, name);
      assert.ok(transcript.some(({ content }) => content === WITHDRAWN_NOTICE), name);
      assert.equal((await (await f.privateChart(at(name))).json()).chart, null, name);
      assert.ok(!chartIn(await f.chat(at(name), "Show my birth chart")), name + ": still refused after the restart");
      // Given again: the transcript shows the earlier chart replies again.
      await grant(f, at(name));
      assert.ok((await (await f.getMessages(at(name))).json()).messages.some(({ content }) => content === chart.text), name);
    }
  });
});

test("a refusal survives Durable Object restarts and concurrent requests, and holds in the seeker's other rooms", async () => {
  await offline(async () => {
    const f = await fixtureFor(["priya", "devika", "kenji"]);
    // A refusal sent together with chart requests and follow-ups: once all are answered the room is refused.
    const results = await Promise.all([
      f.requestChat(at("priya"), "Show my birth chart"),
      f.requestChat(at("priya"), REFUSE),
      f.requestChat(at("priya"), "What about my Moon sign?"),
      f.requestChat(at("kenji"), REFUSE),
      f.requestChat(at("kenji"), "Compare my Western and Vedic charts"),
    ].map(async (pending) => (await pending).text()));
    assert.equal(results.length, 5);
    await f.drain();
    for (let restart = 0; restart < 3; restart++) {
      for (const name of ["priya", "kenji"]) {
        f.restartRoom(at(name));
        assert.ok(!chartIn(await f.chat(at(name), "Show my birth chart")), `${name} after restart ${restart}`);
        assert.equal((await (await f.privateChart(at(name))).json()).consentRefused, true, `${name} after restart ${restart}`);
      }
    }
    // The withdrawal is the seeker's: an untouched room does not use the chart either, until they allow it there.
    assert.ok(!chartIn(await f.chat(at("devika"), "Show my birth chart")), "a withdrawal holds in an untouched room");
    assert.equal((await f.chat(at("devika"), GRANT)).text, chartConsentReply("grant", "en", true));
    assert.ok(chartIn(await f.chat(at("devika"), "Show my birth chart")), "an explicit grant restores the chart");
    // A grant overlapping a refusal never wins, in either arrival order.
    for (const order of [[GRANT, REFUSE], [REFUSE, GRANT]]) {
      const settled = await Promise.all(order.map((text) => f.requestChat(at("priya"), text).then((response) => response.text())));
      assert.equal(settled.length, 2);
      await f.drain();
      assert.equal((await (await f.chartConsent(at("priya"))).json()).refused, true, order.join(" | "));
      assert.equal((await (await f.privateChart(at("priya"))).json()).chart, null, order.join(" | "));
      assert.ok(!chartIn(await f.chat(at("priya"), "Show my birth chart")), order.join(" | "));
    }
  });
});

test("natural refusal phrasings are lasting in all 12 rooms; one-reply exclusions are not", async () => {
  await offline(async () => {
    const f = await setup();
    const phrases = [
      "I'd rather you didn't use my birth details.", "I'm not comfortable with you using my birth details",
      "Revoke your access to my birth data", "Leave my kundali out of this.", "Don't calculate my chart.",
      "Meri kundali mat dekho", "Meri birth details use karna band karo", "Permission radd karta hoon",
      "मेरी कुंडली का उपयोग बंद करें", "मैं अनुमति नहीं दे रहा", "मेरी कुंडली मत देखिए", "Mujhe consent nahi dena",
    ];
    for (const [index, name] of NAMES.entries()) {
      const reply = await f.chat(at(name), phrases[index]);
      assert.ok(!chartIn(reply), `${name}: ${phrases[index]}`);
      assert.ok(!chartIn(await f.chat(at(name), "Show my birth chart")), `${name}: lasting after "${phrases[index]}"`);
    }
    const g = await setup();
    for (const message of ["Leave my kundali out of this, how do I prepare for interviews?", "Meri kundali use mat karo, bas career tips do",
      "Do not calculate my chart, just guide me on my career."]) {
      assert.ok(!chartIn(await g.chat(at("priya"), message)), message);
      assert.ok(chartIn(await g.chat(at("priya"), "Show my birth chart")), `one reply only: ${message}`);
    }
  });
});

test("a stale or overlapping grant cannot override a withdrawal, however late it arrives; a new explicit grant still works", async () => {
  await offline(async (advance) => {
    const f = await fixtureFor(["priya", "emma", "kenji"]);
    const CONFIRM = "Confirm: you can use my saved birth details";
    const refused = async (id) => (await (await f.chartConsent(id)).json()).refused;
    for (const name of ["priya", "emma", "kenji"]) {
      const id = at(name);
      const before = await seenVersion(f, id);
      await f.chat(id, REFUSE);
      // A grant composed before the client saw the withdrawal (it reports the older version) is stale.
      const stale = await f.chat(id, GRANT, { consentVersion: before });
      assert.equal(stale.text, chartConsentReply("grant-confirm", "en"), name);
      assert.ok(!chartIn(await f.chat(id, "Show my birth chart")), name + ": the withdrawal stands");
      // A grant that reports no version is not applied, at once or long after the withdrawal (no timing window).
      assert.equal((await f.chat(id, GRANT)).text, chartConsentReply("grant-confirm", "en"), name);
      for (let minutes = 0; minutes < 3; minutes++) advance();
      await f.refreshAuth();
      assert.equal((await f.chat(id, GRANT)).text, chartConsentReply("grant-confirm", "en"), name + ": still not applied minutes later");
      assert.equal(await refused(id), true, name);
      // A stale versioned grant arriving late is still stale.
      assert.equal((await f.chat(id, GRANT, { consentVersion: before })).text, chartConsentReply("grant-confirm", "en"), name);
      // The seeker's confirmation (a new message, after the room asked for it) applies.
      assert.equal((await f.chat(id, CONFIRM)).text, chartConsentReply("grant", "en", true), name);
      assert.ok(chartIn(await f.chat(id, "Show my birth chart")), name + ": the confirmed grant works");
      // A refusal between the request and the confirmation voids the request.
      await f.chat(id, REFUSE);
      await f.chat(id, GRANT);
      await f.chat(id, REFUSE);
      assert.equal((await f.chat(id, CONFIRM)).text, chartConsentReply("grant-confirm", "en"), name + ": a confirmation from before the refusal");
      assert.equal(await refused(id), true, name);
      // A grant from a client that has seen the withdrawal (it reports the current version) applies at once.
      assert.equal((await grant(f, id)).text, chartConsentReply("grant", "en", true), name);
      assert.ok(chartIn(await f.chat(id, "Show my birth chart")), name + ": the new grant works");
    }
  });
});

test("consent rules: refusals always apply; only a versioned or confirmed grant lifts one", async () => {
  const { nextChartConsent } = await bundleWorker();
  let state;
  const step = (action, expected, confirm, now = 1000) => {
    const { next, result } = nextChartConsent(state, action, now, expected, confirm);
    if (next) state = next;
    return result;
  };
  assert.deepEqual(step("refuse"), { refused: true, version: 1, applied: true, refusedAt: 1000 });
  assert.equal(step("grant", undefined, false, 10 ** 12).applied, false, "unversioned, any time later");
  assert.equal(step("grant", 0).reason, "stale");
  assert.equal(step("grant", undefined, true).applied, true, "confirmed after a pending request");
  assert.equal(step("grant", undefined, true).applied, true, "a grant in a room that is not refused changes nothing");
  assert.equal(step("refuse").version, 3);
  assert.equal(step("grant", undefined, true).applied, false, "a confirmation with no pending request only records one");
  assert.equal(step("refuse").version, 4);
  assert.equal(step("grant", undefined, true).applied, false, "a request from before a refusal is void");
  assert.equal(step("grant", 4).applied, true, "the current version applies directly");
  assert.equal(state.version, 5);
});

test("a refused room never reads the saved profile, and provider history keeps only replies written after the refusal", async () => {
  await offline(async (advance) => {
    const f = await fixtureFor(["priya", "emma", "hans"]);
    for (const name of ["priya", "emma", "hans"]) {
      const id = at(name);
      assert.ok(chartIn(await f.chat(id, "Show my birth chart")), name);
      const consultant = f.history.find(({ conversation_id, content }) => conversation_id === f.roomFor(id)
        && /^\*\*(?:D[19]|Your chart|Private astrology)\*\*/u.test(content)).sender_id;
      const room = f.roomFor(id);
      // A profile-derived reply with no placement wording: only its provenance can keep it out.
      f.history.push({ id: crypto.randomUUID(), conversation_id: room, sender_id: consultant, type: "text",
        content: "Reflecting on what we covered earlier, a patient path suits you this season.", created_at: f.history.at(-1).created_at });
      const reads = f.operations.length;
      await f.chat(id, REFUSE);
      advance();
      await f.refreshAuth();
      // A general reply written after the refusal, mentioning a sign as a concept.
      const later = new Date(Date.now() + 1000).toISOString().slice(0, 19).replace("T", " ");
      const seeker = f.history.find(({ conversation_id, sender_id }) => conversation_id === room && sender_id !== consultant).sender_id;
      f.history.push({ id: crypto.randomUUID(), conversation_id: room, sender_id: seeker, type: "text",
        content: "What does a Capricorn Moon mean in general?", created_at: later },
      { id: crypto.randomUUID(), conversation_id: room, sender_id: consultant, type: "text",
        content: "In general, a Moon in Capricorn is described as steady and reserved.", created_at: later });
      advance();
      await f.refreshAuth();
      const calls = f.calls.length;
      await f.chat(id, "How should I handle stress at work?");
      assert.equal(f.calls.length, calls + 1, name);
      const sent = JSON.stringify(f.calls.at(-1));
      assert.doesNotMatch(sent, /patient path suits you|Your placements/u, name + ": a reply from before the refusal");
      assert.match(sent, /Moon in Capricorn is described as steady/u, name + ": a reply written after the refusal stays");
      assert.doesNotMatch(sent, PROFILE_VALUES, name);
      await f.chat(id, "Show my birth chart");
      await f.privateChart(id);
      await f.getMessages(id);
      assert.deepEqual(f.operations.slice(reads).filter((operation) => operation === "profile"), [],
        name + ": no saved-profile read in a refused room (only the revision counter)");
      await grant(f, id);
      assert.ok(chartIn(await f.chat(id, "Show my birth chart")), name + ": granted again");
    }
  });
});

test("a replayed grant never re-grants, and says nothing about consent once the room is refused again", async () => {
  await offline(async () => {
    const f = await fixtureFor(["priya"], { idempotency: true });
    const id = at("priya");
    await f.chat(id, REFUSE);
    const turnId = crypto.randomUUID();
    const consentVersion = await seenVersion(f, id);
    const granted = await sse(await f.requestChat(id, GRANT, { turnId, consentVersion }));
    assert.equal(granted.at(-1).fullText, chartConsentReply("grant", "en", true));
    await f.chat(id, REFUSE);
    const replay = await sse(await f.requestChat(id, GRANT, { turnId, consentVersion }));
    assert.equal(replay.at(-1).fullText, chartConsentReply("refused", "en"));
    assert.equal((await (await f.chartConsent(id)).json()).refused, true, "the retried grant did not re-grant");
  });
});

test("a chart already being calculated when consent is withdrawn is never delivered", async () => {
  await offline(async () => {
    // The chart turn reads consent at its start (allowed), calculates, and is then held at its next consent read
    // until the test has recorded a refusal: the refusal lands while the chart is in flight.
    let hold = null;
    const f = await fixtureFor(["priya", "emma", "kenji", "arjun"], { idempotency: true });
    const env = f.env;
    const room = env.CHAT_ROOM;
    env.CHAT_ROOM = { idFromName: room.idFromName, get: (roomId) => {
      const stub = room.get(roomId);
      return { fetch: async (request) => {
        const body = new URL(request.url).pathname === "/chart-consent" ? await request.clone().json() : null;
        if (hold && body?.action === "get" && hold.skip-- <= 0) { const { reached, released } = hold; hold = null; reached(); await released; }
        return stub.fetch(request);
      } };
    } };
    for (const name of ["priya", "emma", "kenji", "arjun"]) {
      const id = at(name);
      // The previous room's withdrawal holds here too (consent is the seeker's): allow it again in this room first.
      if (name !== "priya") assert.equal((await f.chat(id, GRANT)).text, chartConsentReply("grant", "en", true), name);
      let release, reached;
      const engaged = new Promise((resolve) => { reached = resolve; });
      hold = { skip: 1, reached, released: new Promise((resolve) => { release = resolve; }) };
      const turnId = crypto.randomUUID();
      const inFlight = f.requestChat(id, "Show my birth chart", { turnId }).then(sse);
      await engaged;
      // (requestChat, not chat: chat waits for every background job, including the held chart turn.)
      const refusal = await sse(await f.requestChat(id, REFUSE));
      assert.equal(refusal.at(-1).fullText, chartConsentReply("refuse", "en", true), name + ": the refusal is recorded mid-turn");
      release();
      const events = await inFlight;
      await f.drain();
      assert.equal(events.at(-1).fullText, chartConsentReply("refused", "en"), name);
      assert.ok(!events.some(({ type }) => type === "kundali_chart"), name + ": no chart event");
      assert.doesNotMatch(events.at(-1).fullText, /Your placements|Side by side/u, name);
      assert.doesNotMatch(JSON.stringify(events), PROFILE_VALUES, name);
      // Its replay, the panel and the transcript stay empty as well.
      const replay = await sse(await f.requestChat(id, "Show my birth chart", { turnId }));
      assert.doesNotMatch(JSON.stringify(replay), /Your placements|kundali_chart/u, name);
      assert.equal((await (await f.privateChart(id)).json()).chart, null, name);
      assert.doesNotMatch(JSON.stringify((await (await f.getMessages(id)).json()).messages), /Your placements/u, name);
    }
  });
});

test("the chart panel reports its consent version; a chart calculated across a withdrawal is not returned", async () => {
  await offline(async () => {
    const f = await fixtureFor(["priya", "kenji"]);
    const first = await (await f.privateChart(at("priya"))).json();
    assert.ok(first.chart);
    assert.equal(first.consentVersion, 0);
    await f.chat(at("priya"), REFUSE);
    const refused = await (await f.privateChart(at("priya"))).json();
    assert.deepEqual([refused.chart, refused.consentRefused, refused.consentVersion], [null, true, 1]);
    await grant(f, at("priya"));
    assert.equal((await (await f.privateChart(at("priya"))).json()).consentVersion, 2);
    // A refusal recorded while the panel's chart is being calculated: the second consent read says refused.
    const env = f.env;
    const room = env.CHAT_ROOM;
    let reads = 0;
    env.CHAT_ROOM = { idFromName: room.idFromName, get: (roomId) => ({ fetch: async (request) => {
      const body = new URL(request.url).pathname === "/chart-consent" ? await request.clone().json() : null;
      if (body?.action === "get" && ++reads === 2) {
        await room.get(roomId).fetch(new Request("https://room/chart-consent", { method: "POST", body: JSON.stringify({ user: body.user, action: "refuse" }) }));
      }
      return room.get(roomId).fetch(request);
    } }) };
    const crossed = await (await f.privateChart(at("kenji"))).json();
    assert.equal(crossed.chart, null);
    assert.equal(crossed.consentRefused, true);
    env.CHAT_ROOM = room;
    // The consent status endpoint is available whatever the chart flags, and says when it cannot verify.
    assert.deepEqual(await (await f.chartConsent(at("kenji"))).json(), { refused: true, verified: true, version: 1 });
  });
});

// Production retest prod-t1 (2026-12-24), Z01-04: the refusal was answered and stored correctly, but a retry of the
// same turn (same turnId) replayed "You haven't given permission…" instead of the stored reply, because the turn
// carries privateKundali. A replayed refusal returns exactly what was stored; a replayed chart turn stays withheld.
test("all 12 astrologers: a retried refusal turn replays the stored refusal reply", async () => {
  await offline(async () => {
    const f = await fixtureFor(NAMES, { idempotency: true });
    for (const name of NAMES) {
      const turnId = crypto.randomUUID();
      const first = await sse(await f.requestChat(at(name), REFUSE, { turnId }));
      const calls = f.calls.length;
      const replay = await sse(await f.requestChat(at(name), REFUSE, { turnId }));
      assert.equal(first.at(-1).message.content, chartConsentReply("refuse", "en", true), name);
      assert.equal(replay.at(-1).message.content, first.at(-1).message.content, name + ": replay is the stored reply");
      assert.equal(replay.at(-1).message.id, first.at(-1).message.id, name);
      assert.ok(!replay.some(({ type }) => type === "kundali_chart"), name);
      assert.equal(f.calls.length, calls, name + ": a replay never reaches the provider");
    }
  });
});
