// Befehlspalette (Strg K / Strg Umschalt P) wie in VS Code, aussehen wie Spotlight: alles finden und ausführen,
// Projekte wechseln, Bereiche öffnen, Agenten ansprechen, Einstellungen. Pfeiltasten und Enter, Esc schliesst.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CornerDownLeft, Search, type LucideIcon } from "lucide-react";
import { rankCommands, type Command } from "./commands";
import { keyLabel, t } from "./i18n";

export function CommandPalette({ commands, onClose }: { commands: Command<LucideIcon>[]; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const shown = useMemo(() => rankCommands(commands, query).slice(0, 60), [commands, query]);
  useEffect(() => setSel(0), [query]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  const run = (c: Command<LucideIcon> | undefined) => {
    if (!c) return;
    onClose();
    // Erst schliessen, dann ausführen: Befehle, die selbst ein Fenster öffnen, landen sonst hinter der Palette
    setTimeout(c.run, 0);
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((i) => Math.min(shown.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); run(shown[sel]); }
    else if (e.key === "Escape") { e.preventDefault(); onClose(); }
  };

  let lastGroup = "";
  return createPortal(
    <div className="palette-layer" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Befehle" onMouseDown={(e) => e.stopPropagation()}>
        <label className="palette-input">
          <Search size={18} aria-hidden="true" />
          <input autoFocus value={query} placeholder={t("Suchen oder Befehl eingeben")} aria-label={t("Befehl suchen")} role="combobox" aria-expanded="true" aria-controls="palette-list"
            aria-activedescendant={shown[sel] ? `cmd-${shown[sel].id}` : undefined} onChange={(e) => setQuery(e.target.value)} onKeyDown={key} />
          <kbd>Esc</kbd>
        </label>
        <ul className="palette-list" id="palette-list" role="listbox" ref={list}>
          {shown.length === 0 && <li className="palette-empty muted">{t("Nichts gefunden.")}</li>}
          {shown.map((c, i) => {
            const head = !query && c.group !== lastGroup ? c.group : "";
            lastGroup = c.group;
            const Icon = c.icon;
            return (
              <li key={c.id} role="presentation">
                {head && <div className="palette-group">{head}</div>}
                <button id={`cmd-${c.id}`} role="option" aria-selected={i === sel} data-i={i} className={i === sel ? "on" : ""}
                  onMouseMove={() => setSel(i)} onClick={() => run(c)}>
                  {Icon && <Icon size={16} aria-hidden="true" />}
                  <span className="palette-label">{c.label}{c.detail && <small className="muted">{c.detail}</small>}</span>
                  {c.keys ? <kbd>{keyLabel(c.keys)}</kbd> : i === sel ? <CornerDownLeft size={13} aria-hidden="true" className="muted" /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
