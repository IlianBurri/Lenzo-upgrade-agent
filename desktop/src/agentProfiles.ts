// Agenten-Profile: Name, Anbieter, Modell, Temperatur und Rolle. Gespeichert im Speicher der App (localStorage).
// Keine Schlüssel hier: die liegen im Schlüsselbund.
import { permsOf, type Perms } from "./permissions";
import type { AvatarChoice } from "./avatar";
import type { ApiProvider } from "./apiAgent";

/** Wie der Agent mit dir arbeitet: im Assistenten gewählt, geht mit dem ersten Auftrag jeder Sitzung mit (teammate.ts) */
export interface Prefs {
  tone: "locker" | "sachlich" | "herzlich";
  length: "kurz" | "normal" | "ausfuehrlich";
  language: "de" | "en";
  autonomy: "fragt" | "ausgewogen" | "selbststaendig";
  /** Was der Agent über dich oder das Projekt wissen soll */
  about: string;
}

export type Provider = "claude-cli" | "codex-cli" | "copilot-cli" | "opencode-cli" | "anthropic-api" | "openai-api" | "openrouter-api" | "gemini-api" | "ollama-api";

export const PROVIDERS: { id: Provider; label: string; usesKey: boolean; temperature: boolean }[] = [
  { id: "claude-cli", label: "Claude Code (CLI)", usesKey: false, temperature: false },
  { id: "codex-cli", label: "Codex (CLI)", usesKey: false, temperature: false },
  { id: "copilot-cli", label: "GitHub Copilot (CLI)", usesKey: false, temperature: false },
  { id: "opencode-cli", label: "OpenCode (CLI)", usesKey: false, temperature: false },
  { id: "anthropic-api", label: "Anthropic (API)", usesKey: true, temperature: true },
  { id: "openai-api", label: "OpenAI (API)", usesKey: true, temperature: true },
  { id: "openrouter-api", label: "OpenRouter (API, viele Modelle)", usesKey: true, temperature: true },
  { id: "gemini-api", label: "Google Gemini (API)", usesKey: true, temperature: true },
  { id: "ollama-api", label: "Ollama (lokal, ohne Schlüssel)", usesKey: false, temperature: true },
];

/** Wer im Chat arbeitet: eines der CLIs oder Lenzos eigene Schleife über die API eines Anbieters (apiAgent.ts) */
export type CliKind = "claude" | "codex" | "copilot" | "opencode";
export type AgentKind = CliKind | ApiProvider;
export const agentOf = (p: Provider | undefined): AgentKind =>
  (p ? p.slice(0, -4) : "claude") as AgentKind;
export const providerOf = (a: AgentKind): Provider => (isApi(a) ? `${a}-api` : `${a}-cli`);
export const isApi = (a: AgentKind): a is ApiProvider => a !== "claude" && a !== "codex" && !isAcp(a);
/** Läuft über das Agent Client Protocol (acp.rs) */
export const isAcp = (a: AgentKind): a is "copilot" | "opencode" => a === "copilot" || a === "opencode";
export const AGENT_KINDS: [AgentKind, string][] = [
  ["claude", "Claude Code"], ["codex", "Codex"], ["copilot", "GitHub Copilot"], ["opencode", "OpenCode"], ["anthropic", "Anthropic (API)"], ["openai", "OpenAI (API)"],
  ["openrouter", "OpenRouter (API)"], ["gemini", "Gemini (API)"], ["ollama", "Ollama (lokal)"],
];
/** Modell, wenn keins gewählt ist. Bei den anderen API-Anbietern muss eins gewählt sein. */
export const defaultModel = (a: AgentKind): string => (a === "anthropic" ? "claude-sonnet-5-5" : "");

export interface AgentProfile {
  id: string;
  name: string;
  provider: Provider;
  model: string;
  temperature: number;
  role: string;
  /** Skill-IDs aus skills.ts, optional */
  skills?: string[];
  /** Darf der Agent Webseiten abrufen und im Web suchen? Fehlt der Wert, gilt der Standard der Vorlage. */
  browser?: boolean;
  /** Rechte pro Bereich (permissions.ts). Fehlt ein Bereich, gilt der vorsichtige Standard. */
  perms?: Partial<Perms>;
  /** Rollenname, wenn der Agent einen eigenen Namen trägt («Mila», Backend-Entwicklerin) */
  title?: string;
  avatar?: AvatarChoice;
  prefs?: Prefs;
  /** Tagesbudget in Dollar (Kosten laut Claude Code). Leer oder 0 = ohne Grenze. */
  budget?: number;
  /** «Dein Buddy», dein persönlicher Manager: steht in der Seitenleiste über allen anderen. Höchstens einer. */
  personal?: boolean;
  /** Arbeitet direkt im Projektordner statt in einer eigenen Arbeitskopie (workCopy.ts) */
  direct?: boolean;
}

/** Browser-Zugriff: aus den Rechten, bei älteren Profilen ohne Rechte nur für den Researcher */
export const hasBrowser = (p: Pick<AgentProfile, "name" | "browser" | "perms"> | undefined) => permsOf(p).web !== "aus";

export function validate(p: Omit<AgentProfile, "id">): string {
  if (!p.name.trim()) return "Der Agent braucht einen Namen.";
  if (!PROVIDERS.some((x) => x.id === p.provider)) return "Unbekannter Anbieter.";
  // Diese CLIs wählen ohne Angabe selbst
  if (!p.model.trim() && !["codex-cli", "copilot-cli", "opencode-cli"].includes(p.provider)) return "Bitte ein Modell angeben.";
  if (!(p.temperature >= 0 && p.temperature <= 1)) return "Die Temperatur liegt zwischen 0 und 1.";
  return "";
}

/** Temperatur gilt nur bei API-Anbietern. Bei den CLIs wird sie gespeichert, aber nicht angewendet. */
export const temperatureApplies = (provider: Provider) => PROVIDERS.find((x) => x.id === provider)?.temperature ?? false;

const KEY = "lenzo.agents";

export function loadProfiles(storage: Pick<Storage, "getItem"> = localStorage): AgentProfile[] {
  try {
    const list = JSON.parse(storage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((p) => p && typeof p.id === "string" && typeof p.name === "string") : [];
  } catch {
    return [];
  }
}

export function saveProfiles(list: AgentProfile[], storage: Pick<Storage, "setItem"> = localStorage): void {
  storage.setItem(KEY, JSON.stringify(list));
  cache = null;
}

// Für Profilbilder: Profile nach Namen, nur neu gelesen, wenn sich der gespeicherte Text ändert
let cache: { raw: string | null; byName: Map<string, AgentProfile> } | null = null;
export function profileByName(name: string): AgentProfile | undefined {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { return undefined; }
  if (!cache || cache.raw !== raw) cache = { raw, byName: new Map(loadProfiles().map((p) => [p.name, p])) };
  return cache.byName.get(name);
}
