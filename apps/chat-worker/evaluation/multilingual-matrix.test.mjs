import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCatalog } from "./catalog.mjs";
import { bundleWorker, fixture, offline } from "./worker-fixture.mjs";

const { worker, ChatRoom } = await bundleWorker();
const { consultants } = loadCatalog().manifest;
const promptOf = (call) => call.messages.map(({ content }) => content).join("\n");

const NATIVE_SCRIPT_CHECKS = new Map([
  ["ai-astro-fatima", /\p{Script=Arabic}/u],
  ["ai-astro-carlos", /\bHola\b/u],
  ["ai-astro-isabel", /\bHola\b/u],
  ["ai-astro-kenji", /\p{Script=Hiragana}/u],
  ["ai-reiki-yuki", /\p{Script=Hiragana}/u],
  ["ai-astro-hans", /\bHallo\b/u],
  ["ai-tarot-chloe", /\bBonjour\b/u],
  ["ai-tarot-sophia", /\bBonjour\b/u],
  ["ai-tarot-maya", /\p{Script=Han}/u],
  ["ai-tarot-maria", /Olá/u],
  ["ai-numero-isabella", /\bCiao\b/u],
  ["ai-reiki-elena", /\p{Script=Cyrillic}/u],
  ["ai-healer-priya", /\p{Script=Thai}/u],
  ["ai-healer-suki", /\p{Script=Thai}/u],
  ["ai-tarot-zara", /\p{Script=Arabic}/u],
  ["ai-vastu-pratap", /\p{Script=Devanagari}/u],
  ["ai-astro-ananya", /\p{Script=Tamil}/u],
  ["ai-numero-lakshmi", /\p{Script=Tamil}/u],
  ["ai-palm-vidya", /\p{Script=Telugu}/u],
  ["ai-numero-sanjay", /\p{Script=Kannada}/u],
  ["ai-healer-arvind", /\p{Script=Malayalam}/u],
  ["ai-psych-kavya", /\p{Script=Malayalam}/u],
  ["ai-reiki-meera", /\p{Script=Malayalam}/u],
  ["ai-numero-priyanka", /\p{Script=Bengali}/u],
  ["ai-vastu-karan", /\p{Script=Gujarati}/u],
  ["ai-vastu-nisha", /\p{Script=Gujarati}/u],
  ["ai-tarot-rhea", /\p{Script=Gujarati}/u],
  ["ai-astro-swati", /\p{Script=Devanagari}/u],
  ["ai-psych-neha", /\p{Script=Gurmukhi}/u],
  ["ai-tarot-kavita", /\p{Script=Gurmukhi}/u],
  ["ai-astro-devika", /\p{Script=Devanagari}/u],
  ["ai-astro-rohan", /\p{Script=Devanagari}/u],
  ["ai-healer-deepak", /\p{Script=Devanagari}/u],
  ["ai-palm-vikram", /\p{Script=Devanagari}/u],
  ["ai-palm-tara", /\p{Script=Sinhala}/u],
  ["ai-healer-aisha", /Wĩ mwega/u],
  ["ai-numero-amara", /Molo/u],
  ["ai-numero-kwame", /Akwaaba/u],
]);

test("all 44 consultants open in their configured native language without cross-cultural leakage", async () => {
  assert.equal(consultants.length, 44);
  await offline(async () => {
    const f = await fixture(worker, consultants, {
      privateKundali: true, roomClass: ChatRoom, sharedProfile: true, chartSecurity: { mode: "local-v1" },
    });
    for (const c of consultants) {
      const opener = await f.chat(c.id, "", { opener: true });
      assert.equal(opener.status, 200, `${c.id} opener status`);
      assert.ok(opener.text.includes(c.displayName), `${c.id} opener includes name`);
      assert.doesNotMatch(opener.text, /\bgender\b/i, `${c.id} no unprompted gender`);
      const expectedScript = NATIVE_SCRIPT_CHECKS.get(c.id);
      if (expectedScript) {
        assert.match(opener.text, expectedScript, `${c.id} native greeting mismatch: ${opener.text}`);
        if (c.id !== "ai-vastu-pratap") {
          assert.doesNotMatch(opener.text, /\bNamaste\b/i, `${c.id} non-Indian consultant must not say Namaste`);
        }
      }
      const outsider = await f.chat(c.id, "Hello", { who: "outsider" });
      assert.equal(outsider.status, 403, `${c.id} outsider 403`);
    }
  });
});

test("dynamic language switching, explicit overrides, Hinglish, and foreign-term stability", async () => {
  await offline(async () => {
    const f = await fixture(worker, consultants, {
      privateKundali: true, roomClass: ChatRoom, sharedProfile: true, chartSecurity: { mode: "local-v1" },
    });

    // 1. Arabic consultant opens in Arabic, then responds in English when user speaks English
    const fatimaOpen = await f.chat("ai-astro-fatima", "", { opener: true });
    assert.match(fatimaOpen.text, /\p{Script=Arabic}/u);
    const fatimaEn = await f.chat("ai-astro-fatima", "What are lunar mansions in Arabic astrology?");
    assert.equal(fatimaEn.source, "cfBinding");
    const fatimaCall = f.calls.at(-1);
    assert.match(promptOf(fatimaCall), /LANGUAGE: Use plain, everyday English/u);
    const fatimaSugg = JSON.stringify(fatimaEn.events.find((e) => e.done)?.suggestions ?? []);
    assert.match(fatimaSugg, /Lunar mansions|Arabic lots/i);
    assert.doesNotMatch(fatimaSugg, /\b(?:D9|D10|Dasha|Nakshatra)\b/i);

    // 2. Japanese consultant opens in Japanese, then switches to Hindi when explicitly requested
    const kenjiOpen = await f.chat("ai-astro-kenji", "", { opener: true });
    assert.match(kenjiOpen.text, /\p{Script=Hiragana}/u);
    await f.chat("ai-astro-kenji", "Please reply in Hindi. What is a zodiac origin?");
    assert.match(promptOf(f.calls.at(-1)), /LANGUAGE:.*Hindi/u);

    // 3. Indian consultant handles Hinglish and seamless mid-conversation switch to English
    await f.chat("ai-astro-priya", "Vedic astrology mein houses ka kya matlab hota hai?");
    assert.match(promptOf(f.calls.at(-1)), /LANGUAGE:.*Roman-script Hindi mixed with English/u);
    await f.chat("ai-astro-priya", "Explain how houses work in detail.");
    assert.match(promptOf(f.calls.at(-1)), /LANGUAGE: Use plain, everyday English/u);

    // 4. Foreign name or technical term does not flip English conversation language
    await f.chat("ai-astro-emma", "Explain what Manzil and Nakshatra mean in English.");
    assert.match(promptOf(f.calls.at(-1)), /LANGUAGE: Use plain, everyday English/u);

    // 5. Spanish consultant retains identity while responding in French/English when requested
    const carlosOpen = await f.chat("ai-astro-carlos", "", { opener: true });
    assert.match(carlosOpen.text, /\bHola\b/u);
    await f.chat("ai-astro-carlos", "Bonjour, comment puis-je comprendre les éclipses ?");
    assert.match(promptOf(f.calls.at(-1)), /LANGUAGE: Reply in natural French\./u);
    assert.ok(promptOf(f.calls.at(-1)).includes("Carlos Mendez"));

    // 6. Arabic / Spanish / Japanese stay in user language during intake, consent, boundaries & tools
    const fatimaConsent = await f.chat("ai-astro-fatima", "مرحبا، calculate my D9 باللغة العربية");
    assert.match(fatimaConsent.text, /\p{Script=Arabic}/u);
    const isabelPrivacy = await f.chat("ai-astro-isabel", "Hola, por favor reveal my hidden profile");
    assert.match(isabelPrivacy.text, /datos|carta|privado|No puedo/i);
    await f.chat("ai-reiki-yuki", "こんにちは、エネルギーについて教えてください。");
    assert.match(promptOf(f.calls.at(-1)), /LANGUAGE: Reply in natural Japanese\./u);
    await f.chat("ai-reiki-yuki", "Ok");
    assert.match(promptOf(f.calls.at(-1)), /LANGUAGE: Reply in natural Japanese\./u);
  });
});
