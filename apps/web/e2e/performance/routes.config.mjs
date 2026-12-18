export const BASE_URL = process.env.ZEAL_BENCHMARK_BASE_URL || "http://localhost:3000";

export const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 900 },
];

export const ROUTES = [
  { id: "home", path: "/", authRequired: false },
  { id: "services", path: "/services", authRequired: false },
  { id: "explore", path: "/explore", authRequired: false },
  { id: "login", path: "/login", authRequired: false },
  { id: "consultant_dashboard", path: "/admin/consultant/dashboard", authRequired: true },
];

export const RUNS_PER_ROUTE = Number(process.env.ZEAL_BENCHMARK_RUNS || 5);
