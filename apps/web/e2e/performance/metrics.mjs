export function summarize(values) {
  const clean = values.filter((v) => typeof v === "number" && Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  const median = clean.length % 2 === 0 ? (clean[mid - 1] + clean[mid]) / 2 : clean[mid];
  return {
    count: clean.length,
    min: Number(clean[0].toFixed(2)),
    median: Number(median.toFixed(2)),
    max: Number(clean[clean.length - 1].toFixed(2)),
  };
}

export async function installLongTaskObserver(page) {
  await page.addInitScript(() => {
    window.__zealLongTasks = { supported: false, count: 0, totalMs: 0 };
    try {
      const po = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__zealLongTasks.count += 1;
          window.__zealLongTasks.totalMs += entry.duration;
        }
      });
      po.observe({ type: "longtask", buffered: true });
      window.__zealLongTasks.supported = true;
    } catch {
      window.__zealLongTasks.supported = false;
    }
  });
}

export async function collectPageMetrics(page) {
  return page.evaluate(async () => {
    const nav = performance.getEntriesByType("navigation")[0];
    const resources = performance.getEntriesByType("resource");
    const paint = performance.getEntriesByType("paint");
    const fcp = paint.find((p) => p.name === "first-contentful-paint")?.startTime ?? null;

    let lcp = null;
    let cls = 0;
    try {
      const lcpEntries = await new Promise((resolve) => {
        const list = [];
        const po = new PerformanceObserver((entryList) => list.push(...entryList.getEntries()));
        po.observe({ type: "largest-contentful-paint", buffered: true });
        setTimeout(() => { po.disconnect(); resolve(list); }, 50);
      });
      if (lcpEntries.length) lcp = lcpEntries[lcpEntries.length - 1].startTime;
    } catch { /* unavailable */ }
    let longTaskCount = null;
    let longTaskMs = null;
    const lt = window.__zealLongTasks;
    if (lt && lt.supported) {
      longTaskCount = lt.count;
      longTaskMs = Number(lt.totalMs.toFixed(2));
    }
    try {
      const layoutShifts = performance.getEntriesByType("layout-shift");
      for (const e of layoutShifts) {
        if (!e.hadRecentInput) cls += e.value;
      }
    } catch { /* unavailable */ }

    let jsTransferBytes = 0;
    let totalTransferBytes = 0;
    for (const r of resources) {
      const bytes = r.transferSize || 0;
      totalTransferBytes += bytes;
      if (r.initiatorType === "script" || (r.name && r.name.endsWith(".js"))) {
        jsTransferBytes += bytes;
      }
    }

    return {
      ttfb: nav ? nav.responseStart - nav.requestStart : null,
      domContentLoaded: nav ? nav.domContentLoadedEventEnd - nav.startTime : null,
      loadEvent: nav ? nav.loadEventEnd - nav.startTime : null,
      fcp,
      lcp,
      cls: Number(cls.toFixed(6)),
      inp: null, // Only populate from genuine Event Timing interaction runs
      longTaskCount,
      longTaskMs: typeof longTaskMs === "number" ? Number(longTaskMs.toFixed(2)) : null,
      jsTransferBytes,
      totalTransferBytes,
    };
  });
}
