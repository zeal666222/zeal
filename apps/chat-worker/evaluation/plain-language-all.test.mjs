// Release check for the plain-language change: it lives in the shared prompt rules (the LANGUAGE line and the
// delivery rules), so every one of the 44 consultants must carry it, in each language, with its own distinct system
// prompt. One model-bound turn per consultant, rotating English, Hindi and Hinglish so every category sees each
// language. Production vars (persona pilot off); every model reply is a scripted fixture.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bundleWorker, fixture, mockWire, offline } from "./worker-fixture.mjs";
import { loadCatalog } from "./catalog.mjs";
import { productionVars, productionModel } from "./production-env.mjs";

const { worker, ChatRoom } = await bundleWorker();
const consultants = loadCatalog().manifest.consultants;
const MESSAGES = {
  en: "I have been feeling a bit stuck lately. What would you suggest?",
  hi: "आजकल थोड़ा अटका हुआ महसूस करता हूँ, आप क्या सुझाव देंगे?",
  hinglish: "Aajkal thoda stuck feel kar raha hoon, aap kya suggest karoge?",
};
const LANGUAGE_RULE = {
  en: /LANGUAGE: Use plain, everyday English, not stock phrases\./u,
  hi: /LANGUAGE: Use everyday spoken Hindi in Devanagari, not Sanskritized words/u,
  hinglish: /LANGUAGE: (?:Use everyday Roman-script Hindi mixed with English|Reply in everyday spoken Hindi using Latin letters), not formal words like kripya or charcha\./u,
};
const OLD_REGISTER = /\b(?:kripya|charcha|I'd be happy to)\b|कृपया/iu;

test("all 44 consultants carry the plain-language rule in English, Hindi and Hinglish, each with its own system prompt", async () => {
  assert.equal(consultants.length, 44);
  const langs = Object.keys(MESSAGES);
  const systems = new Map();
  const seen = { en: new Set(), hi: new Set(), hinglish: new Set() };
  // One offline run with the clock moving on for each consultant: separate runs restart the clock at the same instant,
  // and the fixture's provider limit is process state, so it would throttle the later rooms.
  await offline(async (advance) => {
    for (const [index, consultant] of consultants.entries()) {
      const lang = langs[index % langs.length];
      const f = await fixture(worker, consultants, { roomClass: ChatRoom, model: productionModel(), vars: productionVars(),
        binding: async () => new Response(mockWire.reply("SCRIPTED MODEL FIXTURE")).body });
      for (let minute = 0; minute < 3; minute++) advance();
      await f.refreshAuth();
      const reply = await f.chat(consultant.id, MESSAGES[lang]);
      assert.equal(reply.status, 200, consultant.id);
      const call = f.calls[0];
      assert.ok(call, `${consultant.id}: the turn reaches the model (${reply.text.slice(0, 80)})`);
      const prompt = call.messages.map(({ content }) => typeof content === "string" ? content : JSON.stringify(content)).join("\n");
      assert.match(prompt, LANGUAGE_RULE[lang], `${consultant.id} (${lang}): plain-language LANGUAGE rule`);
      assert.match(prompt, /everyday words/u, `${consultant.id} (${lang}): everyday-words delivery rule`);
      assert.doesNotMatch(call.messages[0].content, OLD_REGISTER, `${consultant.id}: no formal register taught in the system prompt`);
      // The persona pilot is off under production vars: no persona version reaches the prompt.
      assert.doesNotMatch(call.messages[0].content, /Persona version:/u, `${consultant.id}: persona pilot stays off`);
      systems.set(consultant.id, call.messages[0].content);
      seen[lang].add(consultant.category);
    }
  });
  assert.equal(systems.size, 44);
  assert.equal(new Set(systems.values()).size, 44, "each consultant keeps a distinct system prompt");
  for (const lang of langs) assert.ok(seen[lang].size >= 4, `${lang} reaches ${seen[lang].size} categories`);
});
