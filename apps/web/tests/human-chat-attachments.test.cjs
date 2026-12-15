const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { transpileModule, ModuleKind, ScriptTarget } = require("typescript");
const sharp = require("sharp");

const web = resolve(__dirname, "..");
const room = "00000000-0000-4000-8000-000000000001";
const attachment = "00000000-0000-4000-8000-000000000002";
const url = "http://fixture.invalid/api/chat/" + room + "/attachments?attachment=" + attachment;
const context = { params: Promise.resolve({ id: room }) };
const bytes = Buffer.from("synthetic transcript attachment");

function load(file, stubs = {}) {
  const modules = {
    "./attachment-types": "lib/chat/attachment-types.ts",
    "@/lib/chat/attachment-types": "lib/chat/attachment-types.ts",
    "@/lib/chat/read-rpc": "lib/chat/read-rpc.ts",
    "@/lib/chat/maintenance": "lib/chat/maintenance.ts",
    "@/lib/chat/attachment-content": "lib/chat/attachment-content.ts",
    "./attachment-content": "lib/chat/attachment-content.ts",
  };
  const mod = { exports: {} };
  const { outputText } = transpileModule(readFileSync(resolve(web, file), "utf8"), {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, esModuleInterop: true },
  });
  new Function("require", "module", "exports", outputText)((name) =>
    name === "server-only" ? {} : Object.hasOwn(stubs, name) ? stubs[name] : modules[name] ? load(modules[name], stubs) : require(name), mod, mod.exports);
  return mod.exports;
}

const { attachmentDigest, verifyAttachment } = load("lib/chat/attachment-content.ts");

test("upload validates MIME, bytes, extension, size and decoded image dimensions", async () => {
  const png = await sharp({ create: { width: 3, height: 3, channels: 3, background: "red" } })
    .withMetadata({ density: 120 }).png().toBuffer();
  const image = await verifyAttachment(new File([png], "diagram.png", { type: "image/png" }));
  assert.equal((await sharp(image.bytes).metadata()).format, "png");
  assert.equal((await sharp(image.bytes).metadata()).exif, undefined);
  assert.equal(image.digest, attachmentDigest(image.bytes));
  for (const file of [
    new File(["<svg/>"], "forged.png", { type: "image/png" }),
    new File([png], "wrong.jpg", { type: "image/jpeg" }),
    new File([png], "wrong.png", { type: "text/plain" }),
    new File([png.subarray(0, 40)], "broken.png", { type: "image/png" }),
    new File(["<svg/>"], "unsafe.svg", { type: "image/svg+xml" }),
    new File([Buffer.from([0xff, 0xfe])], "binary.txt", { type: "text/plain" }),
    new File([Buffer.alloc(4194305)], "oversize.txt", { type: "text/plain" }),
  ]) await assert.rejects(verifyAttachment(file));
  assert.equal((await verifyAttachment(new File([bytes], "sample.txt", { type: "text/plain" }))).size, bytes.length);
  const large = await sharp({ create: { width: 4000, height: 4000, channels: 3, background: "red" } }).png().toBuffer();
  await assert.rejects(verifyAttachment(new File([large], "pixel-limit.png", { type: "image/png" })));
});

test("copied URLs recheck active participant cookies and protect file downloads", async () => {
  let actor = "customer";
  let reads = 0;
  let corrupted = false;
  let storedMime = "text/plain";
  const record = { id: attachment, name: "notes.txt", size: bytes.length, digest: attachmentDigest(bytes) };
  const api = load("app/api/chat/[id]/attachments/route.ts", {
    "@zeal/database/server": { createServerClientFromCookies: async () => ({
      auth: { getUser: async () => ({ data: { user: actor ? { id: actor } : null } }) },
      rpc: async (name, args) => {
        assert.equal(name, "human_chat_attachment_access");
        assert.deepEqual(args, { p_room: room, p_attachment: attachment });
        return { data: ["customer", "consultant"].includes(actor) ? [{ ...record, mime: storedMime }] : [] };
      },
    }) },
    "@/lib/rate-limit": {},
    "@/lib/chat/attachment-storage": { storedAttachment: async () => {
      reads++;
      return { data: new Blob([corrupted ? Buffer.alloc(bytes.length, 1) : bytes]) };
    } },
  });
  const get = () => api.GET(new Request(url), context);
  const first = await get();
  assert.equal(first.status, 200);
  assert.match(first.headers.get("content-disposition"), /^attachment;/);
  assert.equal(first.headers.get("cache-control"), "private, no-store");
  assert.equal(first.headers.get("x-content-type-options"), "nosniff");
  assert.equal(await first.text(), bytes.toString());
  actor = "consultant";
  assert.equal((await get()).status, 200);
  actor = "outsider";
  assert.equal((await get()).status, 404);
  actor = null;
  assert.equal((await get()).status, 401);
  assert.equal(reads, 2);
  actor = "customer";
  corrupted = true;
  assert.equal((await get()).status, 404);
  corrupted = false;
  storedMime = "image/png";
  assert.match((await get()).headers.get("content-disposition"), /^inline;/);
  assert.match((await api.GET(new Request(url + "&download=1"), context)).headers.get("content-disposition"), /^attachment;/);
});

test("upload rejects unauthorized and invalid requests before storage and allows retry", async () => {
  let actor;
  let uploads = 0;
  const api = load("app/api/chat/[id]/attachments/route.ts", {
    "@zeal/database/server": { createServerClientFromCookies: async () => ({
      auth: { getUser: async () => ({ data: { user: actor ? { id: actor } : null } }) },
      rpc: async () => ({ data: actor === "consultant" }),
    }) },
    "@/lib/rate-limit": { checkRateLimit: async () => ({ ok: true }) },
    "@/lib/chat/attachment-storage": { saveAttachment: async (_, __, id, file) => {
      if (++uploads === 1) throw new Error("synthetic storage outage");
      return { id, name: file.name, mime: file.mime, size: file.size };
    } },
  });
  const post = (file, headers) => {
    const form = new FormData();
    form.append("file", file);
    form.append("id", attachment);
    return api.POST(new Request(url, { method: "POST", body: form, headers }), context);
  };
  const file = new File([bytes], "notes.txt", { type: "text/plain" });
  assert.equal((await post(file)).status, 401);
  actor = "outsider";
  assert.equal((await post(file)).status, 404);
  actor = "consultant";
  assert.equal((await post(file, { "Sec-Fetch-Site": "cross-site" })).status, 403);
  assert.equal((await post(new File(["fake"], "image.png", { type: "image/png" }))).status, 415);
  assert.equal((await post(new File([Buffer.alloc(4300000)], "big.txt", { type: "text/plain" }))).status, 413);
  assert.equal(uploads, 0);
  assert.equal((await post(file)).status, 503);
  const retry = await post(file);
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), { attachment: { id: attachment, name: "notes.txt", mime: "text/plain", size: bytes.length } });
});

test("an upload with a lost acknowledgement is recovered only when private stored bytes match", async () => {
  let draft;
  let stored;
  let attempts = 0;
  const query = {
    async upsert(row) { draft ??= { ...row, state: "pending", cleanup_after: "2999-01-01T00:00:00Z" }; return {}; },
    select() { return this; },
    eq() { return this; },
    in() { return this; },
    gt() { return this; },
    update(values) { Object.assign(draft, values); return this; },
    async maybeSingle() { return { data: { ...draft } }; },
  };
  const { saveAttachment } = load("lib/chat/attachment-storage.ts", {
    "@zeal/database/server": { createAdminClient: () => ({
      from: () => query,
      storage: { from: (bucket) => {
        assert.equal(bucket, "human-chat-private");
        return {
          async upload(path, contents, options) {
            assert.equal(path, room + "/" + attachment);
            assert.equal(options.upsert, false);
            if (++attempts === 2) stored = new Blob([contents]);
            return { error: new Error("acknowledgement unavailable") };
          },
          async download() { return { data: stored }; },
        };
      } },
    }) },
  });
  const file = await verifyAttachment(new File([bytes], "note.txt", { type: "text/plain" }));
  stored = new Blob([Buffer.alloc(bytes.length)]);
  await assert.rejects(saveAttachment(room, "customer", attachment, file), /acknowledgement unavailable/);
  assert.equal(draft.state, "pending");
  assert.equal((await saveAttachment(room, "customer", attachment, file)).id, attachment);
  assert.equal(draft.state, "ready");
  assert.equal(await saveAttachment(room, "customer", attachment, { ...file, digest: "a".repeat(64) }), null);
  assert.equal(attempts, 2);
});

test("attachment-only input, legacy link replacement and local transcript cache removal", () => {
  const { readHumanMessageInput } = load("lib/chat/read-rpc.ts");
  const { humanMessageText } = load("lib/chat/attachment-types.ts");
  assert.equal(readHumanMessageInput({ content: "" }), null);
  assert.equal(readHumanMessageInput({ content: "", attachmentIds: [attachment, attachment] }), null);
  assert.deepEqual(readHumanMessageInput({ content: "", attachmentIds: [attachment] }).attachmentIds, [attachment]);
  assert.equal(humanMessageText("[Attachment]", true), "");
  assert.equal(humanMessageText("![old](https://example.invalid/old.png)"), "[Legacy link unavailable]");
  const previous = globalThis.indexedDB;
  try {
    // The browser can have an old transcript from the account that just signed out.
    const deleted = [];
    globalThis.indexedDB = { deleteDatabase: (name) => deleted.push(name) };
    const { purgeLegacyChatCache } = load("lib/chat/transcript-privacy.ts");
    purgeLegacyChatCache();
    assert.deepEqual(deleted, ["zeal-chat-cache"]);
  } finally {
    if (previous === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = previous;
  }
});

test("composer retries only the failed file and clears the draft when the account changes", async () => {
  const states = [];
  const effects = [];
  let cursor = 0;
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], (next) => { states[index] = typeof next === "function" ? next(states[index]) : next; }];
    },
    useRef(initial) {
      const index = cursor++;
      return states[index] ??= { current: initial };
    },
    useEffect(effect, [scope]) {
      const index = cursor++;
      if (states[index]?.scope === scope) return;
      effects.push(() => {
        states[index]?.cleanup();
        states[index] = { scope, cleanup: effect() };
      });
    },
  };
  const { useHumanAttachments } = load("hooks/use-human-attachments.ts", { react });
  const render = (account = "customer") => {
    cursor = 0;
    const draft = useHumanAttachments(room, account);
    effects.splice(0).forEach((effect) => effect());
    return draft;
  };
  const original = globalThis.fetch;
  const attempts = [];
  try {
    globalThis.fetch = async (_url, { body }) => {
      const file = body.get("file");
      const id = body.get("id");
      const seen = attempts.some((attempt) => attempt.id === id);
      attempts.push({ id, name: file.name });
      if (file.name === "second.txt" && !seen) return Response.json({ error: "Temporary failure" }, { status: 503 });
      return Response.json({ attachment: { id, name: file.name, mime: file.type, size: file.size } });
    };
    render().add(["first.txt", "second.txt"].map((name) => new File([bytes], name, { type: "text/plain" })));
    assert.equal(await render().upload(), null);
    assert.equal(render().files[0].uploaded.name, "first.txt");
    assert.equal(render().files[1].error, "Temporary failure");
    assert.equal((await render().upload()).length, 2);
    assert.deepEqual(attempts.map(({ name }) => name), ["first.txt", "second.txt", "second.txt"]);
    assert.equal(attempts[1].id, attempts[2].id);

    let lateResponse;
    let previousSignal;
    render().add([new File([bytes], "late.txt", { type: "text/plain" })]);
    globalThis.fetch = async (_url, { body, signal }) => {
      previousSignal = signal;
      return new Promise((done) => {
        lateResponse = () => done(Response.json({ attachment: { id: body.get("id"), name: "late.txt" } }));
      });
    };
    const previousUpload = render().upload();
    assert.deepEqual(render("outsider").files, []);
    assert.equal(previousSignal.aborted, true);
    lateResponse();
    assert.equal(await previousUpload, null);
    assert.deepEqual(render("outsider").files, []);
  } finally {
    globalThis.fetch = original;
  }
});
