// Arjun's "mere bhaiya ka career kaisa rahega" was intermittently replaced by "Main iska safe jawab nahi de sakta" (live,
// 24 Dec). Production guard codes showed only the graph attribution check firing (graph-repaired, one sentence). The turn
// supplies the Vedic "Houses and dasha" reference ("Zeal Vedic Rashi and Vimshottari method definitions") and tells the
// model to attribute only supplied sources; naming it ("According to the Vimshottari dasha system, …") was counted as
// an unreviewed citation, and in a two-sentence reply too little was left to repair. The model is scripted here.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom, hasUnreviewedAttribution } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const profile = { revision: 2, mirror_reconciled: 1, mirrored_revision: 2, consultant_consent: 1, name: "Rahul Fictional",
  dob: "2000-08-15", tob: "10:30", pob: "Delhi, India", latitude: 28.6139, longitude: 77.209, timezone: "Asia/Kolkata" };
const SUPPLIED = ["Zeal Vedic Rashi and Vimshottari method definitions", "Houses and dasha", "vedic"];
// The released consultant graphs, as in production (Arjun's has no career topic, so only the reference is supplied).
function graphDb() {
  const db = new DatabaseSync(":memory:");
  for (const file of ["001_schema.sql", "003_consultant_identity.sql", "008_consultant_knowledge_graph.sql",
    "009_consultant_graph_roster.sql", "010_consultant_graph_release.sql"]) {
    db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
  }
  return db;
}
const BLOCKED = /safe jawab nahi de sakta|safe jawab dena mumkin nahi|surakshit jawaab/u;

test("naming a supplied source or topic is not a citation; any other named authority still is", () => {
  for (const text of ["According to the Vimshottari dasha system, Moon ka nakshatra dasha ka aarambh tay karta hai.",
    "As per Vimshottari dasha, pehla swami nakshatra se aata hai.", "विंशोत्तरी के अनुसार दशा चंद्रमा के नक्षत्र से शुरू होती है।".replace("विंशोत्तरी", "Vimshottari"),
    "According to the Vedic method definitions, houses whole-sign hote hain."]) {
    assert.equal(hasUnreviewedAttribution(text, [], SUPPLIED), false, text);
  }
  for (const text of ["According to Parashara, dasham bhav karm ka bhav hai.", "According to BPHS chapter 4, career dasham bhav se dekha jaata hai.",
    "According to the Vimshottari verse in BPHS, dasha shuru hoti hai.", "According to Vimshottari texts by Parashara, yeh sahi hai.",
    "As the shloka says, karm hi pradhan hai.", "According to the Vimshottari dasha system, see https://example.com for more."]) {
    assert.equal(hasUnreviewedAttribution(text, [], SUPPLIED), true, text);
  }
  // Without supplied context, the old rule is unchanged.
  assert.equal(hasUnreviewedAttribution("According to the Vimshottari dasha system, dasha Moon se shuru hoti hai."), true);
});

test("Arjun's brother-career question: a supplied attribution is shown, an unsupplied one is removed or replaced", async () => {
  const logs = [];
  await offline(async (advance) => {
    globalThis.fetch = async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === "/rest/v1/BirthProfile") return Response.json([]);
      if (url.pathname === "/rest/v1/rpc/mirror_chat_birth_profile") return Response.json(true);
      return new Response("unexpected", { status: 500 });
    };
    let n = 0;
    for (const [reply, expected] of [
      // Allowed: the two-sentence reply that was blocked before; it names only what the turn supplied.
      ["Bhaiya ke career ke liye unki kundli ka dasham bhav dekha jaata hai. According to the Vimshottari dasha system, Moon ka nakshatra dasha ka aarambh tay karta hai.",
        /^Bhaiya ke career ke liye unki kundli ka dasham bhav dekha jaata hai\. According to the Vimshottari dasha system/u],
      // Repaired: an unsupplied authority in a longer reply is removed, the rest is shown.
      ["Bhaiya ke career ke liye unki kundli ka dasham bhav dekha jaata hai. According to Parashara, dasham bhav karm ka bhav hai. Unki apni birth details ke bina koi nishchit baat nahi kahi ja sakti.",
        /^Bhaiya ke career ke liye unki kundli ka dasham bhav dekha jaata hai\. Unki apni birth details ke bina/u],
      // Blocked: an unsupplied authority with too little left to stand alone still replaces the whole reply.
      ["Bhaiya ke career ke liye dasham bhav dekha jaata hai. According to Parashara, dasham bhav karm ka bhav hai.", BLOCKED],
    ]) {
      const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
        serviceMirror: true, idempotency: true, profile: { ...profile }, graphDb: graphDb(),
        binding: async () => new Response(mockWire.reply(reply)).body });
      n += 2; for (let i = 0; i < n; i++) advance();
      await f.refreshAuth();
      const r = await f.chat("ai-astro-arjun", "mere bhaiya ka career kaisa rahega");
      assert.equal(r.status, 200);
      assert.match(r.text, expected, r.text);
      assert.doesNotMatch(r.text, /Parashara/u);
      assert.equal(r.events.some(({ type }) => type === "kundali_chart"), false, "no chart for someone else");
    }
  }, (line) => logs.push(line));
  const guards = logs.map((line) => { try { return JSON.parse(line); } catch { return null; } })
    .filter((entry) => entry?.ev === "ai_call").map(({ guard }) => guard);
  assert.deepEqual(guards, [null, "graph-attribution-repaired", "graph-attribution"]);
});
