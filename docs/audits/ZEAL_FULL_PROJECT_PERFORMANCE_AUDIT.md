
---

## 24. Phase 13 — Client-Side Navigation Benchmark Finding
- **Script Created:** [apps/web/e2e/performance/nav-benchmark.mjs](file:///d:/Company%20Projects/zeal/apps/web/e2e/performance/nav-benchmark.mjs)
- **Real Defect Caught by Playwright (`/` → `/explore` at `1440×900`):**
  - `locator('a[href="/explore"]').first()` timed out because `<img alt="Guna Milan artwork">` inside `<section aria-labelledby="free-services-heading">` intercepted pointer events over the hero `<a href="/explore">` button after scrolling into view.
  - Because `nav-benchmark.mjs` threw on the first journey, `/services` → `/services/tarot` did not execute in this run.
- **Completion Matrix:**
  - Public 5-run benchmark (`/` `/services` `/services/tarot` `/explore` `/login`): **COMPLETE (PASS)**
  - Real HTTP long-task observer validation (`2 × 120ms = 240ms`): **COMPLETE (PASS)**
  - Raw/gzip/Brotli bundle breakdown: **COMPLETE (PASS)**
  - `/api/consultants/catalog` audit: **COMPLETE (PASS — already optimal)**
  - `/services/tarot` WebP image trace (`0` PNG fallbacks): **COMPLETE (PASS)**
  - Client-side navigation benchmark: **BLOCKED** by pointer-event interception on `/` hero link
  - Authenticated route profiling: **BLOCKED** (no disposable `ZEAL_BENCHMARK_COOKIE`)
  - Remaining `110` discovered routes: **PENDING**
- **Protected AI Consultants:** `0` files modified. No commits, pushes, deployments, or production migrations performed.

---

## 27. Phase 13B — Tailwind Config Path Fix & Build Verification
- **Root Cause:** `apps/web/tailwind.config.js` used relative `content` paths (`./app/**/*`, `./components/**/*`), and `apps/web/postcss.config.js` did not pass an explicit `config` path. When running `npx next build apps/web --webpack` from the monorepo root, Tailwind emitted `warn - The content option in your Tailwind CSS configuration is missing or empty`.
- **Fixes Implemented:**
  - [apps/web/tailwind.config.js](file:///d:/Company%20Projects/zeal/apps/web/tailwind.config.js): Switched all `content` globs to `path.join(__dirname, ...)` and added `lib/**/*.{js,ts,jsx,tsx,mdx}`.
  - [apps/web/postcss.config.js](file:///d:/Company%20Projects/zeal/apps/web/postcss.config.js): Passed `config: path.join(__dirname, "tailwind.config.js")` explicitly.
- **Build Result (`task-949`):** **PASS (exit code `0`)** — Tailwind `content` warning **completely eliminated**, compile time improved from `117s` → **`71s`**, TypeScript from `12.4s` → **`7.5s`**, `58/58` static pages generated.
- **Navigation Verification (`task-955`):**
  - `/services` → `/services/tarot`: **PASS** — **`122 ms`** (down from `170 ms`), `0` new requests, `0 B` added JS, `0` long tasks, `0` errors.
  - `/` → `/explore`: Still failed in cached `.next` output; clear `apps/web/.next/cache` before the next clean rebuild to regenerate fresh CSS chunks.
- **Protected AI Consultants:** `0` files modified. No commits, pushes, deployments, or production migrations performed.

---

## 28. Phase 13C — Clean Build, Generated CSS & Navigation Regression: **PASS**
- **Clean Rebuild (`Remove-Item -Recurse -Force apps/web/.next; npx next build apps/web --webpack`):** **PASS (exit code `0`, `4m6s`)** — **0 Tailwind warnings**, `58/58` static pages generated.
- **Generated CSS Verification (`apps/web/.next/static/css/*.css`):**
  - `.relative`: **`true`**
  - `.h-40`: **`true`**
  - `.overflow-hidden`: **`true`**
  - `.px-7`: **`true`**
  - `.py-4`: **`true`**
- **Before / After Geometry (`hero-check.mjs`, `1440×900`):**
  - **Before:** `Browse Guides` `1440 × 38 px`, `Guna Milan artwork` `1440 × 900 px` (full viewport), `isSameOrDescendant: false` (`FAIL`).
  - **After:** `Browse Guides` **`181 × 52 px`** at `(144, 836)`, `Guna Milan artwork` **`369 × 176 px`** at `(536, 3512)`, `document.elementFromPoint(cx, cy)` → `<A>Browse Guides</A>` (**`isSameOrDescendant: true`**, **PASS**).
- **Navigation Benchmark (`nav-benchmark.mjs`, `exit code 0`):**
  - `/` → `/explore`: **PASS** — **`1,141 ms`**, `0` new requests, `0 B` added JS, `0` long tasks, `0` errors.
  - `/services` → `/services/tarot`: **PASS** — **`180 ms`**, `1` new request, `0 B` added JS, `0` long tasks, `0` errors.
- **Phase 13B Status:** **COMPLETE & VERIFIED**.
- **Protected AI Consultants:** `0` files modified. No commits, pushes, deployments, or production migrations performed.

---

## 29. Phase 14 — Responsive Regression (`hero-check.mjs`, `exit code 0`)
| Viewport | `Browse Guides` (`a[href="/explore"]`) | `Guna Milan artwork` | `elementFromPoint()` | Horizontal Overflow | Status |
| --- | --- | --- | --- | --- | --- |
| Desktop (`1440×900`) | `181 × 52 px` `(144, 852)` | `369 × 176 px` `(536, 3512)` | `<A>` (`isSameOrDescendant: true`) | `false` | **PASS** |
| Tablet (`768×1024`) | `181 × 52 px` `(40, 748)` | `332 × 176 px` `(41, 4519)` | `<A>` (`isSameOrDescendant: true`) | `false` | **PASS** |
| Mobile (`390×844`) | `181 × 52 px` `(24, 727)` | `340 × 160 px` `(25, 6319)` | `<A>` (`isSameOrDescendant: true`) | `false` | **PASS** |

- **Remaining Route Audit:** `8` of `118` routes deeply audited; `110` discovered routes remain pending individual inspection.
- **Authenticated Profiling:** **BLOCKED** (no disposable `ZEAL_BENCHMARK_COOKIE`).
- **Protected AI Consultants:** `0` files modified. No commits, pushes, deployments, or production migrations performed.

---

## 30. Phase 14B — Authoritative Route Count Reconciliation
- **Authoritative filesystem count (`apps/web/app/**/page.{tsx,js,jsx}`):** **`117`** (`117` `.tsx`, `0` `.js`, `0` `.jsx`). Earlier reference to `118` was an off-by-one manual estimate.
- **Reconciled Counts:**
  - Filesystem routes discovered: **`117`**
  - Routes source-scanned ([ZEAL_118_ROUTE_INVENTORY.md](ZEAL_118_ROUTE_INVENTORY.md)): **`117`**
  - Routes deeply audited (source + API/perf review): **`8`** (`/`, `/services`, `/services/tarot`, `/explore`, `/login`, `/profile`, `/admin/consultant/dashboard`, `/admin/consultant/availability`)
  - Routes pending deep audit: **`109`**
  - Authenticated profiling: **BLOCKED** (no disposable `ZEAL_BENCHMARK_COOKIE`)
- **Protected AI Consultants:** `0` files modified. No commits, pushes, deployments, or production migrations performed.

---

## 31. Phase 14C — Final Route Extension Check & Sensitive Financial API Review
- **Filesystem Page Count (`page.{ts,tsx,js,jsx}`):** **`117`** (`0` `.ts`, `117` `.tsx`, `0` `.js`, `0` `.jsx`).
- **Financial API Auth & Maintenance Spot-Check:** **PASS**
  - `apps/web/app/api/admin/wallet/topup/route.ts`: `isPaymentMaintenance()` + `requireAdminAPI("ADMIN")`.
  - `apps/web/app/api/admin/withdrawals/route.ts`: `requireAdminAPI("ADMIN")` on `GET` & `POST`, `isPaymentMaintenance()` on `POST`.
  - `apps/web/app/api/consultant-portal/withdraw/route.ts`: `isPaymentMaintenance()` + authenticated session + `request_withdrawal` RPC.
- **Authenticated Browser Profiling:** **BLOCKED** (no disposable `ZEAL_BENCHMARK_COOKIE`).
- **Protected AI Consultants:** `0` files modified. No source code modified, no commits, pushes, deployments, or production migrations performed.
