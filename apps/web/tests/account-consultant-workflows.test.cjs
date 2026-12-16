const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { NextResponse } = require("next/server");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");

test("public Consultant routes and white-label metadata require approved active profiles", () => {
  const routes = ["consultant/[id]/page.tsx", ...["layout.tsx", "page.tsx", "book/page.tsx", "services/page.tsx"]
    .map((file) => "white-label/[subdomain]/" + file)];
  for (const file of routes) {
    const source = readFileSync(resolve(__dirname, "../app", file), "utf8");
    const queries = [...source.matchAll(/\.from\("Consultant"\)[\s\S]*?\.maybeSingle\(\)/g)];
    assert.equal(queries.length, file.endsWith("/layout.tsx") ? 2 : 1, file);
    for (const [query] of queries) {
      assert.match(query, /\.eq\("status", "VERIFIED"\)/, file);
      assert.match(query, /\.eq\("isActive", true\)/, file);
    }
  }
});

const consultantApplication = {};
runInNewContext(transpileModule(readFileSync(resolve(__dirname, "../lib/auth/consultant-application.ts"), "utf8"), {
  compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
}).outputText, { exports: consultantApplication, require });

class AppError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function loadRoute(path, dependencies, method = "POST") {
  const exports = {};
  const modules = {
    "next/server": { NextResponse },
    "zod": require("zod"),
    "@/lib/auth/consultant-application": consultantApplication,
    "@/lib/errors": {
      AppError,
      ErrorCode: {},
      withErrorHandler: (handler) => async (...args) => {
        try {
          return await handler(...args);
        } catch (error) {
          if (!(error instanceof AppError)) throw error;
          return NextResponse.json({ error: error.message }, { status: error.status });
        }
      },
    },
    ...dependencies,
  };
  const source = readFileSync(resolve(__dirname, "../app/api", path, "route.ts"), "utf8");
  const { outputText } = transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, {
    exports,
    require(name) {
      assert.ok(Object.hasOwn(modules, name), name);
      return modules[name];
    },
    console: { warn() {} },
  });
  return exports[method];
}

test("recording sends distinguish provider rejection, partial acceptance, and missing addresses", async () => {
  let booking = { user: { email: "a@example.test" }, consultant: { user: { email: "b@example.test" } } };
  let accepted = new Set();
  let audit;
  let sends = 0;
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => ({ data: { recordingUrl: "https://recordings.example.test/session", booking } }),
  };
  const post = loadRoute("admin/recordings/[id]/send", {
    "@/lib/auth/api-guard": {
      requireAdminAPI: async () => ({ ok: true, admin: { from: () => chain }, userId: "staff" }),
      logAdminAction: async (_, value) => { audit = value; },
    },
    "@/lib/emails": { sendEmail: async ({ to }) => { sends++; return accepted.has(to); } },
  });
  const send = () => post(new Request("https://zeal.test"), { params: Promise.resolve({ id: "recording" }) });

  assert.equal((await send()).status, 502);
  assert.equal(audit.success, false);
  accepted = new Set(["a@example.test"]);
  const partial = await send();
  assert.equal(partial.status, 200);
  assert.deepEqual(await partial.json(), { success: false, sent: 1, attempted: 2 });
  assert.equal(audit.metadata.sent, 1);
  accepted.add("b@example.test");
  assert.deepEqual(await (await send()).json(), { success: true, sent: 2, attempted: 2 });
  assert.equal(audit.success, true);
  booking = {};
  assert.equal((await send()).status, 422);
  assert.equal(sends, 6);
});

test("consultant signup reads application details from the registration form", () => {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    category: "ASTROLOGER", faith: "HINDU", specialties: "Vedic", expertise: "Career",
    languages: "English, Hindi", yearsOfExperience: "0", perMinuteRate: "50",
    bio: "I have studied and practiced astrology for more than ten years and focus on helping people understand their charts.",
    fullName: "Private Name", displayName: "Public Name", phone: "+91 1234567890",
    gender: "prefer-not", dateOfBirth: "1990-03-01", city: "Pune", state: "Maharashtra", country: "India",
    "institute-0": "Example Institute", "course-0": "Vedic Astrology", "year-0": "2020",
  })) form.set(key, value);
  const result = consultantApplication.readConsultantApplication(form);
  assert.equal(result.success, true);
  assert.equal(result.data.application.displayName, "Public Name");
  assert.equal(result.data.application.qualifications[0].year, 2020);
  assert.equal(result.data.yearsOfExperience, 0);
  form.set("introVideoUrl", "www.youtube.com/watch?v=example");
  form.set("platform-0", "Example Platform");
  form.set("url-0", "example.test/profile");
  const links = consultantApplication.readConsultantApplication(form);
  assert.equal(links.success, true);
  assert.equal(links.data.introVideoUrl, "https://www.youtube.com/watch?v=example");
  assert.equal(links.data.application.previousPlatforms[0].url, "https://example.test/profile");
  form.set("introVideoUrl", "http://example.test/video");
  const invalidLink = consultantApplication.readConsultantApplication(form);
  assert.equal(invalidLink.success, false);
  assert.equal(consultantApplication.formatConsultantApplicationError(invalidLink.error), "Enter a valid HTTPS intro video link.");
  form.delete("introVideoUrl");
  form.set("platform-0", " ");
  form.set("url-0", " ");
  const videoField = "introVideoUrl";
  const sample = "https://www.youtube.com/watch?v=aqz-KE-bpKQ";
  for (const url of [
    sample,
    "https://youtu.be/aqz-KE-bpKQ",
    "https://www.youtube.com/embed/aqz-KE-bpKQ",
    "https://vimeo.com/123456789",
    "https://player.vimeo.com/video/123456789",
  ]) {
    form.set(videoField, `  ${url}  `);
    const valid = consultantApplication.readConsultantApplication(form);
    assert.equal(valid.success, true, url);
    assert.equal(valid.data.introVideoUrl, url);
    assert.deepEqual(valid.data.application.previousPlatforms, []);
  }
  form.set(videoField, " ");
  assert.equal(consultantApplication.readConsultantApplication(form).data.introVideoUrl, undefined);
  for (const invalid of [
    "http://www.youtube.com/watch?v=aqz-KE-bpKQ", "not a URL", "javascript:alert(1)",
    "data:text/html,example", "https:///example.test", "https://user@example.test/video", "https://example.test/%ZZ",
  ]) {
    form.set(videoField, invalid);
    const invalidVideo = consultantApplication.readConsultantApplication(form);
    assert.equal(invalidVideo.success, false, invalid);
    assert.deepEqual(invalidVideo.error.issues[0].path, [videoField]);
  }
  form.set(videoField, sample);
  form.set("platform-0", "Example Platform");
  for (const invalid of ["", "http://example.test/profile", "javascript:alert(1)"]) {
    form.set("url-0", invalid);
    const invalidPlatform = consultantApplication.readConsultantApplication(form);
    assert.equal(invalidPlatform.success, false, invalid);
    assert.deepEqual(invalidPlatform.error.issues[0].path, ["application", "previousPlatforms", 0, "url"]);
    assert.match(consultantApplication.formatConsultantApplicationError(invalidPlatform.error), /previous platform/);
  }
  form.delete("platform-0");
  form.delete("url-0");
  for (const [key, value] of Object.entries({
    "platform-0": " NA ", "url-0": "Na", "institute-0": "Na", "course-0": "N/A", "year-0": "2006",
  })) form.set(key, value);
  const notApplicable = consultantApplication.readConsultantApplication(form);
  assert.equal(notApplicable.success, true);
  assert.deepEqual(notApplicable.data.application.previousPlatforms, []);
  assert.deepEqual(notApplicable.data.application.qualifications, []);
  form.set("platform-0", "Example Platform");
  assert.equal(consultantApplication.readConsultantApplication(form).success, false);
  form.delete("platform-0");
  form.delete("url-0");
  form.delete("yearsOfExperience");
  assert.equal(consultantApplication.readConsultantApplication(form).success, false);
  form.set("yearsOfExperience", "0");
  form.delete("specialties");
  const missingSpecialty = consultantApplication.readConsultantApplication(form);
  assert.equal(missingSpecialty.success, false);
  assert.equal(missingSpecialty.error.issues[0].message, "Select at least one specialisation.");
  assert.equal(consultantApplication.formatConsultantApplicationError(missingSpecialty.error), "Select at least one specialisation.");
  form.set("specialties", "Vedic");
  form.set("yearsOfExperience", "not a number");
  const invalidExperience = consultantApplication.readConsultantApplication(form);
  assert.equal(invalidExperience.success, false);
  assert.equal(consultantApplication.formatConsultantApplicationError(invalidExperience.error), "Please check years of experience.");
});

test("consultant application validates age and binds identity before the atomic save", async () => {
  let verifiedUser = null;
  let result = { id: "application", status: "PENDING" };
  const writes = [];
  const post = loadRoute("consultant/onboarding", {
    "@zeal/database/server": {
      createServerClientFromCookies: async () => ({ auth: { getUser: async () => ({ data: { user: verifiedUser } }) } }),
      createAdminClient: () => ({ async rpc(name, args) { writes.push({ name, args }); return { data: result }; } }),
    },
  });
  const body = {
    category: "ASTROLOGER", specialties: ["Vedic astrology"], languages: ["English"],
    bio: "I have studied and practiced astrology for more than ten years and focus on helping people understand their charts.",
    yearsOfExperience: 10, areasOfExpertise: ["Career"],
    perMinuteRate: 50, faith: "HINDU", availability: {},
    application: {
      fullName: "Private Name", displayName: "Public Name", phone: "+91 1234567890",
      gender: "prefer-not", dateOfBirth: "1990-03-01", city: "Pune", state: "Maharashtra", country: "India",
      qualifications: [], previousPlatforms: [], email: "ignored@example.test",
    },
    userId: "external-id", status: "VERIFIED", isVerified: true, verificationDocs: { url: "untrusted" },
  };
  const submit = value => post(new Request("https://zeal.test", { method: "POST", body: JSON.stringify(value) }));
  assert.equal((await submit(body)).status, 401);
  verifiedUser = { id: "signed-in-user", email: "verified@example.test" };
  assert.equal((await submit({ ...body, application: { ...body.application, dateOfBirth: new Date().toISOString().slice(0, 10) } })).status, 400);
  assert.equal((await submit({ ...body, perMinuteRate: 0 })).status, 400);
  const unsafeVideo = await submit({ ...body, introVideoUrl: "javascript:alert(1)" });
  assert.equal(unsafeVideo.status, 400);
  assert.match((await unsafeVideo.json()).error, /intro video link/);
  assert.equal(writes.length, 0);
  assert.equal((await submit({ ...body, introVideoUrl: "  https://www.youtube.com/watch?v=aqz-KE-bpKQ  " })).status, 200);
  const [{ name, args }] = writes;
  assert.equal(name, "submit_consultant_application");
  assert.equal(args.p_user_id, verifiedUser.id);
  assert.equal(args.p_details.email, verifiedUser.email);
  assert.equal(args.p_profile.introVideoUrl, "https://www.youtube.com/watch?v=aqz-KE-bpKQ");
  assert.equal(args.p_details.introVideoUrl, undefined);
  assert.equal(args.p_profile.status, undefined);
  assert.equal(args.p_profile.verificationDocs, undefined);
  assert.equal(args.p_profile.application, undefined);
  result = null;
  assert.equal((await submit(body)).status, 409);
});

test("consultant registration creates a standard account and saves the validated application draft", async () => {
  const exports = {};
  const registrations = [];
  let draft;
  const dependencies = {
    "next/headers": { cookies: async () => ({}), headers: async () => new Headers({ origin: "https://zeal.test" }) },
    "@/lib/auth/consultant-application": consultantApplication,
    "@supabase/ssr": { createServerClient: () => ({ auth: { async signUp(payload) {
      registrations.push(payload);
      return { data: { user: { id: "signed-up-user" }, session: {} } };
    } } }) },
    "@zeal/database/server": { createAdminClient: () => ({ from(table) {
      assert.equal(table, "ConsultantApplicationDetails");
      return { async upsert(value) { draft = value; return { error: null }; } };
    } }) },
  };
  const source = readFileSync(resolve(__dirname, "../actions/admin/register.ts"), "utf8");
  runInNewContext(transpileModule(source, {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
  }).outputText, { exports, URL, process: { env: {} }, require: (name) => dependencies[name] });
  const form = new FormData();
  for (const [key, value] of Object.entries({
    fullName: "Private Name", displayName: "Public Name", email: "applicant@example.test",
    password: "test-password-123", confirmPassword: "test-password-123", terms: "on",
    phone: "+91 1234567890", gender: "prefer-not", dateOfBirth: "1990-03-01",
    city: "Pune", state: "Maharashtra", country: "India", category: "TAROT", faith: "OTHER",
    specialties: "Tarot", expertise: "Career", languages: "English", yearsOfExperience: "0",
    perMinuteRate: "50", introVideoUrl: "www.youtube.com/watch?v=example",
    bio: "I have studied and practiced astrology for more than ten years and focus on helping people understand their charts.",
  })) form.set(key, value);
  const result = await exports.registerConsultantAction(form);
  assert.equal(result.ok, true);
  assert.equal(result.destination, "/consultant/onboarding");
  assert.equal(registrations.length, 1);
  assert.equal(registrations[0].options.data.account_type, "consultant");
  assert.equal(registrations[0].options.data.consultant_application, true);
  assert.equal(draft.userId, "signed-up-user");
  assert.equal(draft.details.registrationDraft.introVideoUrl, "https://www.youtube.com/watch?v=example");
});
test("account deletion requires confirmation and an explicit success response", async () => {
  let result = null;
  let target;
  let audited = 0;
  const post = loadRoute("users/me/delete", {
    "@/lib/auth": { getUserId: async () => "signed-in-user" },
    "@/lib/audit": { audit: async () => { audited++; }, requestMeta: () => ({}) },
    "@zeal/database/server": {
      createAdminClient: () => ({
        rpc: async (name, args) => {
          assert.equal(name, "delete_own_account");
          target = args.p_user_id;
          return { data: result };
        },
      }),
    },
  });
  const submit = (body) => post(new Request("https://zeal.test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));
  assert.equal((await submit(null)).status, 400);
  assert.equal(target, undefined);
  assert.equal((await submit({ confirmation: "DELETE" })).status, 500);
  assert.equal(audited, 0);
  result = { success: false, error: "wallet_unsettled" };
  assert.equal((await submit({ confirmation: "DELETE" })).status, 409);
  assert.equal(audited, 0);
  result = { success: true };
  assert.equal((await submit({ confirmation: "DELETE" })).status, 200);
  assert.equal(target, "signed-in-user");
  assert.equal(audited, 1);
});

test("quest payouts stay unavailable until trusted eligibility and rewards are defined", async () => {
  const post = loadRoute("sparks/claim", { "@/lib/auth": { getUserId: async () => "signed-in-user" } });
  assert.equal((await post()).status, 503);
});

test("account export follows every cursor and fails the download on a query error", async () => {
  let failedTable;
  const calls = [];
  const get = loadRoute("users/me/export", {
    "@/lib/auth": { getUserId: async () => "signed-in-user" },
    "@zeal/database/server": {
      createServerClientFromCookies: async () => ({
        from(table) {
          let after;
          const query = {
            select(columns) {
              if (table === "Consultant") {
                assert.match(columns, /userId.*category/);
                assert.doesNotMatch(columns, /\*|bankAccount|bankIfsc/i);
              }
              return query;
            },
            eq(field, id) { calls.push({ table, field, id }); return query; },
            order(field) { assert.equal(field, "id"); return query; },
            limit: () => query,
            gt(field, id) { assert.equal(field, "id"); after = id; return query; },
            async maybeSingle() {
              return { data: { id: table === "Wallet" ? "my-wallet" : "signed-in-user" } };
            },
            then(resolve) {
              const next = { undefined: "a", a: "b" }[after];
              resolve(table === failedTable
                ? { error: { message: "query failed" } }
                : { data: next ? [{ id: next }] : [] });
            },
          };
          return query;
        },
      }),
    },
  }, "GET");
  const result = await get();
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("Cache-Control"), "private, no-store");
  assert.match(result.headers.get("Content-Disposition"), /attachment/);
  assert.deepEqual((await result.json()).transactions, [{ id: "a" }, { id: "b" }]);
  assert.ok(calls.some(({ table, field, id }) => table === "Transaction" && field === "walletId" && id === "my-wallet"));
  failedTable = "Notification";
  assert.equal((await get()).status, 503);
});
