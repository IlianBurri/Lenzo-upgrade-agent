// Ein Lauf bekommt eine eigene Vercel Sandbox: frische VM, nur dieses Repo, wird
// danach gestoppt. Der Server klont, startet den Worker und ist danach raus. Eine
// Function darf nur Minuten laufen, der Lauf meldet sich per HTTP zurück.
//
// Das GitHub-Token ist nur in zwei Momenten in der Sandbox, beide ohne Agent:
// beim Klonen (danach entfernt) und beim Push (nur für diesen einen Befehl).
import { readFileSync } from "node:fs";
import path from "node:path";
import { Sandbox } from "@vercel/sandbox";

const WORKER_DIR = "/tmp/relvo";

/**
 * Die Sandbox klont in einen Unterordner mit dem Namen des Repos, im Standard-Image
 * also /vercel/<repo>. Den Arbeitsordner liefert die Sitzung selbst.
 */
export const repoDir = (cwd: string, fullNameOrUrl: string) =>
  path.posix.join(cwd, fullNameOrUrl.replace(/\.git$/, "").replace(/\/$/, "").split("/").pop()!);
/** Knapp unter dem Hobby-Limit von 45 Minuten pro Sitzung */
export const RUN_LIMIT_MS = 40 * 60_000;

/** Was der Agent erreichen darf. Weitere Hosts über RELVO_SANDBOX_ALLOW (kommagetrennt). */
const NETWORK_ALLOW = [
  "registry.npmjs.org", "*.npmjs.org", "registry.yarnpkg.com",
  "github.com", "*.github.com", "*.githubusercontent.com",
  "api.anthropic.com", "*.anthropic.com", "claude.ai", "*.claude.ai",
  "api.openai.com", "*.openai.com", "chatgpt.com",
];

export const sandboxName = (runId: string) => `relvo-${runId}`;

export interface WorkerConfig {
  runId: string;
  /** Fehlt bei älteren Läufen = upgrade */
  kind?: "upgrade" | "task";
  task?: string;
  /** Folge-Auftrag: auf diesem bestehenden Branch weiterarbeiten statt einen neuen anzulegen */
  branch?: string;
  pkg: string;
  version: string;
  checks: string[];
  rounds: number;
  budgetUsd: number;
  maxTurns: number;
  model?: string;
  provider: "claude" | "codex" | "opencode";
  allowedTools: string[];
  instructions: string;
  /** Builder: Dateien, die der Agent nicht ändern darf */
  protectedPaths?: string[];
  /** Builder: anhalten, wenn ungewöhnlich viel gelöscht würde */
  guardDeletions?: boolean;
  /** Builder: fertige Seite im Browser prüfen */
  proof?: "next" | "static";
  /** Builder: Seite während der Arbeit über einen Tunnel zeigen */
  live?: boolean;
}

export interface StartInput { cloneUrl: string; githubToken: string; config: WorkerConfig; callbackUrl: string; runToken: string }
export interface PushInput { sandbox: string; fullName: string; branch: string; githubToken: string }

export interface SandboxApi {
  start(input: StartInput): Promise<void>;
  push(input: PushInput): Promise<void>;
  stop(sandbox: string): Promise<void>;
}

/** Anmeldung für genau einen Git-Befehl, wie in src/server/remote.ts: steht nicht in der Prozessliste */
function gitAuthEnv(token: string): Record<string, string> {
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return {
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "http.https://github.com/.extraHeader",
    GIT_CONFIG_VALUE_0: `Authorization: Basic ${basic}`,
  };
}

function agentEnv(): Record<string, string> {
  const env: Record<string, string> = {
    GIT_AUTHOR_NAME: "Lenzo", GIT_AUTHOR_EMAIL: "relvo@users.noreply.github.com",
    GIT_COMMITTER_NAME: "Lenzo", GIT_COMMITTER_EMAIL: "relvo@users.noreply.github.com",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
  };
  for (const key of ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "OPENAI_API_KEY"]) {
    const value = process.env[key];
    if (value) env[key] = value;
  }
  return env;
}

async function must(sandbox: Sandbox, what: string, cwd: string, cmd: string, args: string[], env?: Record<string, string>) {
  const result = await sandbox.runCommand({ cmd, args, cwd, env });
  if (result.exitCode !== 0) throw new Error(`${what} fehlgeschlagen: ${(await result.stderr()).slice(-500)}`);
}

export const vercelSandbox: SandboxApi = {
  async start({ cloneUrl, githubToken, config, callbackUrl, runToken }) {
    const allow = [
      ...NETWORK_ALLOW, new URL(callbackUrl).hostname,
      ...(process.env.RELVO_SANDBOX_ALLOW ?? "").split(",").map((h) => h.trim()).filter(Boolean),
    ];
    const sandbox = await Sandbox.create({
      name: sandboxName(config.runId),
      source: { type: "git", url: cloneUrl, username: "x-access-token", password: githubToken },
      resources: { vcpus: 2 },
      timeout: RUN_LIMIT_MS,
      persistent: false,
      networkPolicy: { allow },
      env: agentEnv(),
      tags: { app: "relvo", run: config.runId },
    });
    try {
      const repo = repoDir(sandbox.cwd, cloneUrl);
      // Folge-Auftrag: den Branch holen, solange der Klon noch Zugang hat
      if (config.branch) await must(sandbox, "Branch holen", repo, "git", ["fetch", "origin", `${config.branch}:refs/remotes/origin/${config.branch}`]);
      // Der Klon soll keine Zugangsdaten behalten, bevor der Agent startet
      await must(sandbox, "Token entfernen", repo, "git", ["remote", "set-url", "origin", cloneUrl]);
      const worker = path.join(process.cwd(), "dist-worker");
      await sandbox.writeFiles([
        { path: `${WORKER_DIR}/worker.mjs`, content: readFileSync(path.join(worker, "worker.mjs")) },
        { path: `${WORKER_DIR}/package.json`, content: readFileSync(path.join(worker, "package.json")) },
      ]);
      await sandbox.runCommand({
        cmd: "sh",
        args: ["-c", `cd ${WORKER_DIR} && npm install --omit=dev --no-audit --no-fund && node worker.mjs`],
        env: {
          RELVO_RUN_TOKEN: runToken, RELVO_CALLBACK_URL: callbackUrl,
          RELVO_RUN_CONFIG: JSON.stringify(config), RELVO_REPO_DIR: repo,
        },
        detached: true,
      });
    } catch (err) {
      await sandbox.stop().catch(() => undefined);
      throw err;
    }
  },

  // Hooks aus und feste Adresse: der Agent hatte Schreibzugriff auf .git, und dieser
  // Befehl ist der einzige, der das Token sieht.
  async push({ sandbox, fullName, branch, githubToken }) {
    const box = await Sandbox.get({ name: sandbox });
    await must(box, "Push", repoDir(box.cwd, fullName), "git", [
      "-c", "core.hooksPath=/dev/null", "push", `https://github.com/${fullName}.git`, `HEAD:refs/heads/${branch}`,
    ], gitAuthEnv(githubToken));
  },

  async stop(sandbox) {
    const box = await Sandbox.get({ name: sandbox });
    await box.stop();
  },
};
