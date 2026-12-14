// Reads the production [vars] from wrangler.toml so tests run with exactly the flags that are deployed,
// instead of hand-picked fixture options. `overrides` models a proposed activation (for example local-v1).
import { readFileSync } from "node:fs";

export function productionVars(overrides = {}, file = new URL("../wrangler.toml", import.meta.url)) {
  const vars = {};
  let section = "";
  for (const raw of readFileSync(file, "utf8").split("\n")) {
    const line = raw.trim();
    const header = /^\[([^\]]+)\]$/.exec(line);
    if (header) { section = header[1]; continue; }
    if (section !== "vars") continue;
    const entry = /^([A-Z0-9_]+)\s*=\s*"([^"]*)"\s*(?:#.*)?$/.exec(line);
    if (entry) vars[entry[1]] = entry[2];
  }
  return { ...vars, ...overrides };
}

export const productionModel = () => productionVars().CF_AI_MODEL;
