// Agenten-Profile: Name, Anbieter, Modell, Temperatur und Rolle. Gespeichert im Speicher der App (localStorage).
// Keine Schlüssel hier: die liegen im Schlüsselbund.

export type Provider = "claude-cli" | "codex-cli" | "anthropic-api" | "openai-api";

export const PROVIDERS: { id: Provider; label: string; usesKey: boolean; temperature: boolean }[] = [
  { id: "claude-cli", label: "Claude Code (CLI)", usesKey: false, temperature: false },
  { id: "codex-cli", label: "Codex (CLI)", usesKey: false, temperature: false },
  { id: "anthropic-api", label: "Anthropic (API)", usesKey: true, temperature: true },
  { id: "openai-api", label: "OpenAI (API)", usesKey: true, temperature: true },
];

export interface AgentProfile {
  id: string;
  name: string;
  provider: Provider;
  model: string;
  temperature: number;
  role: string;
  /** Skill-IDs aus skills.ts, optional */
  skills?: string[];
}

export function validate(p: Omit<AgentProfile, "id">): string {
  if (!p.name.trim()) return "Der Agent braucht einen Namen.";
  if (!PROVIDERS.some((x) => x.id === p.provider)) return "Unbekannter Anbieter.";
  if (!p.model.trim()) return "Bitte ein Modell angeben.";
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
}
