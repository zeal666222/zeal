// Customer onboarding saves birth details through the canonical Worker profile (/api/profile/birth). Personalised
// AI use is disclosed on the page and authorized by submitting it: there is no separate checkbox and no in-chat
// consent question. The Kundali Edit form keeps the explicit switch, which only records a refusal when unticked.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const page = readFileSync(join(__dirname, "../app/onboarding/page.tsx"), "utf8");
const modal = readFileSync(join(__dirname, "../components/chat/BirthIntakeModal.tsx"), "utf8");

test("onboarding discloses personalised AI use and has no separate consent checkbox", () => {
  assert.match(page, /Zeal's AI consultants use these saved birth details privately to personalise your readings\./);
  assert.match(page, /your birth date, time and place are not sent to outside AI services/);
  assert.match(page, /By selecting Begin Your Journey, you allow Zeal&apos;s AI consultants to use your saved birth details privately/);
  assert.doesNotMatch(page, /setShareWithConsultants|type="checkbox" checked=\{shareWithConsultants\}/);
});

test("submitting onboarding records the authorization through the canonical profile, with revision checks", () => {
  assert.match(page, /shareWithConsultants: true,/);
  assert.match(page, /fetch\("\/api\/profile\/birth", \{\s*method: "PUT"/);
  assert.match(page, /expectedRevision: profileRevision\.current/);
});

const card = readFileSync(join(__dirname, "../components/chat/ProfileAuthorizationCard.tsx"), "utf8");
const chat = readFileSync(join(__dirname, "../components/session/ChatInterface.tsx"), "utf8");

test("Kundali Edit neither authorizes nor refuses on an untouched box for a legacy profile", () => {
  assert.match(modal, /useState\(existingProfile\?\.shareWithConsultants === true\)/);
  assert.match(modal, /\.\.\.\(privateKundali && \(shareWithConsultants \|\| existingProfile\?\.shareWithConsultants != null\) \? \{ shareWithConsultants \} : \{\}\)/);
});

test("legacy profiles get a one-time, profile-level authorization card outside the conversation", () => {
  // Shown only while no choice is recorded (null), in every chart room: shared-profile consultants and the Priya pilot.
  assert.match(chat, /const authoritativePanel = privateKundali \|\| sharedProfile;/);
  assert.match(chat, /authoritativePanel && intake\.prefill\?\.dateOfBirth && intake\.prefill\.shareWithConsultants === null/);
  assert.match(chat, /<ProfileAuthorizationCard/);
  // Either answer is recorded on the canonical profile with a revision check, so it is never asked again.
  assert.match(card, /fetch\("\/api\/profile\/birth", \{\s*method: "PUT"/);
  assert.match(card, /JSON\.stringify\(\{ expectedRevision: revision, shareWithConsultants: allow \}\)/);
  assert.match(card, /record\(true\)[\s\S]*Allow[\s\S]*record\(false\)[\s\S]*Don&apos;t allow/);
  assert.match(card, /not sent to outside AI services/);
});
