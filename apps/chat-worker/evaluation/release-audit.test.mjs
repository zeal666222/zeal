import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
const { worker, ChatRoom, prepareApprovedChartEvidence, canonicalLegacyBirthDate, canonicalLegacyBirthTime } = await bundleWorker();
const { consultants } = loadCatalog().manifest;
const priya = consultants.find(({ id }) => id === "ai-astro-priya");
const owner = "00000000-0000-4000-8000-000000000001";
const birth = { dob: "2000-02-16", tob: "11:29", pob: "Prayagraj", latitude: 25.43,
  longitude: 81.84, timezone: "Asia/Kolkata", consultant_consent: 1, revision: 4 };

test("catalogue assets resolve and no consultant borrows another consultant's portrait or clinical title", () => {
  const seed = ["ai-consultants.sql", "ai-consultants-missing-7.sql"].map(file =>
    readFileSync(new URL("../seed/" + file, import.meta.url), "utf8")).join("\n");
  const assets = new Set();
  const ids = new Set();
  for (const [, id, name, , avatar] of seed.matchAll(/VALUES \('(ai-[\w-]+)', '([^']+)', '[^']+', (?:(NULL)|'(\/consultants\/[^']+)')/gu)) {
    ids.add(id);
    if (id.startsWith("ai-psych-")) assert.doesNotMatch(name, /^Dr\./u);
    if (avatar) {
      assert.ok(existsSync(new URL("../../web/public" + avatar, import.meta.url)), id);
      assert.ok(!assets.has(avatar), id);
      assets.add(avatar);
    }
  }
  assert.equal(ids.size, 44);
  assert.equal(assets.size, 38);
});

test("legacy parsing distinguishes invalid formats from valid dates, fractional times and dotted clocks", () => {
  assert.equal(canonicalLegacyBirthDate("16/2/2000"), "2000-02-16");
  assert.equal(canonicalLegacyBirthDate("2000-02-30"), undefined);
  assert.equal(canonicalLegacyBirthDate("02/03/2000"), undefined);
  assert.equal(canonicalLegacyBirthTime("23.54"), "23:54");
  assert.equal(canonicalLegacyBirthTime("11.29 AM"), "11:29");
  assert.equal(canonicalLegacyBirthTime("11:29:01.123456"), "11:29:01.123456");
  assert.equal(canonicalLegacyBirthTime("11:29:61"), undefined);
});

test("review preflight matches exact consent and transport, rejects revocation and never calls a provider", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync(new URL("../migrations/011_chart_egress_policy.sql", import.meta.url), "utf8"));
  await offline(async () => {
    const f = await fixture(worker, [priya], { privateKundali: true, sharedProfile: true,
      roomClass: ChatRoom, profile: { ...birth }, chartSecurity: { mode: "local-v1" } });
    const saved = f.env.DB.prepare;
    f.env.DB.prepare = (query) => query.includes("FROM chart_egress_consent c") ? {
      bind: (...values) => ({ first: async () => db.prepare(query).get(...values) ?? null }),
    } : saved(query);
    const scope = { userId: owner, roomId: f.roomFor(priya.id), consultantId: priya.id, consentId: "fictional-approval",
      policyId: "fictional-policy", model: f.env.CF_AI_MODEL, transport: "cfBinding",
      intent: { division: 9, planets: ["Jupiter"], topic: "placement", degrees: true } };
    const now = Date.now();
    assert.equal(await prepareApprovedChartEvidence(f.env, scope), null);
    db.prepare("INSERT INTO chart_egress_approval VALUES (?, ?, 'cfBinding', ?, NULL)").run(scope.policyId, scope.model, now + 10000);
    db.prepare("INSERT INTO chart_egress_consent VALUES (?, ?, ?, ?, ?, 9, ?, ?, ?, NULL)")
      .run(scope.consentId, owner, priya.id, scope.roomId, birth.revision, scope.policyId, now, now + 10000);
    const evidence = await prepareApprovedChartEvidence(f.env, scope);
    assert.equal(evidence.division, 9);
    assert.doesNotMatch(JSON.stringify(evidence), /2000|Prayagraj|11:29|position|fictional-approval/u);
    assert.equal(await prepareApprovedChartEvidence(f.env, { ...scope, transport: "mock" }), null);
    assert.equal(await prepareApprovedChartEvidence(f.env, { ...scope, intent: { ...scope.intent, division: 1 } }), null);
    assert.equal(await prepareApprovedChartEvidence(f.env, { ...scope, userId: "other-user" }), null);
    db.prepare("UPDATE chart_egress_approval SET expires_at = ?").run(now);
    assert.equal(await prepareApprovedChartEvidence(f.env, scope), null);
    db.prepare("UPDATE chart_egress_approval SET expires_at = ?").run(now + 10000);
    db.prepare("UPDATE chart_egress_consent SET revoked_at = ?").run(now);
    assert.equal(await prepareApprovedChartEvidence(f.env, scope), null);
    const reply = await f.chat(priya.id, "What does my Jupiter placement in D9 mean?");
    assert.match(reply.text, /Calculated placements/u);
    assert.match(reply.text, /Traditional Jyotish interpretation/u);
    assert.equal(reply.source, "local");
    assert.equal(f.calls.length, 0);
    db.exec("UPDATE chart_egress_consent SET revoked_at = NULL");
    assert.equal((await f.putBirthProfile({ tob: "14:22", expectedRevision: 4 })).status, 200);
    assert.equal(await prepareApprovedChartEvidence(f.env, scope), null);
  });
});
