// Automated runs target staging explicitly; production needs --allow-production (owner approval).
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { authDirFor, resolveTarget } from "../lib/target.mjs";

const CLI = fileURLToPath(new URL("../cli.mjs", import.meta.url));
const exec = promisify(execFile);

test("a target is required; there is no default", () => {
  assert.throws(() => resolveTarget({ command: "run" }), /run needs an explicit target: --base-url/);
});

test("production is refused unless explicitly allowed", () => {
  for (const base of ["https://zealer.co.in", "https://www.zealer.co.in", "https://zealer.co.in/"]) {
    assert.throws(() => resolveTarget({ base, command: "run" }), /refuses production/, base);
  }
  assert.equal(resolveTarget({ base: "https://zealer.co.in", allowProduction: true, command: "run" }).production, true);
});

test("staging and local targets are accepted and normalised to an origin", () => {
  const staging = resolveTarget({ base: "https://zeal-staging-abc.vercel.app", command: "run" });
  assert.deepEqual(staging, { baseUrl: "https://zeal-staging-abc.vercel.app", production: false, local: false, host: "zeal-staging-abc.vercel.app" });
  assert.equal(resolveTarget({ base: "http://127.0.0.1:3100", command: "run" }).local, true);
  assert.throws(() => resolveTarget({ base: "http://staging.example.com", command: "run" }), /must be https/);
  assert.throws(() => resolveTarget({ base: "https://staging.example.com/chat", command: "run" }), /origin only/);
});

test("a resumed run keeps the target it was recorded against", () => {
  assert.equal(resolveTarget({ command: "run", recorded: "https://staging.example.com" }).baseUrl, "https://staging.example.com");
  assert.throws(() => resolveTarget({ base: "https://other.example.com", command: "run", recorded: "https://staging.example.com" }), /recorded against https:\/\/staging\.example\.com/);
  // A run recorded against production cannot be resumed without the explicit flag.
  assert.throws(() => resolveTarget({ command: "run", recorded: "https://zealer.co.in" }), /refuses production/);
});

test("saved sessions are kept per target host", () => {
  const root = "/x/.auth";
  assert.equal(authDirFor(resolveTarget({ base: "https://zealer.co.in", allowProduction: true, command: "auth" }), root), root);
  assert.equal(authDirFor(resolveTarget({ base: "https://zeal-staging.vercel.app", command: "auth" }), root), "/x/.auth/zeal-staging.vercel.app");
  assert.equal(authDirFor(resolveTarget({ base: "http://127.0.0.1:3100", command: "auth" }), root), "/x/.auth/127.0.0.1_3100");
  assert.equal(authDirFor(null, root, "/override"), "/override");
});

test("the CLI refuses a run without a target, and against production, before reading anything else", async () => {
  const dir = mkdtempSync(join(tmpdir(), "zeal-e2e-target-"));
  const env = { ...process.env, ZEAL_E2E_RUNS_DIR: join(dir, "runs"), ZEAL_E2E_AUTH_DIR: join(dir, "auth") };
  delete env.ZEAL_E2E_BASE_URL;
  const wb = join(dir, "missing.xlsx");
  writeFileSync(join(dir, "README"), "");
  for (const [args, pattern] of [
    [["auth-check", "--account", "main"], /needs an explicit target/],
    [["auth-check", "--account", "main", "--base-url", "https://zealer.co.in"], /refuses production/],
    [["auth", "--account", "main", "--base-url", "https://zealer.co.in"], /refuses production/],
  ]) {
    const r = await exec(process.execPath, [CLI, ...args, "--workbook", wb], { env }).then(() => ({ code: 0, stderr: "" }), (e) => e);
    assert.notEqual(r.code, 0, args.join(" "));
    assert.match(r.stderr, pattern, args.join(" "));
  }
});
