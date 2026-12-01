// Beweis nach jedem Auftrag: Lenzo lässt selbst die Prüfungen des Projekts laufen (Tests, Typprüfung) und zeigt das
// Ergebnis neben der Antwort. Ob der Auftrag fertig ist, entscheidet das Ergebnis, nicht das, was der Agent schreibt.
// Welche Prüfungen: Einstellung lenzo.proofCommands, sonst aus dem Projekt erkannt (package.json, pyproject, Cargo).
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import * as path from "node:path";

export interface Check { label: string; command: string }
export interface CheckResult extends Check { ok: boolean; ms: number; tail: string }

const exists = (p: string) => fs.access(p).then(() => true, () => false);

/** Prüfungen aus dem Projekt ableiten. Nur, was es wirklich gibt: keine Annahmen über fremde Werkzeuge. */
export async function detectChecks(root: string): Promise<Check[]> {
  const checks: Check[] = [];
  const pkgPath = path.join(root, "package.json");
  if (await exists(pkgPath)) {
    const scripts: Record<string, string> = JSON.parse(await fs.readFile(pkgPath, "utf8")).scripts ?? {};
    const pm = (await exists(path.join(root, "pnpm-lock.yaml"))) ? "pnpm" : (await exists(path.join(root, "yarn.lock"))) ? "yarn" : "npm";
    const run = (s: string) => (pm === "npm" ? `npm run ${s}` : `${pm} ${s}`);
    const typecheck = ["typecheck", "check", "type-check", "tsc"].find((s) => scripts[s]);
    if (typecheck) checks.push({ label: typecheck, command: run(typecheck) });
    else if (await exists(path.join(root, "tsconfig.json"))) checks.push({ label: "tsc", command: "npx --no-install tsc --noEmit" });
    // npm init schreibt «echo "Error: no test specified" && exit 1» hinein: das ist kein Test
    if (scripts.test && !/no test specified/.test(scripts.test)) checks.push({ label: "test", command: pm === "npm" ? "npm test" : `${pm} test` });
    return checks;
  }
  if (await exists(path.join(root, "Cargo.toml"))) return [{ label: "cargo test", command: "cargo test --quiet" }];
  if ((await exists(path.join(root, "pyproject.toml"))) || (await exists(path.join(root, "pytest.ini")))) return [{ label: "pytest", command: "python -m pytest -q" }];
  return checks;
}

/** Eine Prüfung laufen lassen, höchstens `timeoutMs` lang. Gibt die letzten Zeilen der Ausgabe zurück. */
export function runCheck(root: string, check: Check, timeoutMs = 5 * 60_000): Promise<CheckResult> {
  const started = Date.now();
  return new Promise((done) => {
    let out = "";
    const child = spawn(check.command, { cwd: root, shell: true, windowsHide: true, env: { ...process.env, CI: "1", FORCE_COLOR: "0" } });
    const add = (b: Buffer) => { out = (out + b.toString()).slice(-20_000); };
    child.stdout.on("data", add);
    child.stderr.on("data", add);
    const timer = setTimeout(() => { out += `\n… nach ${timeoutMs / 1000} s abgebrochen`; child.kill(); }, timeoutMs);
    const end = (ok: boolean) => {
      clearTimeout(timer);
      const tail = out.replace(/\x1b\[[0-9;]*m/g, "").trimEnd().split("\n").slice(-25).join("\n");
      done({ ...check, ok, ms: Date.now() - started, tail });
    };
    child.on("error", (e) => { out += String(e); end(false); });
    child.on("close", (code) => end(code === 0));
  });
}
