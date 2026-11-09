// Drittes Agent-Backend: OpenCode (Open Source, viele Anbieter). Läuft als Befehl ohne Bildschirm:
//   opencode run --format json --auto --model anbieter/modell "Auftrag"
// Belegt für OpenCode 1.x (opencode.ai/docs/cli, Abschnitt run). Schlüssel liest OpenCode selbst aus der
// Umgebung (ANTHROPIC_API_KEY, OPENAI_API_KEY, …). Prompt, Checks und das Nachprüfen durch Lenzo bleiben gleich.
import { spawn } from "node:child_process";
import { childEnv } from "./shell.js";
import type { AgentOutcome, AgentTask } from "./agent.js";
import type { Logger } from "./log.js";

/** Feste Hauptversion: eine neue (2.x) ändert Flags und Rechte, darum erst nach Prüfung anheben */
const PACKAGE = "opencode-ai@1";
const short = (s: string) => (s.length > 80 ? s.slice(0, 77) + "…" : s);

/**
 * Liest die JSON-Ereignisse von «opencode run --format json» Zeile für Zeile: Antwort, Werkzeuge fürs Log,
 * Tokens und Kosten. Unbekannte Ereignisse werden übersprungen, damit eine neue Version den Lauf nicht abbricht.
 */
export function opencodeReader(log: Logger) {
  let summary = "";
  let costUsd = 0;
  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const line = (text: string) => {
    let ev: any;
    try { ev = JSON.parse(text); } catch { return; }
    const part = ev?.part ?? ev;
    if (part?.type === "text" && typeof part.text === "string" && part.text.trim()) {
      summary = part.text.trim();
      log({ kind: "agent", text: short(summary) });
    } else if (part?.type === "tool" && part.tool) {
      const target = part.state?.input?.filePath ?? part.state?.input?.command ?? "";
      log({ kind: "tool", text: `${part.tool} ${short(String(target))}`.trim() });
    }
    const used = part?.tokens;
    if (used && typeof used === "object") {
      tokens.input += Number(used.input) || 0;
      tokens.output += (Number(used.output) || 0) + (Number(used.reasoning) || 0);
      tokens.cacheRead += Number(used.cache?.read) || 0;
      tokens.cacheWrite += Number(used.cache?.write) || 0;
    }
    if (typeof part?.cost === "number") costUsd += part.cost;
    if (ev?.type === "error" || part?.type === "error") log({ kind: "error", text: short(String(ev.error?.message ?? ev.message ?? part?.error ?? "Fehler")) });
  };
  return { line, result: (): AgentOutcome => ({ summary, costUsd, tokens }) };
}

export async function runOpencodeAgent(t: AgentTask, prompt: string): Promise<AgentOutcome> {
  const args = ["-y", PACKAGE, "run", "--format", "json", "--auto", "--dir", t.cwd, ...(t.model ? ["--model", t.model] : []), prompt];
  const env = childEnv({
    // Ohne Rückfragen arbeiten (wie acceptEdits bei Claude). Grenze ist der Lauf selbst (Actions oder Sandbox).
    OPENCODE_PERMISSION: JSON.stringify({ edit: "allow", bash: "allow", webfetch: "allow" }),
  });
  const reader = opencodeReader(t.log);
  let buffer = "";
  let overBudget = false;

  const code = await new Promise<number>((resolve, reject) => {
    const child = spawn("npx", args, { cwd: t.cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    const stop = () => child.kill("SIGTERM");
    t.signal?.addEventListener("abort", stop, { once: true });
    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      lines.forEach(reader.line);
      // OpenCode kennt selbst kein Budget: Sobald die gemeldeten Kosten es erreichen, wird der Agent gestoppt
      if (!overBudget && reader.result().costUsd >= t.maxBudgetUsd) {
        overBudget = true;
        t.log({ kind: "warn", text: `Budget von ${t.maxBudgetUsd.toFixed(2)} erreicht, Agent gestoppt.` });
        stop();
      }
    });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => { stderr = (stderr + chunk.toString("utf8")).slice(-2000); });
    child.on("error", reject);
    child.on("close", (c) => {
      t.signal?.removeEventListener("abort", stop);
      if (buffer.trim()) reader.line(buffer);
      if (c !== 0 && stderr.trim()) t.log({ kind: "warn", text: short(stderr.trim().split("\n").pop() ?? "") });
      resolve(c ?? 1);
    });
  });
  if (t.signal?.aborted) throw new Error("Abgebrochen");
  const out = reader.result();
  if (overBudget && !out.summary) out.summary = "(Agent abgebrochen: Budget aufgebraucht)";
  if (code !== 0 && !out.summary) out.summary = `(OpenCode abgebrochen, Exit-Code ${code})`;
  return out;
}
