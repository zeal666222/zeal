const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { ModuleKind, ScriptTarget, transpileModule } = require("typescript");

const web = resolve(__dirname, "..");
const account = "a".repeat(32);
const publicBase = "https://media.example.test/zeal";
const supabaseBase = "https://project.example.test";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1h8AAAAASUVORK5CYII=",
  "base64",
);

function fixture({
  r2 = true, r2Status = 200, r2Fetch, publicStatus = 200, deleteStatus = 204, supabase = true,
  bucket = "public", uploadStatus = 200, fallbackReadStatus = 200, authenticated = true,
  apiKey = false, trackingFails = false, envOverrides = {},
} = {}) {
  const calls = { r2: [], buckets: [], uploads: [], reads: [], removals: [], registrations: [] };
  const env = {
    R2_ACCOUNT_ID: r2 ? account : "invalid-account",
    R2_ACCESS_KEY_ID: "b".repeat(32),
    R2_SECRET_ACCESS_KEY: "c".repeat(64),
    R2_BUCKET_NAME: "zeal",
    R2_PUBLIC_URL: publicBase + "/",
    NEXT_PUBLIC_SUPABASE_URL: supabase ? supabaseBase : "",
    SUPABASE_SERVICE_ROLE_KEY: supabase ? "test-only" : "",
    NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET: "zeal-uploads",
    ...envOverrides,
  };
  const client = {
    storage: {
      async getBucket(name) {
        calls.buckets.push(name);
        if (bucket === "missing") return { error: { status: 404 }, data: null };
        return { data: { public: bucket === "public" } };
      },
      from(name) {
        return {
          async upload(key, body, options) {
            calls.uploads.push({ name, key, body, options });
            return { error: uploadStatus === 200 ? null : { status: uploadStatus, message: "private detail" } };
          },
          getPublicUrl(key) {
            return { data: { publicUrl: `${supabaseBase}/storage/v1/object/public/${name}/${key}` } };
          },
          async remove(keys) {
            calls.removals.push(...keys);
            return { error: null };
          },
        };
      },
    },
  };
  const cache = new Map();
  function load(path) {
    if (cache.has(path)) return cache.get(path);
    const exports = {};
    cache.set(path, exports);
    const { outputText } = transpileModule(readFileSync(path, "utf8"), {
      compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 },
    });
    runInNewContext(outputText, {
      exports, Buffer, Uint8Array, ArrayBuffer, URL, Blob, Response, TextEncoder, AbortSignal, crypto,
      process: { env },
      console: { warn() {}, error() {} },
      fetch: async (url, options) => {
        if (String(url).startsWith(supabaseBase + "/")) {
          calls.reads.push(String(url));
          assert.equal(options.method, "HEAD");
          assert.equal(options.headers, undefined);
          assert.ok(calls.uploads.some(({ name, key }) => String(url).endsWith(`/${name}/${key}`)));
          return new Response(null, { status: fallbackReadStatus, headers: { "content-type": "image/png" } });
        }
        calls.r2.push({ url: String(url), options });
        if (String(url).startsWith(publicBase + "/")) {
          assert.equal(options.method, "HEAD");
          assert.equal(options.headers, undefined);
          return new Response(null, { status: publicStatus, headers: { "content-type": "image/png" } });
        }
        if (options.method === "DELETE") return new Response(null, { status: deleteStatus });
        return r2Fetch ? r2Fetch(options, calls.r2) : new Response(null, { status: r2Status });
      },
      require(name) {
        if (name.startsWith(".")) return load(resolve(dirname(path), name + ".ts"));
        if (name === "@/lib/storage") return load(resolve(web, "lib/storage/index.ts"));
        if (name === "@/lib/storage/post-drafts") return {
          async registerPostDraftUpload(owner, key, provider, url) {
            if (trackingFails) throw new Error("Tracking unavailable");
            const writes = calls.r2.filter(({ options }) => options.method === "PUT").length + calls.uploads.length;
            assert.equal(writes, calls.registrations.length);
            calls.registrations.push({ owner, key, provider, url });
          },
        };
        if (name === "@/lib/errors") return load(resolve(web, "lib/errors.ts"));
        if (name === "@zeal/database/server") return { createAdminClient: () => client };
        if (name === "next/server") return { NextResponse: Response };
        if (name === "@/lib/auth/api-guard") {
          return {
            requireUserAPI: async () => authenticated
              ? { ok: true, userId: "session-user", apiKeyScopes: apiKey ? ["read-only"] : undefined }
              : { ok: false, response: new Response(null, { status: 401 }) },
          };
        }
        return require(name);
      },
    }, { filename: path });
    return exports;
  }
  const { POST } = load(resolve(web, "app/api/upload/route.ts"));
  async function submit({ type = "image/png", body = png, folder = "/avatars/another-user/" } = {}) {
    const formData = new FormData();
    formData.set("folder", folder);
    formData.set("userId", "another-user");
    formData.set("file", new Blob([body], { type }), "untrusted-file.svg");
    return POST(new Request("https://zeal.example.test/api/upload", { method: "POST", body: formData }));
  }
  const { deleteTrackedUpload } = load(resolve(web, "lib/storage/index.ts"));
  return { calls, submit, deleteTrackedUpload };
}

test("tracked cleanup never deletes when the recorded storage destination has changed", async () => {
  const f = fixture();
  const key = "posts/drafts/session-user/expired.webp";
  const changedDestination = `https://other.example.test/zeal/${key}`;
  await assert.rejects(f.deleteTrackedUpload("r2", key, changedDestination), /destination is unavailable/);
  assert.deepEqual(f.calls.r2, []);

  await f.deleteTrackedUpload("r2", key, `${publicBase}/${key}`);
  assert.deepEqual(f.calls.r2.map(({ options }) => options.method), ["DELETE"]);
});

test("post uploads fall back when the R2 image URL is unreadable", async () => {
  const f = fixture({ publicStatus: 404 });
  const response = await f.submit({ folder: "posts" });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.match(result.key, /^posts\/drafts\/session-user\/[0-9a-f-]{36}\.png$/);
  assert.equal(result.url, `${supabaseBase}/storage/v1/object/public/zeal-uploads/${result.key}`);
  assert.deepEqual(f.calls.r2.map(({ options }) => options.method), ["PUT", "HEAD", "DELETE"]);
  assert.equal(f.calls.uploads[0].key, result.key);
  assert.deepEqual(f.calls.registrations.map(({ provider }) => provider), ["r2", "supabase"]);
  assert.equal(f.calls.registrations[1].url, result.url);
});

test("post uploads cannot bypass registration or write when tracking is unavailable", async () => {
  const f = fixture({ trackingFails: true });
  assert.equal((await f.submit({ folder: "posts/drafts" })).status, 400);
  assert.equal((await f.submit({ folder: "posts" })).status, 503);
  assert.deepEqual(f.calls.r2, []);
  assert.deepEqual(f.calls.uploads, []);
});

test("valid R2 returns the public URL after a signed conditional PUT", async () => {
  const f = fixture();
  const response = await f.submit();
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.match(result.key, /^avatars\/session-user\/[0-9a-f-]{36}\.png$/);
  assert.equal(result.url, `${publicBase}/${result.key}`);
  assert.equal(f.calls.r2.length, 2);
  assert.equal(f.calls.r2[0].url, `https://${account}.r2.cloudflarestorage.com/zeal/${result.key}`);
  assert.equal(f.calls.r2[0].options.method, "PUT");
  assert.equal(f.calls.r2[0].options.headers["if-none-match"], "*");
  assert.match(f.calls.r2[0].options.headers.Authorization, /^AWS4-HMAC-SHA256 /);
  assert.equal(f.calls.r2[1].url, result.url);
  assert.deepEqual(f.calls.uploads, []);
});

test("invalid R2 configuration is skipped and Supabase returns its public URL", async () => {
  const f = fixture({ r2: false });
  const response = await f.submit();
  assert.equal(response.status, 200);
  const { key, url } = await response.json();
  assert.equal(url, `${supabaseBase}/storage/v1/object/public/zeal-uploads/${key}`);
  assert.equal(f.calls.uploads[0].key, key);
  assert.equal(f.calls.uploads[0].options.upsert, false);
  assert.deepEqual(f.calls.buckets, ["zeal-uploads"]);
  assert.deepEqual(f.calls.reads, [url]);
  assert.deepEqual(f.calls.uploads[0].body, png);
  assert.deepEqual(f.calls.r2, []);
});

test("placeholder R2 delivery URLs fall back to the configured case-sensitive Supabase bucket", async () => {
  const f = fixture({ envOverrides: {
    R2_PUBLIC_URL: "https://...",
    SUPABASE_STORAGE_BUCKET: " Zeal ",
  } });
  const response = await f.submit();
  assert.equal(response.status, 200);
  assert.deepEqual(f.calls.r2, []);
  assert.deepEqual(f.calls.buckets, ["Zeal"]);
  assert.match((await response.json()).url, /\/public\/Zeal\/avatars\//);
});

test("an unreadable Supabase avatar is removed and no image URL is returned", async () => {
  const f = fixture({ r2: false, fallbackReadStatus: 404 });
  const response = await f.submit();
  assert.equal(response.status, 503);
  assert.match((await response.json()).error.message, /could not make the image available/);
  assert.deepEqual(f.calls.removals, [f.calls.uploads[0].key]);
});

test("a rejected R2 write falls back once with the same object key", async () => {
  const f = fixture({ r2Status: 403 });
  assert.equal((await f.submit()).status, 200);
  assert.equal(f.calls.r2.length, 1);
  assert.equal(f.calls.uploads.length, 1);
  assert.ok(f.calls.r2[0].url.endsWith(f.calls.uploads[0].key));
});

test("an R2 DNS failure falls back before any object could be written", async () => {
  const f = fixture({ r2Fetch: () => {
    throw new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } });
  } });
  assert.equal((await f.submit()).status, 200);
  assert.equal(f.calls.r2.length, 1);
  assert.equal(f.calls.uploads.length, 1);
});

test("a lost R2 response can be confirmed by its write ID without a second upload", async () => {
  const f = fixture({ r2Fetch(options, calls) {
    if (options.method === "PUT") throw new TypeError("Connection closed");
    return new Response(null, { headers: {
      "x-amz-meta-write-id": calls[0].options.headers["x-amz-meta-write-id"],
    } });
  } });
  assert.equal((await f.submit()).status, 200);
  assert.deepEqual(f.calls.r2.map((call) => call.options.method), ["PUT", "HEAD", "HEAD"]);
  assert.deepEqual(f.calls.uploads, []);
});

test("an unreadable R2 avatar is removed before using Supabase", async () => {
  const f = fixture({ publicStatus: 404 });
  assert.equal((await f.submit()).status, 200);
  assert.deepEqual(f.calls.r2.map((call) => call.options.method), ["PUT", "HEAD", "DELETE"]);
  assert.equal(f.calls.r2[2].url, f.calls.r2[0].url);
  assert.equal(f.calls.uploads.length, 1);
});

test("an R2 cleanup failure returns 503 without a second write", async () => {
  const f = fixture({ publicStatus: 403, deleteStatus: 403 });
  assert.equal((await f.submit()).status, 503);
  assert.deepEqual(f.calls.uploads, []);
});

test("an ambiguous R2 503 never triggers a potentially duplicate write", async () => {
  const f = fixture({ r2Fetch: ({ method }) => new Response(null, { status: method === "PUT" ? 503 : 404 }) });
  const response = await f.submit();
  assert.equal(response.status, 503);
  assert.match((await response.json()).error.message, /could not confirm/);
  assert.deepEqual(f.calls.uploads, []);
});

for (const bucket of ["missing", "private"]) {
  test(`Supabase ${bucket} bucket returns 503 before writing an object`, async () => {
    const f = fixture({ r2: false, bucket });
    assert.equal((await f.submit()).status, 503);
    assert.deepEqual(f.calls.uploads, []);
  });
}

test("Supabase write permission errors return a sanitized 503", async () => {
  const f = fixture({ r2Status: 403, uploadStatus: 403 });
  const response = await f.submit();
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.message, "Storage could not save the file. Try again later.");
});

test("both providers unavailable returns 503", async () => {
  const f = fixture({ r2: false, supabase: false });
  const response = await f.submit();
  assert.equal(response.status, 503);
  assert.match((await response.json()).error.message, /not configured correctly/);
  assert.deepEqual(f.calls.buckets, []);
});

test("unsupported formats and a mismatched image signature are rejected before storage", async () => {
  const f = fixture();
  assert.equal((await f.submit({ type: "image/svg+xml" })).status, 400);
  assert.equal((await f.submit({ type: "image/jpeg" })).status, 400);
  assert.deepEqual(f.calls.r2, []);
});

test("avatars over 5 MiB are rejected before storage", async () => {
  const f = fixture();
  assert.equal((await f.submit({ body: Buffer.alloc(5 * 1024 * 1024 + 1) })).status, 413);
  assert.deepEqual(f.calls.r2, []);
});

test("unauthenticated uploads and read-only API keys are denied before storage", async () => {
  const guest = fixture({ authenticated: false });
  const key = fixture({ apiKey: true });
  assert.equal((await guest.submit()).status, 401);
  assert.equal((await key.submit()).status, 403);
  assert.deepEqual(guest.calls.r2, []);
  assert.deepEqual(key.calls.r2, []);
});
