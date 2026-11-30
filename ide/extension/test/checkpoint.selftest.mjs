// Selbsttest für checkpoint.ts und proof.ts in einem frischen Git-Repo: node test/checkpoint.selftest.mjs
// Prüft: Checkpoint fasst Index und Branch nicht an, Zurücknehmen stellt geänderte, gelöschte und neue Dateien
// (auch ungetrackte) richtig her, und die Prüfungen erkennen rot und grün.
import { build } from "esbuild";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const here = new URL(".", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
const out = join(mkdtempSync(join(tmpdir(), "lenzo-test-")), "mod.mjs");
await build({ stdin: { contents: 'export * from "../src/checkpoint"; export * from "../src/proof";', resolveDir: here, loader: "ts" }, bundle: true, platform: "node", format: "esm", outfile: out, logLevel: "error" });
const { snapshot, changedFiles, restore, detectChecks, runCheck } = await import(pathToFileURL(out).href);

const repo = mkdtempSync(join(tmpdir(), "lenzo-repo-"));
const git = (...a) => execFileSync("git", a, { cwd: repo, encoding: "utf8" }).trim();
git("init", "-q");
writeFileSync(join(repo, "a.txt"), "eins\n");
writeFileSync(join(repo, "gone.txt"), "bleibt\n");
writeFileSync(join(repo, ".gitignore"), "secret.env\n");
git("add", "-A");
git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "start");
writeFileSync(join(repo, "untracked.txt"), "vorher ungetrackt\n");
writeFileSync(join(repo, "secret.env"), "KEY=1\n");
writeFileSync(join(repo, "a.txt"), "eins, gestaged\n");
git("add", "a.txt");
const headBefore = git("rev-parse", "HEAD");
const stagedBefore = git("diff", "--cached", "--name-only");

const before = await snapshot(repo, "test vorher");
assert.ok(before, "Checkpoint im Git-Repo");
assert.equal(git("rev-parse", "HEAD"), headBefore, "HEAD unverändert");
assert.equal(git("diff", "--cached", "--name-only"), stagedBefore, "Staging unverändert");

// Der «Auftrag»: ändern, löschen, neu anlegen, auch über das Terminal
writeFileSync(join(repo, "a.txt"), "vom Agenten geändert\n");
unlinkSync(join(repo, "gone.txt"));
writeFileSync(join(repo, "neu.txt"), "vom Agenten neu\n");
writeFileSync(join(repo, "untracked.txt"), "auch geändert\n");
const after = await snapshot(repo, "test nachher");
assert.deepEqual((await changedFiles(before, after)).sort(), ["a.txt", "gone.txt", "neu.txt", "untracked.txt"]);

await restore(before, after);
assert.equal(readFileSync(join(repo, "a.txt"), "utf8"), "eins, gestaged\n");
assert.equal(readFileSync(join(repo, "gone.txt"), "utf8"), "bleibt\n");
assert.equal(readFileSync(join(repo, "untracked.txt"), "utf8"), "vorher ungetrackt\n");
assert.equal(existsSync(join(repo, "neu.txt")), false, "neue Datei wieder weg");
assert.equal(readFileSync(join(repo, "secret.env"), "utf8"), "KEY=1\n", "ignorierte Datei unberührt");
assert.equal(git("diff", "--cached", "--name-only"), stagedBefore, "Staging nach dem Zurücknehmen unverändert");

// Kein Git-Repo: kein Checkpoint, kein Fehler
const plain = mkdtempSync(join(tmpdir(), "lenzo-plain-"));
assert.equal(await snapshot(plain, "x"), null);

// Prüfungen: npm-Skripte erkennen, rot und grün
writeFileSync(join(repo, "package.json"), JSON.stringify({ scripts: { test: "node -e \"process.exit(1)\"", typecheck: "node -e \"console.log('ok')\"" } }));
const checks = await detectChecks(repo);
assert.deepEqual(checks.map((c) => c.label), ["typecheck", "test"]);
const results = [];
for (const c of checks) results.push(await runCheck(repo, c));
assert.deepEqual(results.map((r) => r.ok), [true, false]);
writeFileSync(join(repo, "package.json"), JSON.stringify({ scripts: { test: "echo \"Error: no test specified\" && exit 1" } }));
assert.deepEqual(await detectChecks(repo), [], "npm-init-Platzhalter ist kein Test");

rmSync(repo, { recursive: true, force: true });
rmSync(plain, { recursive: true, force: true });
console.log("checkpoint + proof: alles ok");
