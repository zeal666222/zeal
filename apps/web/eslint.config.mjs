import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  globalIgnores([
    "node_modules/**",
    ".next/**",
    ".netlify/**",
    "dist/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);
