import { chromium } from "playwright";
import { installLongTaskObserver } from "./metrics.mjs";

const BASE_URL = process.env.ZEAL_BENCHMARK_BASE_URL || "http://127.0.0.1:3005";

async function measureNav(browser, from, to) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await installLongTaskObserver(page);

  await page.goto(`${BASE_URL}${from}`, { waitUntil: "networkidle" });
  const before = await page.evaluate(() => ({
    resCount: performance.getEntriesByType("resource").length,
    jsBytes: performance
      .getEntriesByType("resource")
      .filter((r) => r.initiatorType === "script" || r.name.endsWith(".js"))
      .reduce((acc, r) => acc + (r.transferSize || 0), 0),
    ltCount: window.__zealLongTasks?.count ?? null,
    ltMs: window.__zealLongTasks?.totalMs ?? null,
  }));

  const link = page.locator(`a[href="${to}"]`).first();
  const t0 = Date.now();
  await link.click();
  await page.waitForURL(`**${to}`);
  await page.waitForLoadState("networkidle");
  const navMs = Date.now() - t0;

  const after = await page.evaluate(() => ({
    resCount: performance.getEntriesByType("resource").length,
    jsBytes: performance
      .getEntriesByType("resource")
      .filter((r) => r.initiatorType === "script" || r.name.endsWith(".js"))
      .reduce((acc, r) => acc + (r.transferSize || 0), 0),
    ltCount: window.__zealLongTasks?.count ?? null,
    ltMs: window.__zealLongTasks?.totalMs ?? null,
  }));

  await context.close();
  return {
    journey: `${from} -> ${to}`,
    navMs,
    newRequests: after.resCount - before.resCount,
    addedJsBytes: after.jsBytes - before.jsBytes,
    addedLongTasks: before.ltCount !== null && after.ltCount !== null ? after.ltCount - before.ltCount : null,
    addedLongTaskMs: before.ltMs !== null && after.ltMs !== null ? Math.round(after.ltMs - before.ltMs) : null,
    errors: errors.length,
  };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    const results = [];
    for (const [from, to] of [["/", "/explore"], ["/services", "/services/tarot"]]) {
      try {
        results.push(await measureNav(browser, from, to));
      } catch (err) {
        results.push({ journey: `${from} -> ${to}`, status: "FAIL", error: String(err.message || err).split("\n")[0] });
      }
    }
    console.log(JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
  }
}

main();
