// Prüfen statt glauben: bevor du Arbeit eines Buddys übernimmst, lässt Lenzo die Tests des Projekts selbst laufen.
// Ein Agent, der «fertig, alle Tests bestehen» schreibt, hat das nur behauptet. Die Tests starten Code, den der Agent
// geschrieben hat; darum fragt der Hub vorher (Freigabe «Tests ausführen») und zeigt, was der Befehl wirklich startet.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { redact } from "../../../desktop/src/redact";

export interface Check { command: string; args: string[]; label: string; /** Was der Befehl wirklich startet (Skript aus package.json) */ runs: string }
export interface CheckResult { ok: boolean; code: number | null; timedOut: boolean; seconds: number; tail: string }

const NPM_STUB = /no test specified/i;

/** Welcher Testbefehl passt zum Projekt? null, wenn nichts Passendes da ist */
export function detectCheck(dir: string): Check | null {
  const pkg = path.join(dir, "package.json");
  if (existsSync(pkg)) {
    try {
      const test = JSON.parse(readFileSync(pkg, "utf8"))?.scripts?.test;
      if (typeof test === "string" && test.trim() && !NPM_STUB.test(test)) return { command: "npm", args: ["test"], label: "npm test", runs: test.trim() };
    } catch { /* kaputte package.json: weiter mit den anderen */ }
  }
  if (existsSync(path.join(dir, "Cargo.toml"))) return { command: "cargo", args: ["test"], label: "cargo test", runs: "cargo test" };
  if (existsSync(path.join(dir, "go.mod"))) return { command: "go", args: ["test", "./..."], label: "go test ./...", runs: "go test ./..." };
  if (["pytest.ini", "pyproject.toml", "setup.cfg", "tox.ini"].some((f) => existsSync(path.join(dir, f))) || existsSync(path.join(dir, "tests"))) {
    return { command: "python3", args: ["-m", "pytest"], label: "python -m pytest", runs: "python3 -m pytest" };
  }
  return null;
}

/** Fingerabdruck des Arbeitsstands: ändert sich, sobald Dateien dazukommen, wegfallen oder anders werden */
export function treeKey(dir: string): string {
  const git = (...args: string[]) => spawnSync("git", ["-C", dir, ...args], { encoding: "utf8" }).stdout ?? "";
  const h = createHash("sha1");
  h.update(git("rev-parse", "HEAD"));
  h.update(git("diff", "HEAD"));
  for (const f of git("ls-files", "--others", "--exclude-standard").split("\n").filter(Boolean).sort()) {
    try { const s = statSync(path.join(dir, f)); h.update(`${f}:${s.size}:${s.mtimeMs}`); } catch { /* weg */ }
  }
  return h.digest("hex");
}

/** Befehl laufen lassen, höchstens `ms` lang. Die letzten Zeilen kommen geschwärzt zurück. */
export function runCheck(dir: string, c: Check, ms = 5 * 60_000, launch?: { command: string; args: string[] }): Promise<CheckResult> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    let out = "";
    let timedOut = false;
    let child;
    try {
      // Im Container-Modus laufen die Tests im Container (ohne Netzwerk), nie auf deinem Rechner
      child = launch
        ? spawn(launch.command, [...launch.args, c.command, ...c.args], { cwd: dir, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CI: "1" } })
        : spawn(c.command, c.args, { cwd: dir, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CI: "1" }, shell: process.platform === "win32" });
    } catch (e) {
      return resolve({ ok: false, code: null, timedOut: false, seconds: 0, tail: String((e as Error).message ?? e) });
    }
    const take = (d: Buffer) => { out = (out + d.toString()).slice(-8000); };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, ms);
    const end = (code: number | null, extra = "") => {
      clearTimeout(timer);
      const tail = redact((out + extra).trim().split("\n").slice(-14).join("\n"));
      resolve({ ok: code === 0 && !timedOut, code, timedOut, seconds: Math.round((Date.now() - t0) / 100) / 10, tail });
    };
    child.on("error", (e) => end(null, `\n${c.command} konnte nicht gestartet werden: ${e.message}`));
    child.on("close", (code) => end(code));
  });
}
