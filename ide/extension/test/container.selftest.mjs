// Selbsttest für container-core.ts: node test/container.selftest.mjs
// Prüft Erkennung (Vite, Next, Node, Python, Go, statisch), Prüfung der Vorgaben und die erzeugten Dateien.
import { build } from "esbuild";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const here = new URL(".", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
const out = join(mkdtempSync(join(tmpdir(), "lenzo-test-")), "mod.mjs");
await build({ stdin: { contents: 'export * from "../src/container-core";', resolveDir: here, loader: "ts" }, bundle: true, platform: "node", format: "esm", outfile: out, logLevel: "error" });
const { suggest, validate, render } = await import(pathToFileURL(out).href);

const project = (files) => {
  const dir = mkdtempSync(join(tmpdir(), "lenzo-proj-"));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), typeof body === "string" ? body : JSON.stringify(body));
  return dir;
};

const vite = project({ "package.json": { devDependencies: { vite: "6" }, scripts: { dev: "vite" } }, "package-lock.json": "{}" });
let s = await suggest(vite);
assert.equal(s.kind, "vite");
assert.equal(s.spec.port, 5173);
assert.equal(s.spec.install, "npm ci");
assert.match(s.spec.command, /--host 0\.0\.0\.0/);
assert.deepEqual(s.spec.keep, ["node_modules"]);

const next = project({ "package.json": { dependencies: { next: "15" }, scripts: { dev: "next dev" } }, "pnpm-lock.yaml": "" });
s = await suggest(next);
assert.equal(s.kind, "next");
assert.match(s.spec.install, /pnpm install/);
assert.match(s.spec.command, /-H 0\.0\.0\.0/);

const api = project({ "requirements.txt": "fastapi\nuvicorn\n", ".env": "SECRET=1" });
s = await suggest(api);
assert.equal(s.kind, "python");
assert.match(s.spec.command, /uvicorn main:app --host 0\.0\.0\.0/);
assert.equal(s.spec.useEnvFile, true);

assert.equal((await suggest(project({ "go.mod": "module x" }))).kind, "go");
assert.equal((await suggest(project({ "index.html": "<h1>x</h1>" }))).kind, "static");
assert.equal((await suggest(project({}))).kind, "unknown");

// Prüfung der Vorgaben: Fehler bei kaputten Werten, nichts bei guten
const good = { image: "node:22-alpine", port: 5173, install: "npm ci", command: "npm run dev", env: { NODE_ENV: "development" }, useEnvFile: true, keep: ["node_modules"] };
assert.equal(validate(good), null);
assert.equal(validate({ ...good, port: 70000 }), "port");
assert.equal(validate({ ...good, image: "node; rm -rf /" }), "image");
assert.equal(validate({ ...good, env: { "BAD KEY": "x" } }), "env");
assert.equal(validate({ ...good, keep: ["../etc"] }), "keep");
assert.equal(validate({ ...good, command: "a\nb" }), "command");

// Erzeugte Dateien: Port, Volumes, .env nur als Verweis, Werte als sichere YAML-Strings
const files = render({ ...good, env: { MSG: 'a "quoted": value' } });
assert.match(files.dockerfile, /^FROM node:22-alpine$/m);
assert.match(files.dockerfile, /^RUN npm ci$/m);
assert.match(files.compose, /- "5173:5173"/);
assert.match(files.compose, /- "\.\.:\/app"/);
assert.match(files.compose, /- "\/app\/node_modules"/);
assert.match(files.compose, /env_file:\n {6}- \.\.\/\.env/);
assert.match(files.compose, /MSG: "a \\"quoted\\": value"/);
assert.doesNotMatch(files.compose, /SECRET/);
assert.match(files.ignore, /^\.env$/m);

// Versteht Docker die compose.yaml? «docker compose config» braucht keinen laufenden Dienst; ohne Docker übersprungen
const { execFileSync } = await import("node:child_process");
const { mkdirSync } = await import("node:fs");
mkdirSync(join(vite, ".lenzo"), { recursive: true });
writeFileSync(join(vite, ".env"), "X=1");
writeFileSync(join(vite, ".lenzo", "compose.yaml"), render({ ...(await suggest(vite)).spec, env: { NODE_ENV: "development" } }).compose);
try {
  const cfg = execFileSync("docker", ["compose", "-f", ".lenzo/compose.yaml", "config"], { cwd: vite, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  assert.match(cfg, /published: "5173"/);
  assert.match(cfg, /target: \/app\/node_modules/);
  console.log("docker compose config: ok");
} catch (e) {
  if (e.code === "ENOENT") console.log("docker nicht installiert, compose-Prüfung übersprungen");
  else throw new Error(`docker compose config: ${e.stderr || e.message}`);
}

for (const d of [vite, next, api]) rmSync(d, { recursive: true, force: true });
console.log("container-core: alles ok");
