// Läuft in der Sandbox: führt runUpgrade aus und schickt Log und Ergebnis an den
// Server. Dieselbe Funktion wie in der CLI, nur das Drumherum ist anders.
import { runUpgrade } from "../upgrade.js";
import type { LogLine } from "../server/types.js";
import type { WorkerConfig } from "./sandbox.js";

const token = process.env.RELVO_RUN_TOKEN!;
const callback = process.env.RELVO_CALLBACK_URL!;
const repo = process.env.RELVO_REPO_DIR!;
const config = JSON.parse(process.env.RELVO_RUN_CONFIG!) as WorkerConfig;

const post = async (action: string, body: unknown): Promise<Response> => {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${callback}/api/internal/runs/${config.runId}/${action}`, {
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

// Log gesammelt alle zwei Sekunden senden, nicht pro Zeile
let pending: LogLine[] = [];
const flush = async () => {
  if (!pending.length) return;
  const lines = pending;
  pending = [];
  await post("log", { lines }).catch((err) => console.error(`Log nicht gesendet: ${err.message}`));
};
const timer = setInterval(() => void flush(), 2000);

try {
  const result = await runUpgrade({
    repo, pkg: config.pkg, version: config.version, checks: config.checks, rounds: config.rounds,
    budgetUsd: config.budgetUsd, maxTurns: config.maxTurns, model: config.model, provider: config.provider,
    allowedTools: config.allowedTools, instructions: config.instructions,
    log: (e) => { pending.push({ t: new Date().toISOString(), ...e }); },
    // Der Server hat ein GitHub-Token und damit kein Rate-Limit, die Sandbox bekommt keins
    changelog: async (_pkg, from, to) => (await (await post("changelog", { from, to })).json()).changelog,
  });
  clearInterval(timer);
  await flush();
  await post("finish", { result });
} catch (err) {
  clearInterval(timer);
  await flush();
  await post("finish", { error: (err as Error).message }).catch(() => undefined);
  process.exitCode = 1;
}
