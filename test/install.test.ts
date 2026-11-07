// Nach dem Anheben einer Version muss sich das Lockfile ändern dürfen, obwohl Relvo
// Befehle mit CI=1 startet. Geprüft mit echtem pnpm an einem Monorepo mit veraltetem Lockfile.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { installCommand, installEnv } from "../src/project.js";
import { run } from "../src/shell.js";

test("Installationsbefehle lassen Änderungen am Lockfile zu", () => {
  assert.equal(installCommand("pnpm"), "pnpm install --no-frozen-lockfile");
  assert.equal(installCommand("npm"), "npm install --no-audit --no-fund");
  assert.equal(installCommand("yarn"), "yarn install");
  assert.deepEqual(installEnv("yarn"), { YARN_ENABLE_IMMUTABLE_INSTALLS: "false" });
  assert.deepEqual(installEnv("pnpm"), {});
});

let pnpm = true;
try { execFileSync("pnpm", ["--version"], { stdio: "ignore", shell: true }); } catch { pnpm = false; }

test("pnpm installiert mit CI=1 trotz veraltetem Lockfile", { skip: !pnpm && "pnpm nicht installiert" }, async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "relvo-pnpm-"));
  try {
    writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "t", private: true, dependencies: { "is-number": "7.0.0" } }));
    const first = await run("pnpm install --lockfile-only", dir);
    assert.ok(first.ok, first.output);
    // Wie nach bumpDependency: package.json neuer als das Lockfile
    writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "t", private: true, dependencies: { "is-number": "6.0.0" } }));

    const frozen = await run("pnpm install", dir);
    assert.equal(frozen.ok, false, "ohne Flag muss pnpm mit CI=1 ablehnen, sonst prüft dieser Test nichts");
    assert.match(frozen.output, /OUTDATED_LOCKFILE|frozen/i);

    const fixed = await run(installCommand("pnpm"), dir);
    assert.ok(fixed.ok, fixed.output);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
