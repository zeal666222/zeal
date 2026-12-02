const { readdirSync } = require("node:fs");
const { join } = require("node:path");

const directory = join(__dirname, "..", "supabase", "migrations");
const versions = new Map();
for (const name of readdirSync(directory).sort()) {
  const version = /^(\d+)_.+\.sql$/.exec(name)?.[1];
  if (!version) continue;
  const files = versions.get(version) ?? [];
  files.push(name);
  versions.set(version, files);
}

const duplicates = [...versions.entries()].filter(([, files]) => files.length > 1);
if (duplicates.length) {
  for (const [version, files] of duplicates) {
    console.error(`${version}  ${files.join(", ")}`);
  }
  console.error("Compare these files with the deployed migration ledger before renaming or applying them.");
  process.exitCode = 1;
} else {
  console.log(`Checked ${versions.size} unique migration versions.`);
}
