// Der eigentliche KI-Teil: Claude bekommt Changelog + Fehler und repariert den Code.
import { query } from "@anthropic-ai/claude-agent-sdk";
import { childEnv, type CheckResult } from "./shell.js";
import type { Logger } from "./log.js";

/** Standard-Tools, wenn ein Agent-Profil nichts anderes sagt. */
export const DEFAULT_TOOLS = ["Read", "Edit", "Write", "Glob", "Grep", "Bash", "WebFetch"];

export interface AgentTask {
  cwd: string;
  pkg: string;
  from: string;
  to: string;
  changelog: string;
  checks: string[];
  failures: CheckResult[];
  round: number;
  maxTurns: number;
  /** Höchstens so viel darf diese Runde kosten, danach bricht das SDK ab. */
  maxBudgetUsd: number;
  model?: string;
  /** Tools, die der Agent ohne Rückfrage benutzen darf (Standard: DEFAULT_TOOLS). */
  allowedTools?: string[];
  /** Zusätzliche Anweisungen aus dem Agent-Profil, werden an den Prompt angehängt. */
  instructions?: string;
  log: Logger;
  signal?: AbortSignal;
}

export interface AgentOutcome {
  summary: string;
  costUsd: number;
}

function buildPrompt(t: AgentTask): string {
  const failures = t.failures
    .map((f) => `### \`${f.command}\` ist fehlgeschlagen\n\`\`\`\n${f.output}\n\`\`\``)
    .join("\n\n");

  return `Du bist ein Upgrade-Agent. Das Paket **${t.pkg}** wurde in diesem Projekt von
Version ${t.from} auf ${t.to} aktualisiert (package.json ist schon angepasst und installiert).
Deine Aufgabe: Den Code des Projekts so anpassen, dass er mit ${t.pkg} ${t.to} korrekt funktioniert.

Regeln:
- Ändere nur, was für das Upgrade nötig ist. Kein Refactoring, keine Stiländerungen.
- Ersetze entfernte oder veraltete (deprecated) APIs durch die neuen, wie es Changelog bzw. Migration Guide verlangen.
- Suche auch nach betroffenen Stellen, die die Checks nicht finden (z. B. umbenannte Optionen, geändertes Verhalten).
- Falls es einen offiziellen Migration Guide gibt, lies ihn (WebFetch).
- Schreibe ohne Emojis.
- Ändere NICHT die Version von ${t.pkg} zurück und deaktiviere keine Tests oder Lint-Regeln.
- Prüfe deine Arbeit selbst mit diesen Befehlen, bis sie durchlaufen:
${t.checks.map((c) => `  - ${c}`).join("\n") || "  - (keine automatischen Checks vorhanden – sei besonders sorgfältig)"}

Am Ende: Schreibe eine kurze Zusammenfassung auf Deutsch – welche Dateien du geändert hast und warum
(je eine Zeile pro Änderung), plus alles, was ein Mensch noch von Hand testen sollte.

## Release Notes zwischen ${t.from} und ${t.to}
${t.changelog}

${t.instructions?.trim() ? `## Zusätzliche Anweisungen\n${t.instructions.trim()}\n` : ""}
${failures ? `## Aktuelle Fehler (Runde ${t.round})\n${failures}` : "## Aktueller Stand\nAlle Checks laufen durch. Suche trotzdem nach veralteten APIs laut Changelog und passe sie an."}
`;
}

export async function runAgent(t: AgentTask): Promise<AgentOutcome> {
  let summary = "";
  let costUsd = 0;
  const abortController = new AbortController();
  t.signal?.addEventListener("abort", () => abortController.abort(), { once: true });

  for await (const msg of query({
    prompt: buildPrompt(t),
    options: {
      cwd: t.cwd,
      model: t.model,
      maxTurns: t.maxTurns,
      maxBudgetUsd: t.maxBudgetUsd,
      // Nur Einstellungen und CLAUDE.md aus dem Projekt laden, nicht die aus
      // ~/.claude (dort können Plugins, Hooks und MCP-Server des Nutzers stehen).
      settingSources: ["project"],
      // Diese Tools darf der Agent ohne Rückfrage benutzen. Er arbeitet auf einem
      // eigenen Git-Branch, du kannst also alles mit git zurücksetzen.
      allowedTools: t.allowedTools?.length ? t.allowedTools : DEFAULT_TOOLS,
      permissionMode: "acceptEdits",
      abortController,
      env: childEnv(),
    },
  })) {
    if (msg.type === "assistant") {
      for (const block of msg.message.content) {
        if (block.type === "text" && block.text.trim()) t.log({ kind: "agent", text: block.text.trim() });
        if (block.type === "tool_use") t.log({ kind: "tool", text: `${block.name} ${describeTool(block.input)}` });
      }
    } else if (msg.type === "result") {
      costUsd = msg.total_cost_usd ?? 0;
      summary =
        msg.subtype === "success" ? msg.result
        : msg.subtype === "error_max_budget_usd" ? `(Agent abgebrochen: Budget von $${t.maxBudgetUsd.toFixed(2)} aufgebraucht)`
        : `(Agent abgebrochen: ${msg.subtype})`;
    }
  }
  return { summary, costUsd };
}

function describeTool(input: unknown): string {
  const i = input as Record<string, unknown>;
  const text = String(i.file_path ?? i.command ?? i.pattern ?? i.url ?? "");
  return text.length > 80 ? text.slice(0, 77) + "…" : text;
}
