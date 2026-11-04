// Kleine Helfer, um Befehle auszuführen (funktioniert auch unter Windows).
import { spawnSync, execFileSync } from "node:child_process";

export interface CheckResult {
  command: string;
  ok: boolean;
  /** letzte Zeilen der Ausgabe, damit der Agent den Fehler sieht */
  output: string;
}

const MAX_OUTPUT = 12_000;

export function run(command: string, cwd: string): CheckResult {
  const res = spawnSync(command, {
    cwd,
    shell: true,
    encoding: "utf8",
    env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
    maxBuffer: 50 * 1024 * 1024,
  });
  const output = `${res.stdout ?? ""}\n${res.stderr ?? ""}`.trim();
  return {
    command,
    ok: res.status === 0,
    output: output.length > MAX_OUTPUT ? "…\n" + output.slice(-MAX_OUTPUT) : output,
  };
}

export function runChecks(commands: string[], cwd: string): CheckResult[] {
  return commands.map((cmd) => {
    process.stdout.write(`  ▸ ${cmd} … `);
    const r = run(cmd, cwd);
    console.log(r.ok ? "✅" : "❌");
    return r;
  });
}

export function git(args: string[], cwd: string): string {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}
