import { chromium } from "playwright";

const BASE_URL = (process.env.STAGING_BASE_URL ?? "").replace(/\/$/, "");
const CONFIRMED = process.env.STAGING_CONFIRMED === "true";
const EMAIL_A = process.env.CONSULTANT_A_EMAIL ?? "";
const PASSWORD_A = process.env.CONSULTANT_A_PASSWORD ?? "";

const ACTIVE_ROUTES = [
  "/admin/consultant/dashboard",
  "/admin/consultant/availability",
  "/admin/consultant/bookings",
  "/admin/consultant/chat",
  "/admin/consultant/clients",
  "/admin/consultant/earnings",
  "/admin/consultant/pricing",
  "/admin/consultant/services",
  "/admin/consultant/settings",
  "/admin/consultant/visibility",
];

const VIEWPORTS = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1366, height: 768 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
];

if (!BASE_URL || !CONFIRMED || /^https:\/\/(www\.)?zealer\.co\.in/i.test(BASE_URL)) {
  console.error("Refusing to run: set STAGING_BASE_URL to an isolated staging/local URL and STAGING_CONFIRMED=true.");
  process.exit(1);
}
if (!EMAIL_A || !PASSWORD_A) {
  console.error("Missing CONSULTANT_A_EMAIL / CONSULTANT_A_PASSWORD.");
  process.exit(1);
}

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ viewport: VIEWPORTS[1] });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
  });

  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
  await page.fill('input[type="email"]', EMAIL_A);
  await page.fill('input[type="password"]', PASSWORD_A);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/admin\/consultant\/dashboard/, { timeout: 15000 });

  for (const route of ACTIVE_ROUTES) {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    console.log(`${route} -> overflow=${hasHorizontalOverflow}`);
  }

  for (const vp of VIEWPORTS) {
    await page.setViewportSize(vp);
    await page.goto(`${BASE_URL}/admin/consultant/dashboard`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    console.log(`viewport ${vp.width}x${vp.height} -> overflow=${overflow}`);
  }

  console.log(`errors=${errors.length}`);
  if (errors.length) {
    for (const e of errors) console.error(e);
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
