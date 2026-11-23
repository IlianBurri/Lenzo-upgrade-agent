// Erkennt, wie ein Projekt aufgebaut ist: Paketmanager, wo die Abhängigkeit
// steht, welche Checks (Typecheck, Tests, Build …) es gibt.
import { existsSync, readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { execSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

export type PackageManager = "npm" | "pnpm" | "yarn";

export interface DependencyLocation {
  /** Pfad zur package.json */
  file: string;
  /** dependencies, devDependencies, … */
  field: string;
  /** Version, wie sie dort steht, z. B. "^1.2.0" oder "0.170.0" */
  spec: string;
}

const DEP_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "out", "build", ".next", "coverage"]);

export function detectPackageManager(root: string): PackageManager {
  if (existsSync(path.join(root, "pnpm-lock.yaml"))) return "pnpm";
  if (existsSync(path.join(root, "yarn.lock"))) return "yarn";
  return "npm";
}

/** Welche Version von pnpm oder Yarn das Projekt erwartet: das Feld packageManager, sonst passend zum Lockfile */
export function packageManagerSpec(root: string, pm: "pnpm" | "yarn"): string {
  try {
    const field = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).packageManager;
    // Nur eine saubere Versionsangabe: der Wert stammt aus dem Repo und landet in einem Shell-Befehl
    const spec = typeof field === "string" ? field.split("+")[0] : "";
    if (spec.startsWith(`${pm}@`) && /^(pnpm|yarn)@\d+(\.\d+){0,2}$/.test(spec)) return spec;
  } catch { /* keine oder kaputte package.json */ }
  if (pm === "yarn") return "yarn@1"; // Yarn 2+ bringt seine Version über yarnPath selbst mit
  const head = existsSync(path.join(root, "pnpm-lock.yaml")) ? readFileSync(path.join(root, "pnpm-lock.yaml"), "utf8").slice(0, 200) : "";
  const v = Number(head.match(/lockfileVersion:\s*'?([\d.]+)/)?.[1] ?? 9);
  return v >= 9 ? "pnpm@9" : v >= 6 ? "pnpm@8" : "pnpm@7";
}

/** GitHub Actions und die Sandbox haben nur npm. Fehlt pnpm oder Yarn, holt Lenzo die passende Version in einen eigenen
 *  Ordner und stellt ihn vorne in den PATH, damit Installation, Checks und der Agent sie finden. Gibt zurück, was geholt wurde. */
export function ensurePackageManager(root: string, pm: PackageManager): string | null {
  if (pm === "npm") return null;
  try { execSync(`${pm} --version`, { cwd: root, stdio: "ignore" }); return null; } catch { /* nicht da */ }
  const spec = packageManagerSpec(root, pm);
  const dir = path.join(os.tmpdir(), "lenzo-tools");
  execSync(`npm install --prefix "${dir}" --no-audit --no-fund ${spec}`, { stdio: "ignore" });
  process.env.PATH = `${path.join(dir, "node_modules", ".bin")}${path.delimiter}${process.env.PATH ?? ""}`;
  return spec;
}

/** Sucht alle package.json im Repo (ohne node_modules usw.). */
export function findPackageJsons(root: string, depth = 4): string[] {
  const out: string[] = [];
  const walk = (dir: string, level: number) => {
    if (level > depth) return;
    for (const entry of readdirSync(dir)) {
      if (SKIP_DIRS.has(entry)) continue;
      const full = path.join(dir, entry);
      if (entry === "package.json") out.push(full);
      else if (statSync(full).isDirectory()) walk(full, level + 1);
    }
  };
  walk(root, 0);
  return out;
}

export function findDependency(root: string, pkg: string): DependencyLocation[] {
  const found: DependencyLocation[] = [];
  for (const file of findPackageJsons(root)) {
    const json = JSON.parse(readFileSync(file, "utf8"));
    for (const field of DEP_FIELDS) {
      const spec = json[field]?.[pkg];
      if (typeof spec === "string" && !spec.startsWith("workspace:")) {
        found.push({ file, field, spec });
      }
    }
  }
  return found;
}

/** Setzt die neue Version und behält ein ^ oder ~ davor bei. */
export function bumpDependency(loc: DependencyLocation, pkg: string, version: string) {
  const raw = readFileSync(loc.file, "utf8");
  const json = JSON.parse(raw);
  const prefix = /^[\^~]/.test(loc.spec) ? loc.spec[0] : "";
  json[loc.field][pkg] = prefix + version;
  const indent = raw.match(/^(\s+)"/m)?.[1] ?? "  ";
  writeFileSync(loc.file, JSON.stringify(json, null, indent) + "\n");
}

// Lenzo setzt für Befehle CI=1. Dann verweigern pnpm und Yarn (ab 2) jede Änderung am
// Lockfile, nach dem Anheben einer Version muss es sich aber ändern dürfen.
export function installCommand(pm: PackageManager): string {
  if (pm === "npm") return "npm install --no-audit --no-fund";
  if (pm === "pnpm") return "pnpm install --no-frozen-lockfile";
  return "yarn install";
}

/** Yarn ab Version 2 liest das aus der Umgebung, Yarn 1 ignoriert es (ein Flag würde es abbrechen lassen) */
export function installEnv(pm: PackageManager): Record<string, string> {
  return pm === "yarn" ? { YARN_ENABLE_IMMUTABLE_INSTALLS: "false" } : {};
}

/** Nimmt die üblichen Scripts aus der Root-package.json als Checks. */
export function detectChecks(root: string, pm: PackageManager): string[] {
  const file = path.join(root, "package.json");
  if (!existsSync(file)) return [];
  const scripts: Record<string, string> = JSON.parse(readFileSync(file, "utf8")).scripts ?? {};
  return ["typecheck", "lint", "test", "build"]
    .filter((name) => scripts[name])
    .map((name) => `${pm} run ${name}`);
}
