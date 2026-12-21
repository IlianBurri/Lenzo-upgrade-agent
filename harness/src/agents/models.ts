// Anbieter für den Chat und die Buddies
export type Provider = "claude" | "codex";

export const PROVIDERS: { id: Provider; label: string }[] = [
  { id: "claude", label: "Claude Code" },
  { id: "codex", label: "Codex" },
];

export const isProvider = (v: unknown): v is Provider => v === "claude" || v === "codex";
