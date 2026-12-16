// Loopback-free Chromium harness. Playwright intercepts every request.
// Auth, Storage and Realtime are fixtures. The customer and consultant
// components, Human Chat hooks, composer, and CSS are the application code.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import sharp from "sharp";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.ZEAL_BROWSER_PLAYWRIGHT ?? "playwright-core");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const origin = "https://zeal-human-chat.fixture.invalid";
const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const [room, customer, consultant, outsider] = [id(1), id(2), id(3), id(4)];
const consultantId = id(5);

const boundaries = {
  "next/navigation": `const params = new URLSearchParams(); export const useSearchParams = () => params;
    export const usePathname = () => location.pathname;
    export const useRouter = () => ({ push: (path) => location.assign(path), replace() {}, back() {}, refresh() {} });`,
  "next/link": `import React from "react"; export default (props) => React.createElement("a", props);`,
  "next/image": `import React from "react"; export default (props) => React.createElement("img", props);`,
  "@/components/providers/SupabaseAuthProvider": `
    import { useSyncExternalStore } from "react";
    const subscribe = (listener) => {
      window.addEventListener("fixture:auth", listener);
      return () => window.removeEventListener("fixture:auth", listener);
    };
    export function useAuth() {
      const id = useSyncExternalStore(subscribe, () => globalThis.fixtureActor);
      return { user: id ? { id } : null, isLoading: false };
    }`,
  "@zeal/realtime": `
    import { useEffect, useCallback, useRef } from "react";
    export const channels = new Proxy({}, {get: (_, name) => (id) => name + ":" + id});
    export const useConnection = () => ({ state: "connected", isConnected: true });
    export const onConnectionStateChange = (handler) => {
      const online = () => handler("connected");
      window.addEventListener("online", online);
      return () => window.removeEventListener("online", online);
    };
    export function useChannel({channel, event, onMessage}) {
      const callback = useRef(onMessage);
      callback.current = onMessage;
      useEffect(() => {
        if (!channel) return;
        const listener = ({detail}) => {
          if (detail.channel === channel && detail.event === event) callback.current(detail.payload);
        };
        window.addEventListener("fixture:message", listener);
        return () => window.removeEventListener("fixture:message", listener);
      }, [channel, event]);
    }
    export function usePresence(topic, user, onSync) {
      const callback = useRef(onSync);
      callback.current = onSync;
      const track = useCallback((state) => {
        if (topic) void fetch("/fixture/presence", { method: "POST", body: JSON.stringify(state) }).catch(() => {});
      }, [topic]);
      useEffect(() => {
        if (!topic) return;
        const listener = ({detail}) => callback.current(detail);
        window.addEventListener("fixture:presence", listener);
        track({ typing: false });
        return () => window.removeEventListener("fixture:presence", listener);
      }, [topic, track, user]);
      return { track };
    }`,
};

const bundle = (await build({
  absWorkingDir: root, bundle: true, write: false, platform: "browser", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  tsconfig: resolve(root, "apps/web/tsconfig.json"),
  stdin: {
    resolveDir: root, loader: "tsx",
    contents: `
      import {createRoot} from "react-dom/client";
      import {ChatInterface} from "./apps/web/components/session/ChatInterface";
      import {ChatRoom} from "./apps/web/components/admin/chat/ChatRoom";
      import {InstagramInboxList} from "./apps/web/components/chat/InstagramInboxList";
      import Studio from "./apps/web/app/admin/(consultant-portal)/consultant/dashboard/page";
      import Services from "./apps/web/app/admin/(consultant-portal)/consultant/services/page";
      import Schedule from "./apps/web/app/admin/(consultant-portal)/consultant/availability/page";
      import Settings from "./apps/web/app/admin/(consultant-portal)/consultant/settings/page";
      const common = { conversationId: "${room}" };
      const view = location.pathname === "/admin/consultant/dashboard" ? <Studio />
        : location.pathname === "/admin/consultant/services" ? <Services />
        : location.pathname === "/admin/consultant/availability" ? <Schedule />
        : location.pathname === "/admin/consultant/settings" ? <Settings />
        : location.pathname === "/chat"
        ? <InstagramInboxList currentUserId="${customer}" initialConversations={[]} />
        : location.pathname === "/consultant"
        ? <ChatRoom {...common} currentUserId="${consultant}" partnerId="${customer}" partnerName="Customer" />
        : <ChatInterface {...common} currentUserId="${customer}" partnerId="${consultant}" partnerName="Consultant" />;
      createRoot(document.getElementById("app")).render(view);
    `,
  },
  plugins: [{
    name: "browser-fixtures",
    setup(builder) {
      builder.onResolve({ filter: /.*/ }, ({ path }) => Object.hasOwn(boundaries, path)
        ? { path, namespace: "fixture" } : undefined);
      builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) =>
        ({ contents: boundaries[path], resolveDir: root }));
    },
  }],
})).outputFiles[0].text;
const tailwindConfig = require("../tailwind.config.js");
const css = (await postcss([tailwindcss({
  ...tailwindConfig,
  content: [
    resolve(root, "apps/web/components/{session,admin/chat,chat}/**/*.tsx"),
    resolve(root, "packages/ui/src/**/*.tsx"),
  ],
})]).process("@tailwind base; @tailwind components; @tailwind utilities;", { from: undefined })).css;

const messages = Array.from({ length: 55 }, (_, index) => ({
  id: id(100 + index), conversationId: room, senderId: index % 2 ? consultant : customer,
  type: "text", content: "Seed message " + (100 + index), createdAt: new Date(1700000000000 + index * 1000).toISOString(),
}));
const presence = {};
const read = new Map();
const uploads = new Map();
const uploadAttempts = [];
const clients = [];
const preview = await sharp({create: { width: 4, height: 4, channels: 3, background: "orange" }}).png().toBuffer();
let loseNextSend = false;
let missed = 0;
let studioOnline = false;
let savedServices = [];
let savedSchedule = {};
let studioProfile = { bio: "A consultant profile for the Studio browser fixture.", perMinuteRate: 0, category: "tarot" };
const customerSendIds = [];
const conversationRequests = [];

async function relay(event, detail) {
  await Promise.all(clients.filter(({ page, paused }) => !paused && !page.isClosed()).map(({ page }) =>
    page.evaluate(({ event, detail }) => window.dispatchEvent(new CustomEvent(event, { detail })), { event, detail })));
}

const browser = await chromium.launch({ executablePath: process.env.ZEAL_TEST_CHROME, headless: true,
  args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND", "--no-proxy-server"] });
const errors = [];
async function actor(initial, path, viewport) {
  const context = await browser.newContext({ viewport, serviceWorkers: "block" });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  const client = { context, page, paused: false };
  clients.push(client);
  const switchActor = async (next) => {
    await context.clearCookies();
    if (next) await context.addCookies([{ name: "actor", value: next, url: origin, secure: true }]);
    await context.addInitScript((id) => { globalThis.fixtureActor = id; }, next);
    if (page.url().startsWith(origin)) {
      await page.evaluate((id) => {
        globalThis.fixtureActor = id;
        window.dispatchEvent(new Event("fixture:auth"));
      }, next);
    }
  };
  await switchActor(initial);
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    const headers = await request.allHeaders();
    const user = /(?:^|; )actor=([^;]+)/.exec(headers.cookie ?? "")?.[1];
    const participant = user === customer || user === consultant;
    const method = request.method();
    const json = (value, status = 200) => route.fulfill({ json: value, status, headers: { "cache-control": "private, no-store" } });
    if (url.pathname === "/app.js") return route.fulfill({ contentType: "text/javascript", body: bundle });
    if (url.pathname === "/app.css") return route.fulfill({ contentType: "text/css", body: css });
    if (["/customer", "/consultant", "/chat", "/chat/" + room, "/admin/consultant/dashboard",
      "/admin/consultant/services", "/admin/consultant/availability", "/admin/consultant/settings"].includes(url.pathname)) return route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><main id="app" class="h-screen"></main><script src="/app.js"></script>',
    });
    if (!participant) return json({ error: "Conversation unavailable" }, user ? 404 : 401);
    if (url.pathname === "/api/consultants/service-catalog") {
      return json({ groups: [{ categoryId: "tarot", categoryName: "Tarot", services: [
        { id: id(15), name: "Oracle Cards", slug: "oracle-cards", parent_category: "tarot" },
      ] }] });
    }
    if (url.pathname.startsWith("/api/consultant-portal/") &&
        !url.pathname.startsWith("/api/consultant-portal/chat/")) {
      if (user !== consultant) return json({}, 403);
      if (url.pathname.endsWith("/pulse")) {
        return json({ consultant: { ...studioProfile, id: consultant, name: "Available expert", is_online: studioOnline } });
      }
      if (url.pathname.endsWith("/bookings")) return json({ bookings: [] });
      if (url.pathname.endsWith("/online")) {
        studioOnline = request.postDataJSON().is_online;
        return json({ success: true, is_online: studioOnline });
      }
      if (url.pathname.endsWith("/services")) {
        if (method === "PUT") {
          savedServices = request.postDataJSON().services;
          return json({ success: true });
        }
        return json({ services: savedServices.map(({ slug }) => ({ Service: { slug } })) });
      }
      if (url.pathname.endsWith("/availability")) {
        if (method === "PUT") savedSchedule = request.postDataJSON().availability;
        return json({ availability: savedSchedule, bufferMinutes: 10 });
      }
      if (url.pathname.endsWith("/profile") && method === "PATCH") {
        const profile = request.postDataJSON();
        assert.ok(!Object.hasOwn(profile, "perMinuteRate"));
        assert.ok(!Object.hasOwn(profile, "services"));
        studioProfile = { ...studioProfile, ...profile };
        return json({ success: true });
      }
    }
    if (url.pathname === "/api/chat/conversations") {
      if (method === "GET") return json({ items: [] });
      conversationRequests.push({ user, body: request.postDataJSON() });
      return json({ conversationId: room, isAI: false });
    }
    if (url.pathname === "/api/explore/consultants") {
      assert.equal(url.searchParams.get("human"), "true");
      assert.equal(url.searchParams.get("online"), "true");
      return json({ consultants: [
      { id: id(6), name: "AI fixture", is_online: true, isAI: true },
      { id: id(7), name: "Offline fixture", is_online: false, isAI: false },
      ...(studioOnline ? [{ id: consultantId, userId: consultant, name: "Available expert", is_online: true, isAI: false }] : []),
      ], total: 3 });
    }
    if (url.pathname === "/api/users/me/profile") return json({ user: { id: user } });
    if (url.pathname === "/api/consultants/" + consultantId + "/status") return json({
      id: consultantId, userId: consultant, name: "Available expert", is_online: true, isAI: false, perMinuteRate: 0,
    });
    if (url.pathname === "/api/wallet/balance") return json({ wallet: { balance: 0 } });
    if (url.pathname.endsWith("/presence")) {
      presence[user] = [request.postDataJSON()];
      await json({});
      await relay("fixture:presence", presence);
      return;
    }
    if (url.pathname.endsWith("/messages")) {
      if (method === "GET") {
        const before = url.searchParams.get("beforeId");
        const end = before ? messages.findIndex((message) => message.id === before) : messages.length;
        const start = Math.max(0, end - Number(url.searchParams.get("limit")));
        return json({ messages: messages.slice(start, end), hasMore: start > 0 });
      }
      const { content, messageId, attachmentIds } = request.postDataJSON();
      if (user === customer) customerSendIds.push(messageId);
      let message = messages.find(({ id }) => id === messageId);
      if (!message) {
        const attachments = attachmentIds.map((key) => {
          const uploaded = uploads.get(key);
          assert.equal(uploaded.owner, user);
          uploaded.linked = true;
          return uploaded.file;
        });
        message = { id: messageId, content: content || "[Attachment]", conversationId: room,
          senderId: user, createdAt: new Date().toISOString(), type: "text", attachments };
        messages.push(message);
      }
      if (loseNextSend) {
        loseNextSend = false;
        return route.abort();
      }
      await json({ message });
      const { attachments, ...record } = message;
      await relay("fixture:message", { channel: "roomMessages:" + room, event: "INSERT", payload: { type: "INSERT", record } });
      return;
    }
    if (url.pathname.endsWith("/read")) {
      if (method === "POST") {
        const message = messages.find(({ id }) => id === request.postDataJSON().messageId);
        if (message) read.set(user, { lastReadAt: message.createdAt, lastReadMessageId: message.id });
        return json({ success: true });
      }
      return json({ participants: [...read].map(([userId, cursor]) => ({ userId, ...cursor })) });
    }
    if (url.pathname.endsWith("/attachments")) {
      if (method === "POST") {
        const form = await new Response(request.postDataBuffer(), { headers: { "content-type": headers["content-type"] } }).formData();
        const raw = form.get("file"), key = form.get("id");
        const repeated = uploadAttempts.some((attempt) => attempt.key === key);
        uploadAttempts.push({ key, name: raw.name });
        if (raw.name === "retry.txt" && !repeated) return json({ error: "Fixture upload failed. Retry." }, 503);
        const file = { id: key, name: raw.name, mime: raw.type, size: raw.size };
        uploads.set(key, { file, owner: user, bytes: Buffer.from(await raw.arrayBuffer()), linked: false });
        return json({ attachment: file });
      }
      const uploaded = uploads.get(url.searchParams.get("attachment"));
      if (!uploaded?.linked) return json({ error: "Attachment unavailable" }, 404);
      return route.fulfill({ body: uploaded.bytes, contentType: uploaded.file.mime,
        headers: { "cache-control": "private, no-store",
          "content-disposition": (url.searchParams.has("download") ? "attachment" : "inline") + '; filename="' + uploaded.file.name + '"' } });
    }
    return json({}, 404);
  });
  if (path) await page.goto(origin + path);
  return { ...client, switchActor, pause: (paused) => { client.paused = paused; } };
}

try {
  const studio = await actor(consultant, "/admin/consultant/dashboard", { width: 1200, height: 900 });
  await studio.page.getByRole("link", { name: "Manage services" }).click();
  await studio.page.getByRole("button", { name: "Oracle Cards" }).click();
  await studio.page.getByRole("button", { name: "Save (1 selected)" }).click();
  await studio.page.getByRole("button", { name: "Saved" }).waitFor();
  await studio.page.reload();
  assert.equal(await studio.page.getByRole("button", { name: "Oracle Cards" }).getAttribute("aria-pressed"), "true");
  assert.deepEqual(savedServices, [{ slug: "oracle-cards" }]);
  await studio.page.goto(origin + "/admin/consultant/availability");
  await studio.page.getByRole("button", { name: "Add", exact: true }).first().click();
  await studio.page.getByRole("button", { name: "Save changes" }).click();
  await studio.page.getByRole("button", { name: "Saved" }).waitFor();
  assert.deepEqual(savedSchedule.monday, [{ start: "09:00", end: "12:00" }]);
  await studio.page.reload();
  assert.equal(await studio.page.locator('input[type="time"]').first().inputValue(), "09:00");
  await studio.page.goto(origin + "/admin/consultant/settings");
  await studio.page.getByRole("heading", { name: "Settings" }).waitFor();
  await studio.page.locator("textarea").first().fill("An updated biography for the consultant.");
  await studio.page.getByRole("button", { name: /Save.*(Profile|Changes)/i }).click();
  await studio.page.getByRole("button", { name: /Saved/i }).waitFor();
  assert.equal(studioProfile.bio, "An updated biography for the consultant.");
  assert.deepEqual(savedServices, [{ slug: "oracle-cards" }]);
  await studio.page.goto(origin + "/admin/consultant/dashboard");
  const inbox = await actor(customer, "/chat", { width: 1200, height: 900 });
  await inbox.page.getByRole("button", { name: "Experts", exact: true }).click();
  await inbox.page.getByText("Browse Consultants", { exact: true }).click();
  await Promise.race([
    inbox.page.waitForURL("**/explore#consultants"),
    inbox.page.getByRole("heading", { name: "Browse Experts" }).waitFor(),
  ]);
  assert.equal(inbox.page.url(), origin + "/chat", "Browsing experts must keep the customer in Chat");
  await inbox.page.getByRole("button", { name: "Back to conversations" }).click();
  await inbox.page.getByRole("button", { name: "Browse Experts" }).click();
  await inbox.page.getByText("No human consultants are online right now.", { exact: false }).waitFor();
  await studio.page.getByRole("button", { name: /Currently Offline/ }).click();
  await studio.page.getByRole("button", { name: /Accepting Sessions/ }).waitFor();
  await inbox.page.getByRole("button", { name: "Refresh", exact: true }).click();
  await inbox.page.getByRole("button", { name: "Chat with Available expert" }).waitFor();
  assert.equal(await inbox.page.getByText("AI fixture", { exact: true }).count(), 0);
  assert.equal(await inbox.page.getByText("Offline fixture", { exact: true }).count(), 0);
  await inbox.page.getByRole("button", { name: "Chat with Available expert" }).click();
  await inbox.page.waitForURL(origin + "/chat/" + room);
  await inbox.page.getByRole("textbox", { name: "Message Consultant" }).waitFor();
  assert.deepEqual(conversationRequests, [{ user: customer, body: { partnerId: consultant, isAI: false } }]);
  assert.deepEqual(errors, []);
  console.log("PASS consultant saves services, schedule and profile, goes online, and a signed-in customer opens a conversation");
  clients.splice(clients.findIndex(({ context }) => context === inbox.context), 1);
  await inbox.context.close();

  const buyer = await actor(customer, "/customer", { width: 390, height: 844 });
  const guide = await actor(consultant, "/consultant", { width: 1280, height: 900 });
  const stranger = await actor(outsider, "/customer", { width: 900, height: 700 });
  const visible = async (page, text) => page.getByText(text, { exact: true }).first().waitFor();
  const buyerComposer = buyer.page.getByRole("textbox", { name: "Message Consultant" });
  const guideComposer = guide.page.getByPlaceholder("Type your message…");
  await visible(buyer.page, "Seed message 154");
  await visible(guide.page, "Seed message 154");
  await buyer.page.getByRole("button", { name: "Load older messages" }).click();
  await visible(buyer.page, "Seed message 100");
  await buyerComposer.fill("Customer live message");
  await visible(guide.page, "typing…");
  await buyer.page.getByRole("button", { name: "Send message" }).click();
  await visible(guide.page, "Customer live message");
  await visible(guide.page, "In this chat");
  await guideComposer.fill("Guide live message");
  await guide.page.getByRole("button", { name: "Send", exact: true }).click();
  await visible(buyer.page, "Guide live message");
  await visible(guide.page, "Seen");
  console.log("PASS two-account messaging, typing, presence, read receipts and earlier history");

  guide.pause(true);
  for (let i = 0; i < 3; i++) {
    messages.push({ id: randomUUID(), conversationId: room, senderId: customer, type: "text",
      content: "Missed message " + ++missed, createdAt: new Date(Date.now() + i).toISOString() });
  }
  assert.equal(await guide.page.getByText("Missed message 3", { exact: true }).count(), 0);
  guide.pause(false);
  await guide.page.evaluate(() => window.dispatchEvent(new Event("online")));
  await visible(guide.page, "Missed message 3");
  await guide.page.reload();
  await visible(guide.page, "Missed message 1");
  console.log("PASS missed broadcasts recovered after reconnect and reload");

  const image = { name: "private.png", mimeType: "image/png", buffer: preview };
  const retry = { name: "retry.txt", mimeType: "text/plain", buffer: Buffer.from("fixture") };
  await buyer.page.locator('input[type="file"]').setInputFiles([image, retry]);
  await buyer.page.getByRole("button", { name: "Send message" }).click();
  await visible(buyer.page, "Fixture upload failed. Retry.");
  loseNextSend = true;
  await buyer.page.getByRole("button", { name: "Retry send" }).click();
  await buyer.page.getByRole("button", { name: "Retry send" }).waitFor();
  await buyer.page.getByRole("button", { name: "Retry send" }).click();
  await guide.page.getByRole("img", { name: "private.png" }).waitFor();
  await guide.page.waitForFunction(() => document.querySelector('img[alt="private.png"]')?.naturalWidth === 4);
  assert.deepEqual(uploadAttempts.map(({ name }) => name), ["private.png", "retry.txt", "retry.txt"]);
  assert.equal(customerSendIds.at(-1), customerSendIds.at(-2));
  const link = guide.page.getByRole("link", { name: "private.png" });
  const copied = origin + await link.getAttribute("href");
  const [download] = await Promise.all([guide.page.waitForEvent("download"), link.click()]);
  assert.equal(download.suggestedFilename(), "private.png");
  const copiedStatus = () => stranger.page.evaluate(async (url) => (await fetch(url)).status, copied);
  assert.equal(await copiedStatus(), 404);
  await stranger.switchActor(null);
  assert.equal(await copiedStatus(), 401);
  await guide.page.locator('input[type="file"]').setInputFiles({ ...retry, name: "reply.txt" });
  await guide.page.getByRole("button", { name: "Send", exact: true }).click();
  await buyer.page.getByRole("link", { name: "reply.txt" }).waitFor();
  assert.equal(await buyer.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  console.log("PASS attachment-only sends from both roles, upload/send retries, preview, download and copied URL denial");

  await buyer.page.locator('input[type="file"]').setInputFiles(image);
  await buyer.switchActor(outsider);
  await visible(buyer.page, "This conversation is unavailable for the current account.");
  assert.equal(await buyer.page.getByRole("link", { name: "private.png" }).count(), 0);
  await buyer.switchActor(customer);
  await visible(buyer.page, "Guide live message");
  assert.equal(await buyer.page.getByRole("list", { name: "Selected files" }).count(), 0);
  assert.deepEqual(errors, []);
  console.log("PASS account switching clears the previous transcript and draft; mobile viewport has no horizontal overflow");
} finally {
  await Promise.all(clients.map(({ context }) => context.unrouteAll({ behavior: "ignoreErrors" })));
  await browser.close();
}
