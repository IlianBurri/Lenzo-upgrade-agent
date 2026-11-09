// Führt runUpgrade aus und schickt Log und Ergebnis an den Server. Dieselbe Funktion
// wie in der CLI, nur das Drumherum ist anders. Zwei Umgebungen:
//
//   Vercel Sandbox:  node worker.mjs          Token und Auftrag kommen per Umgebung
//   GitHub Actions:  node worker.mjs run      holt Token und Auftrag mit dem OIDC-Nachweis
//                    node worker.mjs finish   meldet das Ergebnis, nachdem der Branch gepusht ist
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { runUpgrade, type UpgradeResult } from "../upgrade.js";
import { runTask } from "../task.js";
import type { LogLine } from "../server/types.js";
import type { WorkerConfig } from "./sandbox.js";

const mode = process.argv[2] ?? "sandbox";
const callback = process.env.RELVO_CALLBACK_URL!.replace(/\/$/, "");
const runIdFromEnv = process.env.RELVO_RUN_ID ?? "";
// Zwischen den Schritten des Workflows: Lauf-Token und Ergebnis
const state = (name: string) => path.join(process.env.RUNNER_TEMP ?? "/tmp", `relvo-${name}`);

let runId = runIdFromEnv;
let token = process.env.RELVO_RUN_TOKEN ?? "";

const post = async (action: string, body: unknown): Promise<Response> => {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${callback}/api/internal/runs/${runId}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      if (res.ok) return res;
      throw new Error(`Antwort ${res.status}`);
    } catch (err) {
      if (attempt >= 5) throw err;
      await new Promise((r) => setTimeout(r, attempt * 1000));
    }
  }
};

/** Holt im Workflow ein von GitHub signiertes Token für genau diese Lenzo-Adresse */
async function claimInActions(): Promise<WorkerConfig> {
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL, requestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !requestToken) throw new Error("Kein OIDC-Zugang. Fehlt im Workflow «permissions: id-token: write»?");
  const oidc = await fetch(`${url}&audience=${encodeURIComponent(callback)}`, { headers: { Authorization: `bearer ${requestToken}` } });
  if (!oidc.ok) throw new Error(`OIDC-Token von GitHub nicht erhalten (${oidc.status}).`);
  const { value } = await oidc.json() as { value: string };
  const res = await fetch(`${callback}/api/actions/claim`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${value}` },
    body: JSON.stringify({ runId }),
  });
  const data = await res.json().catch(() => ({})) as { runToken?: string; config?: WorkerConfig; error?: string };
  if (!res.ok || !data.runToken || !data.config) throw new Error(`Lenzo hat den Lauf nicht freigegeben: ${data.error ?? res.status}`);
  token = data.runToken;
  writeFileSync(state("token"), token, { mode: 0o600 });
  return data.config;
}

async function upgrade(config: WorkerConfig, repo: string): Promise<UpgradeResult> {
  // Log gesammelt alle zwei Sekunden senden, nicht pro Zeile
  let pending: LogLine[] = [];
  const flush = async () => {
    if (!pending.length) return;
    const lines = pending;
    pending = [];
    await post("log", { lines }).catch((err) => console.error(`Log nicht gesendet: ${err.message}`));
  };
  const timer = setInterval(() => void flush(), 2000);
  const common = {
    repo, checks: config.checks, rounds: config.rounds,
    budgetUsd: config.budgetUsd, maxTurns: config.maxTurns, model: config.model, provider: config.provider,
    allowedTools: config.allowedTools, instructions: config.instructions,
    log: (e: Omit<LogLine, "t">) => { pending.push({ t: new Date().toISOString(), ...e }); console.log(`[${e.kind}] ${e.text}`); },
  };
  try {
    if (config.kind === "task") return await runTask({ ...common, task: config.task ?? "", branch: config.branch, protectedPaths: config.protectedPaths, guardDeletions: config.guardDeletions, proof: config.proof, onLive: config.live ? async (url) => { await post("live", { url }); } : undefined });
    return await runUpgrade({
      ...common, pkg: config.pkg, version: config.version,
      // Der Server hat ein GitHub-Token und damit kein Rate-Limit, der Lauf bekommt keins
      changelog: async (_pkg, from, to) => (await (await post("changelog", { from, to })).json()).changelog,
    });
  } finally {
    clearInterval(timer);
    await flush();
  }
}

async function main() {
  if (mode === "sandbox") {
    const config = JSON.parse(process.env.RELVO_RUN_CONFIG!) as WorkerConfig;
    runId = config.runId;
    try {
      await post("finish", { result: await upgrade(config, process.env.RELVO_REPO_DIR!) });
    } catch (err) {
      await post("finish", { error: (err as Error).message }).catch(() => undefined);
      process.exitCode = 1;
    }
    return;
  }

  if (!/^[\w-]{1,40}$/.test(runId)) throw new Error("Ungültige Lauf-Nummer.");

  if (mode === "run") {
    const config = await claimInActions();
    try {
      const result = await upgrade(config, process.env.GITHUB_WORKSPACE ?? process.cwd());
      writeFileSync(state("result.json"), JSON.stringify(result));
      // Nur ein sauberer Branch-Name geht an den Push-Schritt, sonst wird nichts gepusht
      if (result.commit && result.branch && /^(upgrade|relvo)\/[\w.@-]+$/.test(result.branch) && process.env.GITHUB_OUTPUT) {
        appendFileSync(process.env.GITHUB_OUTPUT, `branch=${result.branch}\n`);
      }
    } catch (err) {
      writeFileSync(state("error.txt"), (err as Error).message);
      throw err;
    }
    return;
  }

  if (mode === "finish") {
    // Kein Token heisst: der Lauf wurde nie freigegeben, es gibt nichts zu melden
    if (!existsSync(state("token"))) return;
    token = readFileSync(state("token"), "utf8");
    if (existsSync(state("result.json"))) {
      await post("finish", { result: JSON.parse(readFileSync(state("result.json"), "utf8")) });
    } else {
      const error = existsSync(state("error.txt")) ? readFileSync(state("error.txt"), "utf8") : "Der Workflow ist vor dem Ende abgebrochen.";
      await post("finish", { error });
    }
    return;
  }

  throw new Error(`Unbekannter Modus: ${mode}`);
}

await main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
