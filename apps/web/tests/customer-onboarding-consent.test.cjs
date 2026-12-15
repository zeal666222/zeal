// Customer onboarding saves birth details through the canonical Worker profile (/api/profile/birth). Sharing with
// AI consultants is an explicit opt-in: unticked by default, and only a ticked box sends consent. An unticked box
// sends nothing, so the profile keeps "no choice yet" and Chat asks once instead of recording a refusal.
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const page = readFileSync(join(__dirname, "../app/onboarding/page.tsx"), "utf8");

test("onboarding offers an unticked consultant-sharing checkbox", () => {
  assert.match(page, /const \[shareWithConsultants, setShareWithConsultants\] = useState\(false\);/);
  assert.match(page, /<input type="checkbox" checked=\{shareWithConsultants\}/);
  assert.match(page, /Allow eligible Zeal AI consultants to use these saved details privately for personalised readings/);
});

test("only a ticked box sends consent; unticked never records a refusal", () => {
  assert.match(page, /\.\.\.\(shareWithConsultants \? \{ shareWithConsultants: true \} : \{\}\)/);
  assert.doesNotMatch(page, /shareWithConsultants: false/);
  assert.doesNotMatch(page, /shareWithConsultants,\s*\n/);
});

test("onboarding birth details still go through the canonical Worker profile with revision checks", () => {
  assert.match(page, /fetch\("\/api\/profile\/birth", \{\s*method: "PUT"/);
  assert.match(page, /expectedRevision: profileRevision\.current/);
});
