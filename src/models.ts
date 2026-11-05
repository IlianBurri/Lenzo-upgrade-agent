// Welche Modelle ein Agent nutzen kann, pro Anbieter, für die Dropdowns.
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { query } from "@anthropic-ai/claude-agent-sdk";
import { childEnv } from "./shell.js";
import { codexUsage } from "./usage.js";

export interface ModelOption { value: string; label: string; description?: string }
export interface ProviderModels { available: boolean; auth: string; models: ModelOption[]; error?: string }

let claudeCache: { at: number; data: ProviderModels } | null = null;

/** Liste des Kontos über eine Sitzung ohne Nachricht: kein Modellaufruf, kein Kontingent */
async function claudeModels(): Promise<ProviderModels> {
  if (claudeCache && Date.now() - claudeCache.at < 3600_000) return claudeCache.data;
  const auth = process.env.ANTHROPIC_API_KEY ? "api-key" : process.env.CLAUDE_CODE_OAUTH_TOKEN ? "oauth-token" : "claude-login";
  const abort = new AbortController();
  async function* never() { await new Promise((r) => abort.signal.addEventListener("abort", r)); }
  try {
    const q = query({ prompt: never() as never, options: { cwd: os.tmpdir(), tools: [], settingSources: [], abortController: abort, env: childEnv() } });
    const list = await Promise.race([
      q.supportedModels(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Zeitüberschreitung")), 20_000)),
    ]);
    const data: ProviderModels = {
      available: true, auth,
      models: list.filter((m) => m.value !== "default").map((m) => ({ value: m.value, label: m.displayName, description: m.description })),
    };
    claudeCache = { at: Date.now(), data };
    return data;
  } catch (err) {
    return { available: false, auth, models: [], error: (err as Error).message };
  } finally {
    abort.abort();
  }
}

/** Codex hat keine Modell-Abfrage: Modelle aus den bisherigen Codex-Sitzungen anbieten */
async function codexModels(): Promise<ProviderModels> {
  const loggedIn = existsSync(path.join(os.homedir(), ".codex", "auth.json"));
  const auth = process.env.OPENAI_API_KEY ? "api-key" : loggedIn ? "chatgpt-login" : "none";
  const usage = await codexUsage();
  const seen = Object.keys(usage.models).filter((m) => m !== "unbekannt" && !m.includes("review"));
  return { available: auth !== "none", auth, models: seen.map((m) => ({ value: m, label: m, description: "bisher in Codex benutzt" })) };
}

export async function availableModels() {
  const [claude, codex] = await Promise.all([claudeModels(), codexModels()]);
  return { claude, codex };
}
