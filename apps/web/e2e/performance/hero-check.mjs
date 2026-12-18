import { chromium } from "playwright";

const BASE_URL = process.env.ZEAL_BENCHMARK_BASE_URL || "http://127.0.0.1:3005";

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    const viewports = [
      { name: "desktop", width: 1440, height: 900 },
      { name: "tablet", width: 768, height: 1024 },
      { name: "mobile", width: 390, height: 844 },
    ];
    const results = [];
    for (const vp of viewports) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();
      await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
      const report = await page.evaluate(() => {
        const link = document.querySelector('a[href="/explore"]');
        const img = document.querySelector('img[alt="Guna Milan artwork"]');
        if (!link) return { error: "link not found" };
        const lr = link.getBoundingClientRect();
        const ir = img ? img.getBoundingClientRect() : null;
        const cx = lr.left + lr.width / 2;
        const cy = lr.top + lr.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        return {
          linkRect: { x: Math.round(lr.x), y: Math.round(lr.y), w: Math.round(lr.width), h: Math.round(lr.height) },
          imgRect: ir ? { x: Math.round(ir.x), y: Math.round(ir.y), w: Math.round(ir.width), h: Math.round(ir.height) } : null,
          hitTag: hit?.tagName,
          isSameOrDescendant: Boolean(hit && (hit === link || link.contains(hit))),
          horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
        };
      });
      results.push({ viewport: vp.name, ...report });
      await context.close();
    }
    console.log(JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
  }
}

main();
