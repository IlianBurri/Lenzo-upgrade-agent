// Anbieter und Modelle für den Chat und die Buddies. Bei Claude Code nehmen wir die Kurznamen, die das CLI selbst
// auflöst (immer das aktuelle Modell der Familie). Bei Codex bleibt «Standard»; ein anderes Modell trägt man beim Buddy ein.
export type Provider = "claude" | "codex";

export const PROVIDERS: { id: Provider; label: string }[] = [
  { id: "claude", label: "Claude Code" },
  { id: "codex", label: "Codex" },
];

/** id "" = Standard des Anbieters */
export const MODELS: Record<Provider, { id: string; label: string }[]> = {
  claude: [{ id: "", label: "" }, { id: "opus", label: "Opus" }, { id: "sonnet", label: "Sonnet" }, { id: "haiku", label: "Haiku" }],
  codex: [{ id: "", label: "" }],
};

export const isProvider = (v: unknown): v is Provider => v === "claude" || v === "codex";

/** Kurzer Name für die Anzeige, eigene Modelle so, wie sie eingetragen sind */
export function modelLabel(provider: Provider, model: string, standard: string) {
  if (!model) return standard;
  return MODELS[provider].find((m) => m.id === model)?.label || model;
}
