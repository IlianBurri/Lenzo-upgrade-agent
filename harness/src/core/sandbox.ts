// Container-Modus (lenzo --sandbox): Claude Code läuft in einem Docker- oder Podman-Container und sieht nur die Kopie des
// Projekts, die dem Agenten gehört. Dein Home-Ordner, deine Schlüssel und alle anderen Projekte sind für ihn unsichtbar.
//
// Was der Container sieht:
//  - die Arbeitskopie des Agenten (lesen und schreiben),
//  - das Git-Verzeichnis des Projekts nur LESEND: Lenzo committet beim Übernehmen selbst. Beschreibbar wären Hooks und
//    Konfiguration ein Weg, Code auf deinem Rechner auszuführen, sobald Lenzo oder du dort git aufrufen,
//  - einen eigenen Home-Ordner unter ~/.lenzo/sandbox/home mit der Anmeldung für den Container (lenzo sandbox login).
// Was er NICHT abschirmt: das Netzwerk (die KI braucht es) und alles, was in der Arbeitskopie selbst passiert.
import { spawnSync } from "node:child_process";
import { lstatSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

export const SANDBOX_IMAGE = "lenzo-sandbox:latest";

export const SANDBOX_DOCKERFILE = `FROM node:22-slim
RUN apt-get update \\
 && apt-get install -y --no-install-recommends git ca-certificates curl ripgrep \\
 && rm -rf /var/lib/apt/lists/* \\
 && npm install -g @anthropic-ai/claude-code \\
 && mkdir -p /home/lenzo && chmod 777 /home/lenzo
ENV HOME=/home/lenzo
WORKDIR /work
`;

/** Hinweis an den Agenten: was in der Sandbox anders ist */
export const SANDBOX_NOTE = "Du arbeitest in einer Sandbox. Das Git-Verzeichnis ist schreibgeschützt: git add, commit und checkout gehen nicht, git status und diff schon. Ändere einfach die Dateien, Lenzo committet deine Arbeit, wenn sie übernommen wird. Dein Netzwerkzugang ist nur für die KI und Pakete gedacht.";

export interface Sandbox {
  /** «docker» oder «podman» (oder ein Pfad dazu) */
  runtime: string;
  image: string;
  /** Eigener Home-Ordner des Containers auf diesem Rechner (Anmeldung, Caches) */
  home: string;
}

const isPodman = (runtime: string) => path.basename(runtime).startsWith("podman");

/** Welche Laufzeit antwortet? LENZO_SANDBOX_RUNTIME geht vor, sonst docker, dann podman. null, wenn keine läuft. */
export function detectRuntime(env: NodeJS.ProcessEnv = process.env): string | null {
  const candidates = env.LENZO_SANDBOX_RUNTIME ? [env.LENZO_SANDBOX_RUNTIME] : ["docker", "podman"];
  for (const c of candidates) {
    const r = spawnSync(c, ["info"], { stdio: "ignore", timeout: 8000 });
    if (r.status === 0) return c;
  }
  return null;
}

/** Gibt es das Image schon? */
export function imageExists(sb: Pick<Sandbox, "runtime" | "image">): boolean {
  return spawnSync(sb.runtime, ["image", "inspect", sb.image], { stdio: "ignore", timeout: 15000 }).status === 0;
}

/** Git-Verzeichnis, das zu einem Ordner gehört (bei einer Arbeitskopie das gemeinsame des Projekts), oder null ohne Git */
export function commonGitDir(dir: string): string | null {
  const r = spawnSync("git", ["rev-parse", "--git-common-dir"], { cwd: dir, encoding: "utf8" });
  if (r.status !== 0) return null;
  try { return realpathSync(path.resolve(dir, r.stdout.trim())); } catch { return null; }
}

export interface RunOptions {
  /** Ordner, der in den Container kommt (lesen und schreiben) */
  mount: string;
  /** Arbeitsordner im Container, innerhalb von `mount` */
  workdir?: string;
  /** Netzwerk des Containers, «none» für Testläufe */
  network?: "none";
  /** Mit Terminal (für die Anmeldung) */
  tty?: boolean;
  uid?: number;
  gid?: number;
}

/**
 * Argumente für «docker run» ohne den Befehl dahinter. Die Arbeitskopie liegt im Container unter demselben Pfad wie
 * auf dem Rechner, damit die Verknüpfung zum Git-Verzeichnis stimmt. Schlüssel aus der Umgebung gehen nur dem
 * Namen nach mit, ihr Wert steht nie in der Befehlszeile.
 */
export function runArgs(sb: Sandbox, o: RunOptions, env: NodeJS.ProcessEnv = process.env): string[] {
  const uid = o.uid ?? process.getuid?.() ?? 1000;
  const gid = o.gid ?? process.getgid?.() ?? 1000;
  const git = commonGitDir(o.mount);
  const a = ["run", "--rm", "-i"];
  if (o.tty) a.push("-t");
  a.push("--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "1024");
  if (isPodman(sb.runtime)) a.push("--userns=keep-id");
  a.push("--user", `${uid}:${gid}`, "-e", "HOME=/home/lenzo");
  for (const name of ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"]) if (env[name]) a.push("-e", name);
  if (o.network) a.push("--network", o.network);
  a.push("-v", `${sb.home}:/home/lenzo`, "-v", `${o.mount}:${o.mount}`);
  // Zuletzt, damit es über dem Ordner liegt, falls das Git-Verzeichnis darin steckt (Projekt ohne Arbeitskopie)
  if (git) a.push("-v", `${git}:${git}:ro`);
  a.push("-w", o.workdir ?? o.mount, sb.image);
  return a;
}

/** Wie ClaudeSession den Container startet: Programm und Argumente vor «claude» */
export const launchFor = (sb: Sandbox, o: RunOptions) => ({ command: sb.runtime, args: runArgs(sb, o) });

/** Beim Start des Containers sollen Git-Aufrufe von Lenzo keine Hooks und keinen Dateiwächter des Agenten ausführen */
export function hardenGitEnv(env: NodeJS.ProcessEnv): void {
  if (env.LENZO_GIT_HARDENED) return;
  env.LENZO_GIT_HARDENED = "1";
  const n = Number(env.GIT_CONFIG_COUNT ?? 0) || 0;
  env[`GIT_CONFIG_KEY_${n}`] = "core.hooksPath";
  env[`GIT_CONFIG_VALUE_${n}`] = "/dev/null";
  env[`GIT_CONFIG_KEY_${n + 1}`] = "core.fsmonitor";
  env[`GIT_CONFIG_VALUE_${n + 1}`] = "false";
  env.GIT_CONFIG_COUNT = String(n + 2);
}

/**
 * Die Verknüpfung einer Arbeitskopie zu ihrem Git-Verzeichnis, wie Git sie angelegt hat («gitdir: …/worktrees/x»).
 * Sie wird aus den Daten des Projekts selbst gelesen (die der Container nur lesen kann), nicht aus der Arbeitskopie.
 */
export function expectedGitFile(root: string, dir: string): string | null {
  const common = commonGitDir(root);
  if (!common) return null;
  const wts = path.join(common, "worktrees");
  let names: string[];
  try { names = readdirSync(wts); } catch { return null; }
  for (const name of names) {
    try {
      if (path.resolve(readFileSync(path.join(wts, name, "gitdir"), "utf8").trim()) === path.join(dir, ".git")) return `gitdir: ${path.join(wts, name)}\n`;
    } catch { /* kein gültiger Eintrag */ }
  }
  return null;
}

/**
 * Der Agent darf in seiner Arbeitskopie alles ändern, auch die Datei «.git». Zeigt sie woandershin, würde Git auf
 * deinem Rechner dort Hooks oder Konfiguration des Agenten ausführen. Darum stellt Lenzo sie vor jedem Git-Aufruf auf
 * dem Rechner wieder her. true, wenn etwas zurückgesetzt werden musste.
 */
export function guardGitFile(root: string, dir: string): boolean {
  const expected = expectedGitFile(root, dir);
  if (!expected) return false;
  const file = path.join(dir, ".git");
  let st;
  try { st = lstatSync(file); } catch { st = null; }
  if (st?.isFile() && readFileSync(file, "utf8") === expected) return false;
  if (st) rmSync(file, { recursive: true, force: true });
  writeFileSync(file, expected);
  return true;
}
