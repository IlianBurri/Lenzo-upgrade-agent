// Modellauswahl wie in VS Code: der Knopf zeigt Kürzel und Modellnamen, die Liste zeigt die Vorschläge.
// Kürzel statt Firmenlogos, damit keine fremden Marken verwendet werden.
import { useEffect, useRef, useState } from "react";

type Agent = "claude" | "codex";
interface Option { value: string; label: string; note: string }

const OPTIONS: Record<Agent, Option[]> = {
  claude: [
    { value: "sonnet", label: "Sonnet", note: "Ausgewogen, für den Alltag" },
    { value: "opus", label: "Opus", note: "Am gründlichsten, teurer" },
    { value: "haiku", label: "Haiku", note: "Schnell und günstig" },
  ],
  codex: [],
};
const BADGE: Record<Agent, { letter: string; name: string }> = {
  claude: { letter: "C", name: "Claude Code" },
  codex: { letter: "X", name: "Codex" },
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
  const shown = value || "Standard";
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
          <button type="button" role="option" aria-selected={value === ""} className="model-item" onClick={() => pick("")}>
            <span className={`model-badge badge-${agent}`} aria-hidden="true">{badge.letter}</span>
            <span><b>Standard</b><small className="muted">Das Modell, das das CLI von sich aus nimmt</small></span>
          </button>
          {OPTIONS[agent].map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={value === o.value} className="model-item" onClick={() => pick(o.value)}>
              <span className={`model-badge badge-${agent}`} aria-hidden="true">{badge.letter}</span>
              <span><b>{o.label}</b><small className="muted">{o.note}</small></span>
            </button>
          ))}
          <form className="model-custom" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) pick(custom.trim()); }}>
            <input placeholder="Eigener Modellname" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Eigener Modellname" />
            <button disabled={!custom.trim()}>Übernehmen</button>
          </form>
        </div>
      )}
    </div>
  );
}
