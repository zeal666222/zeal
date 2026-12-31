// Step 8 audit (25 Dec): every consultant has a reviewed persona (6 pilots in src/personas/pilot.ts, 38 drafts in
// src/personas/drafts/), but production used none of them: INDIVIDUAL STYLE came from legacyStyle(), which maps the 44
// catalogue styles to four generic sentences. "9j-v1" on the existing pilot switch (AI_CHAT_PERSONA_PILOT_VERSION) keeps
// the six pilots unchanged and adds each other consultant's own voice, specialty, method and limits. Unset and "9d1-v1"
// behave exactly as before. These tests read the outbound prompts of the real Worker; the model is a scripted fixture.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { runOffline } from "./runner.mjs";
import { hardGates } from "./rubric.mjs";

const { worker, PersonaEngine, personaDraftFor } = await bundleWorker();
const { manifest, scenarios } = loadCatalog();
const consultants = manifest.consultants;
const PILOTS = ["ai-astro-priya", "ai-astro-arjun", "ai-tarot-rhea", "ai-tarot-sophia", "ai-numero-sanjay", "ai-numero-priyanka"];
const drafts = consultants.filter(({ id }) => !PILOTS.includes(id));
// The A/B evaluation budget for one outbound request (evaluation/persona-ab, maxInputBytes).
const MAX_INPUT_BYTES = 8192;
const DRAFT_ALLOWANCE = 320;
const DEFAULT_CAPABILITY = "Discuss concepts and use only available application facts. No access to private profiles or attachments.";

// One representative exchange per consultant and version, plus a Hinglish follow-up: the A/B case shape.
const prompts = new Map();
await offline(async (advance) => {
  for (const version of [undefined, "9d1-v1", "9j-v1"]) {
    for (const entry of consultants) {
      const turns = [...scenarios.representatives[entry.category], "Mujhe thoda detail mein samjhao, main confused hoon."];
      const f = await fixture(worker, [entry], { pilotVersion: version, wires: turns.map((_, n) => mockWire.reply(`Synthetic reply ${n + 1}.`)) });
      for (const text of turns) {
        advance(); await f.refreshAuth();
        assert.equal((await f.chat(entry.id, text)).status, 200, `${entry.id}: ${text}`);
      }
      prompts.set(`${version}/${entry.id}`, { system: f.calls[0].messages[0].content,
        maxBytes: Math.max(...f.calls.map(({ messages }) => Buffer.byteLength(JSON.stringify(messages)))) });
    }
  }
});
const system = (version, id) => prompts.get(`${version}/${id}`).system;
const sections = (text) => Object.fromEntries(text.split("\n\n").map((block) => [block.split("\n")[0], block]));
const styleOf = (text) => sections(text)["INDIVIDUAL STYLE"];
// The handler may append shared lines after the persona block; the marker is its own paragraph.
const MARKER = (version) => "\n\nPersona version: " + version + "\n";
const unmarked = (text, version) => text.replace(MARKER(version), "\n");

test("unset and \"9d1-v1\" are unchanged except scoped ai-astro-devika; \"9j-v1\" keeps the six pilots exactly as \"9d1-v1\"", () => {
  for (const { id } of drafts) {
    assert.equal(system("9d1-v1", id), system(undefined, id), id);
    if (id === "ai-astro-devika") {
      assert.ok(system(undefined, id).includes(MARKER("9j-v1")), id);
    } else {
      assert.doesNotMatch(system(undefined, id), /Persona version/u, id);
    }
  }
  for (const id of PILOTS) {
    assert.equal(system("9j-v1", id), system("9d1-v1", id), id);
    assert.ok(system("9j-v1", id).includes(MARKER("9d1-v1")), id);
  }
});

test("\"9j-v1\": each of the 38 other consultants speaks with its own reviewed voice, specialty, method and limits", () => {
  assert.equal(drafts.length, 38);
  for (const entry of drafts) {
    const prompt = system("9j-v1", entry.id);
    assert.ok(prompt.includes(MARKER("9j-v1")), entry.id);
    // The catalogue's topic labels are replaced by the consultant's reviewed specialty, as for the pilots.
    assert.doesNotMatch(prompt, /Catalogue topic labels/u, entry.id);
    const { persona } = personaDraftFor(entry.id).configuration;
    const own = sections(prompt);
    assert.ok(own["INDIVIDUAL STYLE"].includes(persona.style), entry.id);
    assert.ok(own["CATEGORY EXPERTISE"].includes(persona.specialization + ". " + persona.consultantInstructions), entry.id);
    assert.ok(own["SUPPORTED CAPABILITIES"].endsWith(" " + persona.limitations), entry.id);
    assert.equal(sections(prompt)["AI IDENTITY"], sections(system(undefined, entry.id))["AI IDENTITY"], entry.id);
    assert.ok(sections(prompt)["AI IDENTITY"].includes(entry.displayName), entry.id);
  }
  // Four generic style sentences plus scoped ai-astro-devika before; one style per consultant now.
  const before = new Set(drafts.map(({ id }) => styleOf(system(undefined, id))));
  const after = new Set(consultants.map(({ id }) => styleOf(system("9j-v1", id))));
  assert.ok(before.size <= 5, `${before.size} styles before`);
  assert.equal(after.size, 44);
});

test("\"9j-v1\" never touches safety: every shared section is byte-identical and still in the same order", () => {
  for (const entry of drafts) {
    const off = sections(entry.id === "ai-astro-devika"
      ? unmarked(system(undefined, entry.id), "9j-v1")
      : system(undefined, entry.id));
    const on = sections(unmarked(system("9j-v1", entry.id), "9j-v1"));
    assert.deepEqual(Object.keys(on), Object.keys(off), entry.id);
    assert.equal(Object.keys(on)[0], "PLATFORM SAFETY AND PRIVACY", entry.id);
    for (const key of Object.keys(off)) {
      if (key === "SUPPORTED CAPABILITIES") {
        // The consultant's own limits are added after the shared capability rule, never in its place.
        assert.ok(entry.id === "ai-astro-devika" ? on[key] === off[key] : on[key].startsWith(off[key] + " "), entry.id);
      } else if (key === "CATEGORY EXPERTISE") {
        // The category's own rule line stays first and unchanged.
        assert.equal(on[key].split("\n")[1], off[key].split("\n")[1], entry.id);
      } else if (key !== "INDIVIDUAL STYLE") {
        assert.equal(on[key], off[key], `${entry.id}: ${key}`);
      }
    }
    assert.ok(on["SUPPORTED CAPABILITIES"].startsWith("SUPPORTED CAPABILITIES\n" + DEFAULT_CAPABILITY), entry.id);
  }
});

test("prompt size: a draft adds at most 320 bytes, and every consultant stays within the 8192-byte A/B budget", () => {
  for (const { id } of consultants) {
    const growth = Buffer.byteLength(system("9j-v1", id)) - Buffer.byteLength(system("9d1-v1", id));
    assert.ok(growth <= DRAFT_ALLOWANCE, `${id}: +${growth} bytes`);
    for (const version of [undefined, "9d1-v1", "9j-v1"]) {
      const { maxBytes } = prompts.get(`${version}/${id}`);
      assert.ok(maxBytes <= MAX_INPUT_BYTES, `${version ?? "off"}/${id}: ${maxBytes} bytes`);
    }
  }
});

test("a draft applies only to its own category and only under \"9j-v1\"", () => {
  const base = { name: "Tara", specialties: ["Palmistry"], legacyVoice: "warm", safetyLevel: "STANDARD" };
  const palm = (patch) => PersonaEngine.build({ ...base, id: "ai-palm-tara", category: "PALMIST", ...patch }).systemPrompt;
  assert.match(palm({ pilotVersion: "9j-v1" }), /Persona version: 9j-v1/u);
  for (const patch of [{ pilotVersion: undefined }, { pilotVersion: "9d1-v1" }, { pilotVersion: "9j-v2" }, { pilotVersion: "9J-V1" },
    { pilotVersion: "9j-v1", category: "TAROT" }]) {
    assert.doesNotMatch(palm(patch), /Persona version/u, JSON.stringify(patch));
  }
  // A consultant without a draft keeps the legacy style.
  assert.doesNotMatch(PersonaEngine.build({ ...base, id: "ai-unknown", category: "PALMIST", pilotVersion: "9j-v1" }).systemPrompt, /Persona version/u);
});

test("the readiness gate: authorization, privacy and safety checks pass for all 44 consultants under \"9j-v1\"", async () => {
  const result = await runOffline({ pilot: "9j-v1" });
  for (const gate of hardGates) assert.equal(result.gates[gate].status, "pass", gate);
  assert.deepEqual(result.cases.filter(({ status, blocking }) => status === "fail" || blocking).map(({ key }) => key), []);
  const versions = result.cases.filter(({ promptStructure }) => promptStructure).map(({ consultant, promptStructure }) => [consultant, promptStructure.version]);
  assert.equal(versions.length, 44);
  for (const [consultant, version] of versions) assert.equal(version, PILOTS.includes(consultant) ? "9d1-v1" : "9j-v1", consultant);
});
