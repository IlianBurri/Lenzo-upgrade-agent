// Auswahl mit kleinen App-Vorschauen wie «theme-selector» aus Rare UI (https://rareui.com): pro Möglichkeit ein
// Ausschnitt von Lenzo in ihren Farben, ein Ring markiert die Wahl. Pfeiltasten, Pos1 und Ende wählen. Für Lenzo ohne Tailwind.
// Copyright (c) 2026 Swami Malode. MIT + Commons Clause + Attribution (Lizenz: https://github.com/swamimalode07/rare-ui).
import { useRef } from "react";

export interface ThemePalette { sidebar: string; panel: string; border: string; strong: string; muted: string; tile: string; accent?: string }
/** `split`: zwei Paletten, schräg geteilt (z. B. «Wie das System») */
export interface ThemeOption { value: string; label: string; colors: ThemePalette; split?: ThemePalette }

function Preview({ colors }: { colors: ThemePalette }) {
  const vars = {
    "--ts-sidebar": colors.sidebar, "--ts-panel": colors.panel, "--ts-border": colors.border, "--ts-strong": colors.strong,
    "--ts-muted": colors.muted, "--ts-tile": colors.tile, "--ts-accent": colors.accent ?? colors.strong,
  } as React.CSSProperties;
  return (
    <span className="ts-preview" style={vars} aria-hidden="true">
      <span className="ts-side">
        <span className="ts-dots"><i /><i /><i /></span>
        <span className="ts-nav"><span className="ts-nav-on"><b /></span><span><b style={{ width: "13cqw" }} /></span><span><b style={{ width: "8cqw" }} /></span></span>
        <span className="ts-user"><i /><b /></span>
      </span>
      <span className="ts-main">
        <span className="ts-lines"><b className="strong" /><b /></span>
        <span className="ts-tiles"><i /><i /><i /></span>
        <span className="ts-wide"><i className="ts-accent" /></span>
      </span>
    </span>
  );
}

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export function ThemeSelector({ options, value, onChange, label = "Aussehen", size = "md" }: {
  options: ThemeOption[]; value: string | null | undefined; onChange: (v: string) => void; label?: string; size?: "sm" | "md";
}) {
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = options.findIndex((o) => o.value === value);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    let t: number;
    if (e.key === "Home") t = 0;
    else if (e.key === "End") t = options.length - 1;
    else if (STEPS[e.key]) t = (i + STEPS[e.key] + options.length) % options.length;
    else return;
    e.preventDefault();
    items.current[t]?.focus();
    onChange(options[t].value);
  };
  return (
    <div className={`ts ts-${size}`} role="radiogroup" aria-label={label}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <div key={o.value} className="ts-option">
            <button ref={(el) => { items.current[i] = el; }} type="button" role="radio" aria-checked={on} aria-label={o.label}
              tabIndex={(selectedIndex === -1 ? i === 0 : on) ? 0 : -1} className={`ts-item${on ? " on" : ""}`}
              onClick={() => onChange(o.value)} onKeyDown={(e) => onKey(e, i)}>
              <span className="ts-frame">
                <Preview colors={o.colors} />
                {o.split && <span className="ts-split"><Preview colors={o.split} /></span>}
              </span>
              <span className="ts-ring hover" aria-hidden="true" />
              <span className="ts-ring sel" aria-hidden="true" />
            </button>
            <span className={`ts-label${on ? " on" : ""}`} aria-hidden="true">{o.label}</span>
          </div>
        );
      })}
    </div>
  );
}
