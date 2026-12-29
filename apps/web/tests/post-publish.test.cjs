const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { randomUUID } = require("node:crypto");
const { resolve } = require("node:path");
const { test } = require("node:test");
const { runInNewContext } = require("node:vm");
const { JsxEmit, ModuleKind, ScriptTarget, transpileModule } = require("typescript");

function load(path, globals) {
  const exports = {};
  const { outputText } = transpileModule(readFileSync(resolve(__dirname, "..", path), "utf8"), {
    compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2022, jsx: JsxEmit.ReactJSX },
  });
  runInNewContext(outputText, { exports, process, File, FormData, ...globals });
  return exports;
}

test("post image preparation sends small photos unchanged and resizes large photos for upload", async () => {
  const output = new Blob(["encoded"], { type: "image/webp" });
  let closed = false;
  const canvas = {
    getContext: () => ({ drawImage() {} }),
    toBlob(callback, type, quality) {
      assert.equal(type, "image/webp");
      assert.equal(quality, 0.85);
      callback(output);
    },
  };
  const { preparePostImage } = load("lib/storage/post-image.ts", {
    createImageBitmap: async () => ({ width: 4096, height: 2048, close() { closed = true; } }),
    document: { createElement: () => canvas },
  });
  for (const type of ["image/jpeg", "image/png", "image/webp"]) {
    const small = new File(["image"], "small", { type });
    assert.equal(await preparePostImage(small), small);
  }
  const large = new File([new Uint8Array(5 * 1024 * 1024)], "large.png", { type: "image/png" });
  const prepared = await preparePostImage(large);
  assert.equal(prepared.type, "image/webp");
  assert.equal(prepared.size, output.size);
  assert.equal(canvas.width, 2048);
  assert.equal(canvas.height, 1024);
  assert.equal(closed, true);
  await assert.rejects(preparePostImage(new File(["image"], "photo.heic", { type: "image/heic" })), /JPEG, PNG, or WebP/);
});

test("composer preserves the draft, blocks concurrent submits, and reuses a confirmed upload on retry", async () => {
  const file = new File(["photo"], "photo.png", { type: "image/png" });
  const values = [file, "blob:preview", "Draft caption", "Draft location", null, false, []];
  const refs = [];
  let stateIndex = 0;
  let refIndex = 0;
  let result = null;
  let pending = false;
  let request;
  let uploads = 0;
  let publishAttempts = 0;
  let requestId;
  const url = "https://media.example.test/posts/photo.png";
  const { default: CreatePage } = load("app/create/page.tsx", {
    crypto: { randomUUID },
    fetch: async (_url, options) => {
      assert.equal(options.body.get("file"), file);
      return ++uploads === 1
        ? Response.json({ error: { message: "Storage unavailable" } }, { status: 503 })
        : Response.json({ url });
    },
    require(name) {
      switch (name) {
        case "react/jsx-runtime": return require(name);
        case "react": return {
          useState() {
            const index = stateIndex++;
            return [values[index], (value) => { values[index] = value; }];
          },
          useRef(initial) {
            const index = refIndex++;
            return refs[index] ??= { current: initial };
          },
          useEffect() {},
          useActionState(action) {
            return [result, (draft) => {
              pending = true;
              request = action(result, draft).then((value) => {
                result = value;
                pending = false;
                return value;
              });
            }, pending];
          },
        };
        case "next/navigation": return { useRouter: () => ({ back() {} }) };
        case "@/components/providers/SupabaseAuthProvider": return {
          useAuth: () => ({ isLoading: false, requestSelfProfile: async () => ({ ok: true, data: {} }) }),
        };
        case "framer-motion": return { motion: { div: "animated-div" } };
        case "@/lib/storage/post-image": return {
          POST_IMAGE_TYPES: ["image/png"], preparePostImage: async (image) => image,
        };
        case "@/actions/profile": return {
          async createPostAction(_previous, draft) {
            assert.equal(draft.get("content"), "Draft caption");
            assert.equal(draft.get("locationTag"), "Draft location");
            assert.deepEqual(JSON.parse(draft.get("mediaUrls")), [url]);
            requestId ??= draft.get("publishRequestId");
            assert.match(requestId, /^[\da-f-]{36}$/);
            assert.equal(draft.get("publishRequestId"), requestId);
            if (++publishAttempts === 1) throw new Error("Lost response");
            return { ok: true };
          },
        };
        default: return new Proxy({}, { get: (_, key) => key });
      }
    },
  });

  function find(node, predicate) {
    if (!node || typeof node !== "object") return undefined;
    if (Array.isArray(node)) return node.map((child) => find(child, predicate)).find(Boolean);
    return predicate(node) ? node : find(node.props?.children, predicate);
  }

  function renderForm() {
    stateIndex = 0;
    refIndex = 0;
    return find(CreatePage(), (node) => node.type === "form").props;
  }

  function submit(form) {
    let prevented = false;
    form.onSubmit({ preventDefault() { prevented = true; } });
    if (prevented) return false;
    const draft = new FormData();
    draft.set("content", values[2]);
    draft.set("locationTag", values[3]);
    form.action(draft);
    return true;
  }

  const first = renderForm();
  assert.equal(submit(first), true);
  assert.equal(submit(first), false);
  assert.equal(renderForm()["aria-busy"], true);
  assert.equal((await request).code, "UPLOAD_FAILED");
  const afterUploadError = renderForm();
  assert.equal(afterUploadError["aria-busy"], false);
  assert.equal(afterUploadError.children.at(-2).props.role, "alert");
  assert.equal(afterUploadError.children.at(-2).props.children, "Storage unavailable");
  assert.equal(find(afterUploadError.children, (node) => node.type === "textarea").props.value, "Draft caption");
  assert.equal(publishAttempts, 0);

  assert.equal(submit(afterUploadError), true);
  assert.equal((await request).ok, false);
  const afterPublishError = renderForm();
  assert.equal(afterPublishError["aria-busy"], false);
  assert.equal(find(afterPublishError.children, (node) => node.type === "textarea").props.disabled, false);
  assert.equal(submit(afterPublishError), true);
  assert.equal((await request).ok, true);
  const done = renderForm();
  assert.equal(done["aria-busy"], false);
  assert.equal(submit(done), false);
  assert.equal(uploads, 2);
  assert.equal(publishAttempts, 2);
});

test("simultaneous publishes, lost responses and cross-account UUID collisions preserve the original post", async () => {
  const inserts = [];
  const posts = new Map();
  let insertAttempts = 0;
  let canPost = true;
  let user = { id: "author" };
  const supabase = {
    auth: { getUser: async () => ({ data: { user } }) },
    rpc: async () => ({ data: { canPost, remaining: canPost ? 3 : 0 } }),
    from(table) {
      assert.equal(table, "Post");
      return {
        select: () => ({
          eq: (_column, id) => ({
            eq: (_ownerColumn, owner) => ({
              maybeSingle: async () => {
                const post = posts.get(id);
                return { data: post?.authorId === owner ? post : null, error: null };
              },
            }),
          }),
        }),
        insert(post) {
          return { select: () => ({
            single: async () => {
              insertAttempts++;
              if (posts.has(post.id)) return { data: null, error: { code: "23505", message: "Duplicate post" } };
              inserts.push(post);
              posts.set(post.id, post);
              return { data: post, error: null };
            },
          }) };
        },
      };
    },
  };
  const { createPostAction } = load("actions/profile.ts", {
    console: { error() {} },
    require(name) {
      if (name === "@supabase/ssr") return { createServerClient: () => supabase };
      if (name === "next/headers") return { cookies: async () => ({}) };
      if (name === "next/cache") return { revalidatePath() {} };
      if (name === "@zeal/database/server") return {};
      return require(name);
    },
  });
  const draft = new FormData();
  draft.set("publishRequestId", randomUUID());
  assert.equal((await createPostAction(null, draft)).code, "VALIDATION");
  draft.set("mediaUrls", "{");
  assert.equal((await createPostAction(null, draft)).code, "VALIDATION");
  draft.set("mediaUrls", JSON.stringify(["https://media.example.test/posts/photo.webp"]));
  const [first, concurrent] = await Promise.all([
    createPostAction(null, draft), createPostAction(null, draft),
  ]);
  assert.equal(first.ok, true);
  assert.equal(concurrent.ok, true);
  assert.equal(first.post.id, concurrent.post.id);
  assert.equal(insertAttempts, 2);
  // Simulate a client that lost the successful response before reaching its limit.
  canPost = false;
  assert.equal((await createPostAction(null, draft)).post.id, first.post.id);
  assert.equal(insertAttempts, 2);
  canPost = true;
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].content, "");
  assert.equal(inserts[0].mediaType, "image");
  assert.equal(inserts[0].authorId, "author");
  draft.delete("mediaUrls");
  draft.set("content", "Caption");
  user = { id: "another-author" };
  const foreign = await createPostAction(null, draft);
  assert.equal(foreign.ok, false);
  assert.equal(foreign.post, undefined);
  assert.equal(posts.get(first.post.id), first.post);
  assert.equal(inserts.length, 1);

  draft.set("publishRequestId", randomUUID());
  const independent = await createPostAction(null, draft);
  assert.equal(independent.ok, true);
  assert.notEqual(independent.post.id, first.post.id);
  assert.equal(inserts[1].mediaType, "text");
  user = null;
  assert.equal((await createPostAction(null, draft)).code, "UNAUTHORIZED");
  assert.equal(inserts.length, 2);
});
