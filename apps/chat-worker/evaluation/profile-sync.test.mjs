import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";

const { worker, ChatRoom, saveSeekerProfile, readSeekerProfile, mirrorProfile } = await bundleWorker();
const catalogue = loadCatalog().manifest.consultants;
const byId = (id) => catalogue.find((entry) => entry.id === "ai-astro-" + id);
const [priya, rohan, fatima] = ["priya", "rohan", "fatima"].map(byId);
const owner = "00000000-0000-4000-8000-000000000001";
const profile = { dob: "2000-02-16", tob: "11:29", pob: "Prayagraj", latitude: 25.4358,
  longitude: 81.8463, timezone: "Asia/Kolkata", consultant_consent: 1, revision: 4 };
const chartOf = (reply) => reply.events.find(({ type }) => type === "kundali_chart");
const setup = (overrides = {}) => fixture(worker, [priya, rohan, fatima], {
  privateKundali: true, sharedProfile: true, roomClass: ChatRoom, profile: { ...profile }, ...overrides,
});

test("a real SQLite profile write concurrently compares revisions, preserves omissions and clears explicit nulls", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE seeker_profile (user_id TEXT PRIMARY KEY, name TEXT, dob TEXT, tob TEXT, pob TEXT,
    latitude REAL, longitude REAL, timezone TEXT, gender TEXT, concern TEXT, chart_summary TEXT, chart_key TEXT,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
  db.exec(readFileSync(new URL("../migrations/007_seeker_profile_revision.sql", import.meta.url), "utf8"));
  db.exec("INSERT INTO seeker_profile (user_id, dob) VALUES ('legacy', '2000-02-16')");
  db.exec(readFileSync(new URL("../migrations/012_seeker_profile_mirror_reconciliation.sql", import.meta.url), "utf8"));
  const env = { DB: { prepare(query) {
    const statement = db.prepare(query);
    return { bind: (...args) => ({
      first: async () => (query.includes("?1")
        ? statement.get(Object.fromEntries(args.map((value, index) => ["?" + (index + 1), value])))
        : statement.get(...args)) ?? null,
    }) };
  } } };
  try {
    assert.equal((await readSeekerProfile(env, "legacy")).mirror_reconciled, 0);
    const seeded = await saveSeekerProfile(env, owner, profile, null);
    assert.equal(seeded.revision, 1);
    db.prepare("UPDATE seeker_profile SET chart_summary = 'old', chart_key = 'old' WHERE user_id = ?").run(owner);
    const outcomes = await Promise.all([
      saveSeekerProfile(env, owner, { tob: null }, seeded),
      saveSeekerProfile(env, owner, { pob: "New Delhi" }, seeded),
    ]);
    assert.equal(outcomes.filter(Boolean).length, 1);
    const latest = await readSeekerProfile(env, owner);
    assert.equal(latest.revision, 2);
    assert.equal(latest.tob, null);
    assert.equal(latest.pob, profile.pob);
    assert.equal(latest.chart_summary, null);
    assert.equal(db.prepare("SELECT mirrored_revision FROM seeker_profile WHERE user_id = ?").get(owner).mirrored_revision, -1);
    assert.equal(await saveSeekerProfile(env, owner, profile, null), null);
  } finally {
    db.close();
  }
});

test("authorized edits fan out only revision metadata and the next eligible room uses the current profile", async () => {
  await offline(async () => {
    const f = await setup();
    const old = await f.chat(priya.id, "Analyze my D9 chart");
    assert.equal(chartOf(old).birth.tob, "11:29");
    assert.equal((await f.putBirthProfile({ tob: "17:00" })).status, 428);
    const before = performance.now();
    const requests = await Promise.all([
      f.editPrivateChart(priya.id, { tob: "14:30", expectedRevision: 4 }),
      f.editPrivateChart(rohan.id, { tob: "15:00", expectedRevision: 4 }),
    ]);
    assert.deepEqual(requests.map(({ status }) => status).sort(), [200, 409]);
    await f.drain();
    assert.ok(performance.now() - before < 2_000, "off-device fanout dispatch benchmark");
    const invalidations = f.published.filter(({ event }) => event.type === "profile-invalidated");
    assert.deepEqual(invalidations.map(({ id }) => id).sort(), [priya, rohan, fatima].map(({ id }) => f.roomFor(id)).sort());
    for (const { event } of invalidations) assert.deepEqual(event, { type: "profile-invalidated", revision: 5 });

    const other = await f.chat(rohan.id, "Analyze my D9 chart");
    assert.equal(chartOf(other).birth.tob, f.profile().tob);
    const arabic = await f.chat(fatima.id, "Analyze my D9 chart");
    assert.equal(chartOf(arabic), undefined);
    assert.match(arabic.text, /does not offer Vedic/);
    assert.equal((await f.privateChart(priya.id, "outsider")).status, 403);
    assert.equal((await f.editPrivateChart(priya.id, { tob: null }, "outsider")).status, 403);
    const outside = await (await f.getBirthProfile("outsider")).json();
    assert.equal(outside.profile, null);
    const cleared = await f.editPrivateChart(priya.id, { tob: null, expectedRevision: 5 });
    assert.equal(cleared.status, 200);
    assert.deepEqual(await (await f.privateChart(rohan.id)).json(), { chart: null, revision: 6 });
    assert.doesNotMatch(JSON.stringify(f.calls), /Prayagraj|2000-02-16|14:30|15:00/iu);
  });
});

test("multilingual intake moves only authorized fields between rooms, and an edit invalidates a pending draft", async () => {
  await offline(async () => {
    const f = await setup({ profile: undefined });
    assert.match((await f.chat(fatima.id, "मेरी कुंडली देखिए")).text, /गणना की सुविधा नहीं/u);
    assert.match((await f.chat(fatima.id, "मैं अपने जन्म विवरण दे सकता हूँ")).text, /जन्म तिथि/u);
    await f.chat(fatima.id, "१६ फरवरी २०००");
    assert.equal(f.profile().dob, "2000-02-16");
    assert.equal(f.profile().consultant_consent, 1);
    assert.match((await f.chat(priya.id, "Meri kundali samjhao")).text, /sahi samay|exact birth time/iu);
    await f.chat(priya.id, "Save my primary concern is fictional exam stress");
    assert.equal(f.profile().concern, "fictional exam stress");
    // The edit in Priya's room changed the revision captured by Fatima's pending draft.
    const old = await f.chat(fatima.id, "11.29 AM, Prayagraj");
    assert.match(old.text, /birth details form|जन्म विवरण फ़ॉर्म/iu);
    assert.equal(f.profile().tob, null);
    const received = await f.chat(priya.id, "11.29 AM, Allahabad");
    assert.equal(chartOf(received).birth.pob, "Prayagraj");
    await f.chat(rohan.id, "What do houses mean in traditional astrology?");
    assert.doesNotMatch(JSON.stringify(f.calls), /fictional exam stress|2000-02-16|11[:.]29|Prayagraj/iu);
    assert.doesNotMatch(JSON.stringify(f.history), /"\[private\]"/u);
  });
});

test("revocation blocks new consultant use, and third-party disclosures close pending intake", async () => {
  await offline(async () => {
    const f = await setup({ profile: { ...profile, tob: null } });
    await f.chat(priya.id, "Analyze my D9 chart");
    const thirdParty = await f.chat(priya.id, "These details are for my sister.");
    assert.match(thirdParty.text, /your own/);
    await f.chat(priya.id, "11.29 AM, Prayagraj");
    assert.equal(f.profile().tob, null);
    await f.chat(priya.id, "Analyze my D9 chart");
    const revoke = await f.putBirthProfile({ shareWithConsultants: false, expectedRevision: 4 });
    assert.equal(revoke.status, 200);
    const privateReply = await f.chat(priya.id, "11.29 AM, Prayagraj");
    assert.match(privateReply.text, /choose whether eligible consultants/);
    assert.equal(f.profile().tob, null);
    assert.deepEqual(await (await f.privateChart(priya.id)).json(), { chart: null, revision: 5 });
    assert.equal((await f.putBirthProfile({ shareWithConsultants: true, expectedRevision: 5 })).status, 200);
    await f.chat(priya.id, "11.29 AM, Prayagraj");
    assert.equal(f.profile().tob, null, "re-enable does not reopen the old draft");
  });
});

test("a failed Supabase mirror retries from the canonical row with no lost clears or stale replay", async () => {
  await offline(async (advance) => {
    const f = await setup({ serviceMirror: true, profile: undefined });
    const disabledNetwork = globalThis.fetch;
    const mirrored = [];
    let projection;
    let failNext = false;
    globalThis.fetch = async (url, request) => {
      const target = new URL(url);
      assert.equal(target.origin, "https://phase9c-auth.invalid");
      if (target.pathname === "/rest/v1/BirthProfile") {
        assert.equal(target.searchParams.get("userId"), "eq." + owner);
        return Response.json([{ d1Revision: null, fullName: "Synthetic", dateOfBirth: profile.dob,
          timeOfBirth: profile.tob, placeOfBirth: profile.pob, latitude: profile.latitude,
          longitude: profile.longitude, timezone: profile.timezone }]);
      }
      assert.equal(target.pathname, "/rest/v1/rpc/mirror_chat_birth_profile");
      const payload = JSON.parse(request.body);
      assert.equal(payload.p_user_id, owner);
      mirrored.push(payload.p_revision);
      if (failNext) {
        failNext = false;
        return new Response(null, { status: 503 });
      }
      if (!projection || payload.p_revision > projection.p_revision) projection = payload;
      return Response.json(true);
    };
    try {
      const imported = await (await f.getBirthProfile()).json();
      assert.equal(imported.revision, 1);
      assert.equal(imported.profile.tob, "11:29");
      await f.drain();
      assert.equal(f.profile().mirrored_revision, 1);
      failNext = true;
      assert.equal((await f.putBirthProfile({ tob: null, expectedRevision: 1 })).status, 200);
      await f.drain();
      assert.equal(f.profile().mirrored_revision, 1);
      advance();
      await f.refreshAuth();
      f.retryMirror();
      await f.drain();
      assert.equal(projection.p_fields.tob, null);
      assert.equal(projection.p_revision, 2);
      assert.deepEqual(mirrored, [1, 2, 2]);
      assert.equal((await (await f.getBirthProfile()).json()).profile.tob, null);
    } finally {
      globalThis.fetch = disabledNetwork;
    }
  });
});

test("an incomplete overlapping legacy profile is quarantined until a full baseline is claimed", async () => {
  await offline(async () => {
    const f = await setup({ serviceMirror: true, profile: {
      dob: profile.dob, tob: null, pob: null, revision: 0, mirror_reconciled: 0, mirrored_revision: -1,
    } });
    const disabledNetwork = globalThis.fetch;
    const writes = [];
    const legacy = { d1Revision: null, fullName: "Synthetic", dateOfBirth: profile.dob,
      timeOfBirth: "11:29:00", placeOfBirth: profile.pob, timezone: profile.timezone };
    globalThis.fetch = async (input, request) => {
      const url = new URL(input);
      if (url.pathname === "/rest/v1/BirthProfile") return Response.json([legacy]);
      assert.equal(url.pathname, "/rest/v1/rpc/mirror_chat_birth_profile");
      const payload = JSON.parse(request.body);
      writes.push(payload);
      if (writes.length === 1) {
        assert.match(payload.p_fields.tob, /^11:29(?::00)?$/u);
        assert.equal(payload.p_fields.pob, profile.pob);
        legacy.d1Revision = payload.p_revision;
        // The server committed the claim, but the Worker lost the response.
        return new Response(null, { status: 503 });
      }
      return Response.json(true);
    };
    try {
      await mirrorProfile(f.env, owner);
      f.retryMirror();
      await f.drain();
      assert.deepEqual(writes, []);
      assert.equal((await f.getBirthProfile()).status, 503);
      assert.equal(f.profile().mirror_reconciled, 0);
      f.retryMirror();
      await f.drain();
      assert.equal(writes.length, 1);
      const ready = await (await f.getBirthProfile()).json();
      assert.equal(ready.profile.pob, profile.pob);
      assert.equal(f.profile().mirror_reconciled, 1);
      assert.equal(writes.length, 1, "the committed handoff is recovered without a second write");
      assert.equal((await f.putBirthProfile({ tob: null, expectedRevision: 0 })).status, 409);
      assert.equal((await f.putBirthProfile({ tob: null, expectedRevision: ready.revision })).status, 200);
      await f.drain();
      assert.equal(writes.length, 2);
      assert.equal(writes[1].p_fields.tob, null);
      assert.equal(writes[1].p_fields.pob, profile.pob);
    } finally {
      globalThis.fetch = disabledNetwork;
    }
  });
});

test("divergent legacy edits remain quarantined across authenticated writes and scheduled retries", async () => {
  await offline(async () => {
    const f = await setup({ serviceMirror: true, profile: {
      dob: profile.dob, tob: "17:10", pob: "Old city", revision: 8, mirror_reconciled: 0,
    } });
    const disabledNetwork = globalThis.fetch;
    globalThis.fetch = async (input) => {
      assert.equal(new URL(input).pathname, "/rest/v1/BirthProfile");
      return Response.json([{ d1Revision: null, dateOfBirth: profile.dob, timeOfBirth: profile.tob, placeOfBirth: profile.pob }]);
    };
    try {
      assert.equal((await f.putBirthProfile({ tob: null, expectedRevision: 8 })).status, 503);
      await mirrorProfile(f.env, owner);
      f.retryMirror();
      await f.drain();
      assert.equal(f.profile().tob, "17:10");
      assert.equal(f.profile().pob, "Old city");
      assert.equal(f.profile().mirror_reconciled, 0);
    } finally {
      globalThis.fetch = disabledNetwork;
    }
  });
});
