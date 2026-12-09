// Zweites Agent-Backend: OpenAI Codex über das offizielle SDK (@openai/codex-sdk).
// Prompt, Checks und das Nachprüfen durch Lenzo bleiben gleich; nur der Agent
// dazwischen ist ein anderer. Anmeldung: OPENAI_API_KEY oder «codex login»
// (ChatGPT-Abo, gespeichert in ~/.codex).
import { Codex, type ThreadItem } from "@openai/codex-sdk";
import { childEnv } from "./shell.js";
import type { AgentOutcome, AgentTask } from "./agent.js";
import { env } from "./env.js";

const short = (s: string) => (s.length > 80 ? s.slice(0, 77) + "…" : s);

export async function runCodexAgent(t: AgentTask, prompt: string): Promise<AgentOutcome> {
  const codex = new Codex({ env: childEnv() });
  const tools = t.allowedTools ?? [];
  const thread = codex.startThread({
    workingDirectory: t.cwd,
    model: t.model || undefined,
    // Ohne Rückfragen arbeiten (wie acceptEdits bei Claude); Schreiben nur im Projekt.
    // In Containern ohne Landlock-Unterstützung: LENZO_CODEX_SANDBOX=danger-full-access
    // (der Container selbst ist dann die Grenze).
    sandboxMode: (env("CODEX_SANDBOX") as "workspace-write" | "danger-full-access" | undefined) ?? "workspace-write",
    approvalPolicy: "never",
    networkAccessEnabled: true,
    webSearchMode: tools.includes("WebSearch") || tools.includes("WebFetch") ? "live" : "disabled",
    skipGitRepoCheck: true,
  });

  let summary = "";
  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const describe = (item: ThreadItem) => {
    switch (item.type) {
      case "command_execution": return `Bash ${short(item.command)}`;
      case "file_change": return `Edit ${short(item.changes.map((c) => c.path).join(", "))}`;
      case "web_search": return `WebSearch ${short(item.query)}`;
      case "mcp_tool_call": return `${item.server}.${item.tool}`;
      default: return "";
    }
  };

  try {
    const { events } = await thread.runStreamed(prompt, { signal: t.signal });
    for await (const ev of events) {
      if (ev.type === "item.started") {
        const text = describe(ev.item);
        if (text) t.log({ kind: "tool", text });
      } else if (ev.type === "item.completed" && ev.item.type === "agent_message" && ev.item.text.trim()) {
        summary = ev.item.text.trim();
        t.log({ kind: "agent", text: summary });
      } else if (ev.type === "item.completed" && ev.item.type === "error") {
        t.log({ kind: "warn", text: ev.item.message });
      } else if (ev.type === "turn.completed") {
        // Codex zählt gecachte Eingabe-Tokens in input_tokens mit
        tokens.input += Math.max(0, ev.usage.input_tokens - ev.usage.cached_input_tokens);
        tokens.cacheRead += ev.usage.cached_input_tokens;
        tokens.cacheWrite += ev.usage.cache_write_input_tokens;
        tokens.output += ev.usage.output_tokens;
      } else if (ev.type === "turn.failed" || ev.type === "error") {
        const message = ev.type === "error" ? ev.message : ev.error.message;
        summary = `(Codex abgebrochen: ${message})`;
        t.log({ kind: "error", text: message });
      }
    }
  } catch (err) {
    if (t.signal?.aborted) throw err;
    summary = `(Codex abgebrochen: ${(err as Error).message})`;
    t.log({ kind: "error", text: (err as Error).message });
  }
  // Codex meldet keine Kosten in Dollar
  return { summary, costUsd: 0, tokens };
}
