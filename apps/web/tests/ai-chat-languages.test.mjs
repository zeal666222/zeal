// POLICY-1 (approved 2026-12-24): AI consultant profiles advertise Hinglish, which every room supports on request,
// without changing the catalogue languages the chat engines use to choose a default reply language.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { advertisedAiLanguages, PLATFORM_AI_LANGUAGE_NOTE } from "../lib/ai/chat-languages.ts";

test("Hinglish is added after the consultant's own languages, once", () => {
  assert.deepEqual(advertisedAiLanguages(["English", "German"]), ["English", "German", "Hinglish"]);
  assert.deepEqual(advertisedAiLanguages(["English", "Hindi", "Hinglish"]), ["English", "Hindi", "Hinglish"]);
  assert.deepEqual(advertisedAiLanguages(["English", "hinglish"]), ["English", "hinglish"]);
  assert.deepEqual(advertisedAiLanguages(null), ["English", "Hinglish"]);
  assert.deepEqual(advertisedAiLanguages([" ", "Arabic "]), ["Arabic", "Hinglish"]);
  assert.match(PLATFORM_AI_LANGUAGE_NOTE, /Every Zeal AI consultant also replies in Hinglish on request\./);
});

test("the AI consultant profile page shows the advertised languages", () => {
  const page = readFileSync(new URL("../app/ai-astrologers/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /advertisedAiLanguages\(ai\.languages\)\.map/);
  assert.match(page, /PLATFORM_AI_LANGUAGE_NOTE/);
});
