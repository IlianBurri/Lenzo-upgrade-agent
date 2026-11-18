// Modellauswahl wie in VS Code: der Knopf zeigt Kürzel und Modellnamen, die Liste zeigt die Vorschläge.
// Kürzel statt Firmenlogos, damit keine fremden Marken verwendet werden.
import { useEffect, useRef, useState } from "react";

import { defaultModel, isApi, type AgentKind as Agent } from "./agentProfiles";
interface Option { value: string; label: string; note: string }

const OPTIONS: Record<Agent, Option[]> = {
  claude: [
    { value: "sonnet", label: "Sonnet", note: "Ausgewogen, für den Alltag" },
    { value: "opus", label: "Opus", note: "Am gründlichsten, teurer" },
    { value: "haiku", label: "Haiku", note: "Schnell und günstig" },
  ],
  codex: [],
  anthropic: [
    { value: "claude-opus-5-5", label: "Opus 5.5", note: "Am gründlichsten, teurer" },
    { value: "claude-sonnet-5-5", label: "Sonnet 5.5", note: "Ausgewogen, für den Alltag" },
    { value: "claude-haiku-5-5", label: "Haiku 5.5", note: "Schnell und günstig" },
  ],
  // Bei diesen Anbietern trägst du den Modellnamen selbst ein (z. B. «anthropic/claude-sonnet-5.5» bei OpenRouter, «qwen3» bei Ollama)
  openai: [], openrouter: [], gemini: [], ollama: [],
};
const BADGE: Record<Agent, { letter: string; name: string }> = {
  claude: { letter: "C", name: "Claude Code" },
  codex: { letter: "X", name: "Codex" },
  anthropic: { letter: "A", name: "Anthropic (API)" },
  openai: { letter: "O", name: "OpenAI (API)" },
  openrouter: { letter: "R", name: "OpenRouter (API)" },
  gemini: { letter: "G", name: "Gemini (API)" },
  ollama: { letter: "L", name: "Ollama (lokal)" },
};

export function ModelPicker({ agent, value, onChange }: { agent: Agent; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  const pick = (v: string) => { onChange(v); setOpen(false); setCustom(""); };
  const fallback = defaultModel(agent);
  // API-Anbieter ohne Standard: ein Modell muss gewählt sein
  const needsModel = isApi(agent) && !fallback;
  const shown = value || (needsModel ? "Modell wählen" : fallback || "Standard");
  const badge = BADGE[agent];

  return (
    <div className="model-picker" ref={box}>
      <button type="button" className="model-button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)} title={`${badge.name}: ${shown}`}>
        <span className={`model-badge badge-${agent}`} aria-hidden="true">{badge.letter}</span>
        <span className="model-name">{shown}</span>
        <span aria-hidden="true" className="muted">▾</span>
      </button>
      {open && (
        <div className="model-menu" role="listbox" aria-label="Modell">
          {!needsModel && <button type="button" role="option" aria-selected={value === ""} className="model-item" onClick={() => pick("")}>
            <span className={`model-badge badge-${agent}`} aria-hidden="true">{badge.letter}</span>
            <span><b>Standard</b><small className="muted">{fallback ? fallback : "Das Modell, das das CLI von sich aus nimmt"}</small></span>
          </button>}
          {OPTIONS[agent].map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={value === o.value} className="model-item" onClick={() => pick(o.value)}>
              <span className={`model-badge badge-${agent}`} aria-hidden="true">{badge.letter}</span>
              <span><b>{o.label}</b><small className="muted">{o.note}</small></span>
            </button>
          ))}
          <form className="model-custom" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) pick(custom.trim()); }}>
            <input placeholder={agent === "openrouter" ? "z. B. anthropic/claude-sonnet-5.5" : agent === "ollama" ? "z. B. qwen3" : agent === "gemini" ? "z. B. gemini-2.5-pro" : "Eigener Modellname"} value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Eigener Modellname" />
            <button disabled={!custom.trim()}>Übernehmen</button>
          </form>
        </div>
      )}
    </div>
  );
}
