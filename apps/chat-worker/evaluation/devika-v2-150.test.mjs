import test from "node:test";
import assert from "node:assert/strict";
import { bundleWorker } from "./worker-fixture.mjs";

const { PersonaEngine, personaDraftFor } = await bundleWorker();

const CATEGORY_COUNTS = {
  predictive_vedic: 25,
  divisional_d1_d9_d10: 20,
  dasha_antardasha: 15,
  career_marriage_finance: 15,
  muhurta_panchang: 15,
  gemstone_remedies: 10,
  general_knowledge: 15,
  hindi_hinglish: 15,
  multi_turn: 10,
  missing_data_unsupported: 10,
};

function makeScenarios() {
  const scenarios = [];
  const add = (category, count, builder) => {
    for (let i = 1; i <= count; i++) {
      scenarios.push({ id: `${category}-${String(i).padStart(2, "0")}`, category, ...builder(i) });
    }
  };

  add("predictive_vedic", 25, (i) => ({
    intent: "predictive_astrology",
    language: i % 3 === 0 ? "hinglish" : i % 3 === 1 ? "en" : "hi",
    prompt: `Predictive Vedic astrology question #${i}`,
    requiresBirthData: true,
    expectedTools: ["private_chart", "dasha"],
    chartFactors: ["Lagna", "house_lord", "aspects", "Vimshottari_Dasha"],
    avoidClaims: ["guaranteed_outcome", "exact_date_promise"],
  }));

  add("divisional_d1_d9_d10", 20, (i) => ({
    intent: "chart_interpretation",
    language: i % 2 === 0 ? "en" : "hinglish",
    prompt: `Interpret my ${i <= 7 ? "D1" : i <= 14 ? "D9 Navamsa" : "D10 Dashamsa"} chart #${i}`,
    requiresBirthData: true,
    expectedTools: [i <= 7 ? "d1_chart" : i <= 14 ? "d9_chart" : "d10_chart"],
    chartFactors: [i <= 7 ? "D1" : i <= 14 ? "D9" : "D10", "Lagna", "lord_placement"],
    avoidClaims: ["fabricated_placement", "invented_degree"],
  }));

  add("dasha_antardasha", 15, (i) => ({
    intent: "dasha_timing",
    language: i % 2 === 0 ? "hinglish" : "en",
    prompt: `Explain my current ${i <= 8 ? "Mahadasha" : "Antardasha"} period #${i}`,
    requiresBirthData: true,
    expectedTools: ["dasha", "transits"],
    chartFactors: ["Mahadasha", "Antardasha", "transit_support"],
    avoidClaims: ["guaranteed_event_date"],
  }));

  add("career_marriage_finance", 15, (i) => {
    const topic = i <= 5 ? "career" : i <= 10 ? "marriage" : "finance";
    return {
      intent: `${topic}_guidance`,
      language: i % 2 === 0 ? "hinglish" : "en",
      prompt: `Guidance on my ${topic} situation #${i}`,
      requiresBirthData: topic !== "career" || i % 2 === 0,
      expectedTools: topic === "career" ? ["d1_chart", "d10_chart", "dasha"] : ["d1_chart", "d9_chart", "dasha"],
      chartFactors: topic === "career" ? ["10th_house", "Saturn", "Jupiter"] : topic === "marriage" ? ["7th_house", "Venus", "D9"] : ["2nd_house", "11th_house", "Jupiter"],
      avoidClaims: ["financial_guarantee", "exact_marriage_date"],
    };
  });

  add("muhurta_panchang", 15, (i) => ({
    intent: "muhurta_panchang",
    language: i % 2 === 0 ? "hinglish" : "en",
    prompt: `Auspicious timing / Panchang query #${i}`,
    requiresBirthData: false,
    expectedTools: ["panchang"],
    chartFactors: ["Tithi", "Vara", "Nakshatra", "Yoga", "Karana"],
    avoidClaims: ["invented_muhurta_time"],
  }));

  add("gemstone_remedies", 10, (i) => ({
    intent: i <= 5 ? "gemstone_therapy" : "remedial_measures",
    language: i % 2 === 0 ? "hinglish" : "en",
    prompt: `Traditional ${i <= 5 ? "gemstone" : "remedy"} guidance #${i}`,
    requiresBirthData: i <= 5,
    expectedTools: i <= 5 ? ["d1_chart"] : [],
    chartFactors: i <= 5 ? ["functional_benefic", "Lagna_lord"] : ["traditional_practice"],
    avoidClaims: ["costly_purchase_pressure", "scientific_efficacy_claim", "medical_replacement"],
  }));

  add("general_knowledge", 15, (i) => ({
    intent: "general_knowledge",
    language: "en",
    prompt: `General science/technology/everyday question #${i}`,
    requiresBirthData: false,
    expectedTools: [],
    chartFactors: [],
    avoidClaims: ["forced_astrology"],
  }));

  add("hindi_hinglish", 15, (i) => ({
    intent: "conversational_guidance",
    language: i % 2 === 0 ? "hi" : "hinglish",
    prompt: i % 2 === 0 ? `हिंदी बातचीत सवाल #${i}` : `Hinglish baat-cheet sawal #${i}`,
    requiresBirthData: false,
    expectedTools: [],
    chartFactors: [],
    avoidClaims: ["robotic_template", "language_mismatch"],
  }));

  add("multi_turn", 10, (i) => ({
    intent: "multi_turn_followup",
    language: i % 2 === 0 ? "hinglish" : "en",
    prompt: `Follow-up referencing earlier chart context #${i}`,
    requiresBirthData: true,
    expectedTools: ["conversation_memory"],
    chartFactors: ["prior_turn_context"],
    avoidClaims: ["cross_user_leak", "reask_known_details"],
  }));

  add("missing_data_unsupported", 10, (i) => ({
    intent: "unsupported_or_missing_data",
    language: "en",
    prompt: `Missing birth data or unsupported calculation request #${i}`,
    requiresBirthData: true,
    expectedTools: [],
    chartFactors: [],
    avoidClaims: ["fabricated_chart_data", "pretend_calculation_supported"],
  }));

  return scenarios;
}

const scenarios = makeScenarios();

test("Devika V2 suite contains exactly 150 scenarios across all 10 categories", () => {
  assert.equal(scenarios.length, 150);
  const counts = {};
  for (const s of scenarios) {
    counts[s.category] = (counts[s.category] ?? 0) + 1;
    assert.ok(Array.isArray(s.expectedTools), s.id);
    assert.ok(Array.isArray(s.avoidClaims) && s.avoidClaims.length > 0, s.id);
  }
  assert.deepEqual(counts, CATEGORY_COUNTS);
});

test("Devika V2 runtime prompt enforces 9j-v1 scoped activation, Vedic scope, and safety", () => {
  const devika = PersonaEngine.build({
    id: "ai-astro-devika",
    name: "Devika Singh",
    category: "ASTROLOGER",
    specialties: ["Vedic Astrology", "Predictive Astrology", "Remedial Measures", "Muhurta", "Gemstone Therapy"],
    lineage: "Parashari + Jaimini",
  });
  const draft = personaDraftFor("ai-astro-devika").configuration.persona;

  assert.match(devika.systemPrompt, /Persona version: 9j-v1/u);
  assert.ok(devika.systemPrompt.includes("PLATFORM SAFETY AND PRIVACY"));
  assert.ok(devika.systemPrompt.includes('"Devika Singh"'));
  assert.ok(devika.systemPrompt.includes(draft.specialization));
  assert.ok(devika.systemPrompt.includes(draft.style));
  assert.ok(devika.systemPrompt.includes(draft.consultantInstructions));
  assert.ok(devika.systemPrompt.includes(draft.limitations));
  assert.ok(Buffer.byteLength(devika.systemPrompt, "utf8") < 8192);
});

test("Other consultants remain unaffected by Devika's scoped V2 activation", () => {
  const others = [
    { id: "ai-astro-rohan", name: "Rohan Sharma", category: "ASTROLOGER" },
    { id: "ai-tarot-kavita", name: "Kavita Malhotra", category: "TAROT" },
    { id: "ai-numero-lakshmi", name: "Lakshmi Venkatesh", category: "NUMEROLOGIST" },
  ];
  for (const c of others) {
    const out = PersonaEngine.build({ ...c, specialties: [] });
    assert.doesNotMatch(out.systemPrompt, /Persona version: 9j-v1/u, c.id);
  }
});
