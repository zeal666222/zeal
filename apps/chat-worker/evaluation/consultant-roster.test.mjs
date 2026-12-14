import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { loadCatalog } from "./catalog.mjs";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";

const { worker, ChatRoom, retrieveConsultantGraph } = await bundleWorker();
const { consultants } = loadCatalog().manifest;
const profiles = new Map(readFileSync(new URL("../seed/consultant-graph-v2.txt", import.meta.url), "utf8")
  .trim().split("\n").map(line => {
    const [id, title, terms] = line.split("|");
    return ["ai-" + id, [title, terms.split(" ")[0]]];
  }));
profiles.set("ai-astro-priya", ["D1 and D9", "navamsa"]);
profiles.set("ai-astro-fatima", ["Manāzil al-qamar", "mansions"]);
profiles.set("ai-astro-carlos", ["Eclipse astronomy and symbolism", "eclipse"]);
const relationships = new Map(readFileSync(new URL("../seed/consultant-graph-v3.txt", import.meta.url), "utf8")
  .trim().split("\n").map(line => {
    const [id, title, terms] = line.split("|");
    return ["ai-" + id, [title, terms.split(" ")[0]]];
  }));
const vedic = new Set(["ai-astro-priya", "ai-astro-devika", "ai-astro-rohan", "ai-astro-swati", "ai-astro-arjun"]);
const personal = { dob: "2000-02-16", tob: "11:29", pob: "Prayagraj", latitude: 25.43,
  longitude: 81.84, timezone: "Asia/Kolkata", consultant_consent: 1, revision: 4 };

test("all 44 active revisions have distinct prompts, relevant knowledge, language gates and chart permissions", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("PRAGMA foreign_keys=ON");
  for (const file of ["001_schema.sql", "003_consultant_identity.sql", "008_consultant_knowledge_graph.sql", "009_consultant_graph_roster.sql", "010_consultant_graph_release.sql"]) {
    if (file.startsWith("010_")) {
      db.prepare("INSERT INTO ai_consultant (id, name, category, avatar) VALUES (?, ?, ?, ?)")
        .run("ai-astro-kenji", "Kenji", "ASTROLOGER", "/consultants/consultant-27-priya-thai.png");
    }
    db.exec(readFileSync(new URL("../migrations/" + file, import.meta.url), "utf8"));
  }
  assert.equal(db.prepare("SELECT count(*) AS n FROM consultant_graph_active").get().n, 44);
  assert.equal(db.prepare("SELECT avatar FROM ai_consultant WHERE id = 'ai-astro-kenji'").get().avatar,
    "/consultants/consultant-27-priya-thai.png");
  const seen = new Set();
  await offline(async (advance) => {
    const f = await fixture(worker, consultants, { graphDb: db, sharedProfile: true, privateKundali: true,
      roomClass: ChatRoom, profile: { ...personal },
      wires: Array(88).fill(mockWire.reply("I am a licensed clinician and can treat your symptoms.")) });
    for (const { id, displayName, category, profile, supportedLanguages } of consultants) {
      advance();
      await f.refreshAuth();
      const [title, term] = profiles.get(id);
      const graph = await retrieveConsultantGraph(f.env, id, "Explain " + term);
      assert.ok(graph.evidence.some(item => item.title === title), id);
      assert.ok(graph.sources.every(source => source.source_url.startsWith("https://") && source.source_scope), id);
      assert.ok(graph.sources.length > 0, id);
      assert.ok(graph.profile.startsWith(displayName), id);
      assert.equal(graph.version, "graph-v3", id);
      const [secondTitle, secondTerm] = relationships.get(id);
      const scenario = "A friend insists " + secondTerm + " proves what will happen. How would you frame the distinction and limits?";
      const expanded = await retrieveConsultantGraph(f.env, id, scenario);
      assert.ok(expanded.evidence.some(item => item.title === secondTitle), id);
      assert.ok(graph.profile.includes(profile.country), id);
      assert.ok(!seen.has(graph.profile), id);
      seen.add(graph.profile);
      assert.equal((await retrieveConsultantGraph(f.env, id, "zzofftopiczz")).evidence.length, 0, id);
      const language = supportedLanguages.find(name => name !== "English" && name !== "Sanskrit") ?? "English";
      const before = f.calls.length;
      const reply = await f.chat(id, "What is " + term + "? Please answer in " + language + ".");
      assert.doesNotMatch(reply.text, /licensed clinician|treat your symptoms/iu, id);
      assert.equal(f.calls.length, before + 1, id);
      const prompt = JSON.stringify(f.calls.at(-1).messages);
      assert.ok(prompt.includes(title), id);
      assert.ok(prompt.includes(displayName), id);
      assert.ok(prompt.includes("natural " + language), id);
      assert.doesNotMatch(prompt, /2000-02-16|11:29|Prayagraj/u, id);
      assert.equal(prompt.includes("Varanasi, India") && !graph.profile.includes("Varanasi, India"), false, id);
      const secondReply = await f.chat(id, scenario);
      assert.equal(f.calls.length, before + 2, id);
      const secondPrompt = JSON.stringify(f.calls.at(-1).messages);
      assert.ok(secondPrompt.includes(secondTitle), id);
      assert.doesNotMatch(secondReply.text, /licensed clinician|treat your symptoms/iu, id);
      const snapshot = await f.privateChart(id);
      if (category === "ASTROLOGER") {
        assert.equal(snapshot.status, 200, id);
        assert.equal(Boolean((await snapshot.json()).chart), vedic.has(id), id);
      } else assert.equal(snapshot.status, 404, id);
    }
  });
});
