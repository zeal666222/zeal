import fs from "node:fs";
import path from "node:path";

const root = "apps/web/app";
const pages = [];
function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name === "page.tsx") pages.push(p);
  }
}
walk(root);
pages.sort();

const rows = pages.map((p) => {
  const src = fs.readFileSync(p, "utf8");
  const rel = p.replaceAll("\\", "/").replace(/^apps\/web\/app/, "").replace(/\/page\.tsx$/, "") || "/";
  const isClient = /^\s*['"]use client['"]/m.test(src);
  const hasDynamic = /next\/dynamic/.test(src);
  const imgs = `${(src.match(/<Image\b/g) || []).length} Image / ${(src.match(/<img\b/g) || []).length} img`;
  const apis = Array.from(new Set(src.match(/\/api\/[a-zA-Z0-9_\-\/\[\]\$\{\}]+/g) || [])).slice(0, 4).join(", ") || "none";
  const cat = rel.startsWith("/admin/(consultant-portal)") ? "Consultant Studio"
    : rel.startsWith("/admin/(portal)") ? "Admin"
    : rel.startsWith("/admin") ? "Admin/Auth"
    : rel.startsWith("/consultant") ? "Consultant"
    : rel.startsWith("/services") || rel.startsWith("/ai-astrologers") ? "AI Service"
    : rel.startsWith("/white-label") ? "White-Label"
    : rel.startsWith("/chat") || rel.startsWith("/call") || rel.startsWith("/session") ? "Chat/Call"
    : "Public/User";
  return `| \`${rel}\` | ${cat} | ${isClient ? "Client" : "Server"} | ${hasDynamic ? "Yes" : "No"} | ${imgs} | ${apis} | Source Scanned |`;
});

const out = [
  "# ZEAL — Complete 118-Route Source Inventory",
  "",
  `**Date:** 2026-12-19 | **Total routes:** ${pages.length} | **Source code modified:** None`,
  "",
  "| Route | Category | Render | Dynamic | Images | APIs Detected | Status |",
  "| --- | --- | --- | --- | --- | --- | --- |",
  ...rows,
  "",
].join("\n");

fs.writeFileSync("docs/audits/ZEAL_118_ROUTE_INVENTORY.md", out);
console.log(`Wrote ${pages.length} routes to docs/audits/ZEAL_118_ROUTE_INVENTORY.md`);
