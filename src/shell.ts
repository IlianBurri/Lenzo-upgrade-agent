// Kleine Helfer, um Befehle auszuführen (funktioniert auch unter Windows).
// Befehle laufen asynchron, damit der Server während langer Checks
// (Build, E2E …) weiter antwortet.
import { spawn, execFileSync } from "node:child_process";
import type { Logger } from "./log.js";

export interface CheckResult {
  command: string;
  ok: boolean;
  /** letzte Zeilen der Ausgabe, damit der Agent den Fehler sieht */
  output: string;
}

const MAX_OUTPUT = 12_000;

/**
 * Umgebung für Checks und den Agent: wie die eigene, aber ohne Variablen, die
 * nur für Lenzo selbst gelten. Sonst startet z. B. ein Testserver im
 * Projekt auf dem PORT des Dashboards und kollidiert damit. Geheimnisse
 * (Dashboard-Passwort, GitHub-Token) sieht der Agent nie.
 */
export function childEnv(extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined && !["PORT", "HOST", "LENZO_UPGRADE_HOME", "RELVO_HOME", "UPGRADE_AGENT_HOME", "LENZO_PASSWORD", "RELVO_PASSWORD", "LENZO_HOST", "RELVO_HOST", "LENZO_PORT", "RELVO_PORT", "GITHUB_TOKEN", "GH_TOKEN",
      // In GitHub Actions: damit liessen sich von GitHub signierte Nachweise ausstellen
      "ACTIONS_ID_TOKEN_REQUEST_URL", "ACTIONS_ID_TOKEN_REQUEST_TOKEN"].includes(k)) env[k] = v;
  }
  return { ...env, ...extra };
}

const IS_WINDOWS = process.platform === "win32";

export function run(command: string, cwd: string, signal?: AbortSignal, env: Record<string, string> = {}): Promise<CheckResult> {
  return new Promise((resolve) => {
    // Eigene Prozessgruppe (nicht unter Windows), damit ein Abbruch auch
    // Kindprozesse wie den Testserver beendet.
    const child = spawn(command, {
      cwd,
      shell: true,
      detached: !IS_WINDOWS,
      env: childEnv({ CI: "1", FORCE_COLOR: "0", ...env }),
    });
    let output = "";
    const append = (d: Buffer) => {
      output += d.toString("utf8");
      if (output.length > MAX_OUTPUT * 4) output = output.slice(-MAX_OUTPUT * 2);
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);

    const kill = () => {
      try {
        if (!IS_WINDOWS && child.pid) process.kill(-child.pid, "SIGTERM");
        else child.kill();
      } catch { /* schon beendet */ }
    };
    signal?.addEventListener("abort", kill, { once: true });

    const finish = (ok: boolean, extra = "") => {
      signal?.removeEventListener("abort", kill);
      const text = (output + extra).trim();
      resolve({ command, ok, output: text.length > MAX_OUTPUT ? "…\n" + text.slice(-MAX_OUTPUT) : text });
    };
    child.on("error", (err) => finish(false, `\n${err.message}`));
    child.on("close", (code) => finish(code === 0 && !signal?.aborted));
  });
}

export async function runChecks(commands: string[], cwd: string, log: Logger, signal?: AbortSignal): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const cmd of commands) {
    const r = await run(cmd, cwd, signal);
    log({ kind: "check", text: cmd, ok: r.ok });
    results.push(r);
  }
  return results;
}

export function git(args: string[], cwd: string): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 50 * 1024 * 1024 }).trim();
}
