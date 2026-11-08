// Repos, die Lenzo selbst klont (auf einem Server gibt es keine lokalen Ordner).
// Das GitHub-Token geht nur als HTTP-Header pro Befehl mit und landet nie in
// .git/config oder in der Prozessliste.
import { spawn } from "node:child_process";
import path from "node:path";

const URL_RE = /^https:\/\/(github\.com|gitlab\.com|bitbucket\.org)\/[\w.-]+\/[\w.-]+?(\.git)?\/?$/;

export function validRepoUrl(url: string) {
  return URL_RE.test(url);
}

/** «https://github.com/IlianBurri/emberfall.git» → «emberfall» */
export function repoNameFromUrl(url: string) {
  return path.basename(url.replace(/\/$/, "")).replace(/\.git$/, "");
}

/** Woher das Token kommt; der Server setzt hier die GitHub-Anmeldung ein */
let tokenProvider: () => string | undefined = () => process.env.GITHUB_TOKEN;
export const setCloneTokenProvider = (fn: () => string | undefined) => { tokenProvider = fn; };

function gitAuthArgs(url: string): string[] {
  const token = tokenProvider();
  if (!token || !url.startsWith("https://github.com/")) return [];
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return ["-c", `http.https://github.com/.extraHeader=Authorization: Basic ${basic}`];
}

function gitRun(args: string[], cwd: string, extraEnv: Record<string, string> = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    // GIT_CONFIG_* statt -c: so steht der Header nicht in der Prozessliste
    const env: Record<string, string> = { ...process.env as Record<string, string>, GIT_TERMINAL_PROMPT: "0", ...extraEnv };
    const child = spawn("git", args, { cwd, env });
    let err = "";
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(err.trim().split("\n").slice(-3).join("\n") || `git ${args[0]} fehlgeschlagen`)));
  });
}

/** Header-Konfiguration als Umgebungsvariablen (GIT_CONFIG_COUNT/KEY/VALUE) */
function authEnv(url: string): Record<string, string> {
  const a = gitAuthArgs(url);
  if (!a.length) return {};
  const [key, ...rest] = a[1].split("=");
  return { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: key, GIT_CONFIG_VALUE_0: rest.join("=") };
}

export async function cloneRepo(url: string, dest: string) {
  await gitRun(["clone", "--quiet", url, dest], path.dirname(dest), authEnv(url));
}

/** Holt den neuesten Stand des Standard-Branches (nur für von Lenzo geklonte Repos) */
export async function updateRepo(url: string, dir: string) {
  await gitRun(["pull", "--ff-only", "--quiet"], dir, authEnv(url));
}
