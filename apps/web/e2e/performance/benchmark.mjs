import fs from "node:fs";
import path from "node:path";
import { BASE_URL, VIEWPORTS, ROUTES, RUNS_PER_ROUTE } from "./routes.config.mjs";
import { collectPageMetrics, installLongTaskObserver, summarize } from "./metrics.mjs";

async function main() {
  let playwright;
  try {
    playwright = await import("playwright");
  } catch {
    console.error("[benchmark] Playwright is not installed. Run: npm install -D playwright && npx playwright install chromium");
    process.exitCode = 1;
    return;
  }

  const browser = await playwright.chromium.launch({ headless: true });
  const results = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    runsPerRoute: RUNS_PER_ROUTE,
    browserVersion: browser.version(),
    viewports: VIEWPORTS,
    routes: {},
  };

  try {
    for (const vp of VIEWPORTS) {
      for (const route of ROUTES) {
        const key = `${vp.name}:${route.id}`;
        if (route.authRequired && !process.env.ZEAL_BENCHMARK_COOKIE) {
          results.routes[key] = { status: "BLOCKED", reason: "No ZEAL_BENCHMARK_COOKIE provided" };
          continue;
        }
        const coldSamples = [];
        for (let i = 0; i < RUNS_PER_ROUTE; i++) {
          const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
          const page = await context.newPage();
          await installLongTaskObserver(page);
          const consoleErrors = [];
          const pageErrors = [];
          page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
          page.on("pageerror", (err) => pageErrors.push(err.message));

          await page.goto(`${BASE_URL}${route.path}`, { waitUntil: "networkidle" });
          const metrics = await collectPageMetrics(page);
          coldSamples.push({ ...metrics, consoleErrors: consoleErrors.length, pageErrors: pageErrors.length });
          await context.close();
        }
        results.routes[key] = {
          status: "PASS",
          rawCold: coldSamples,
          summaryCold: {
            ttfb: summarize(coldSamples.map((s) => s.ttfb)),
            fcp: summarize(coldSamples.map((s) => s.fcp)),
            lcp: summarize(coldSamples.map((s) => s.lcp)),
            cls: summarize(coldSamples.map((s) => s.cls)),
            domContentLoaded: summarize(coldSamples.map((s) => s.domContentLoaded)),
            loadEvent: summarize(coldSamples.map((s) => s.loadEvent)),
            jsTransferBytes: summarize(coldSamples.map((s) => s.jsTransferBytes)),
            totalTransferBytes: summarize(coldSamples.map((s) => s.totalTransferBytes)),
          },
        };
      }
    }
  } finally {
    await browser.close();
  }

  const outDir = path.resolve(process.cwd(), "docs/audits/results");
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, "zeal-performance-results.json");
  fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
  console.log(`[benchmark] Saved results to ${outFile}`);
}

main();
