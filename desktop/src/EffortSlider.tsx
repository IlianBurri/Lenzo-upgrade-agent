// Denkstärke als Regler: fünf Stufen von «Niedrig» bis «Maximal» (Claude Code: --effort, Codex: model_reasoning_effort).
// Über dem Griff schwebt eine Vorschau mit Stufe und kurzem Hinweis; sie bleibt beim Ziehen und mit der Tastatur sichtbar.
// "" heisst: das CLI entscheidet selbst (die Markierung steht dann auf «Mittel», gestrichelt).
import { useState } from "react";
import { t } from "./i18n";

export interface EffortLevel { id: string; label: string; note: string }
export const EFFORT_LEVELS: EffortLevel[] = [
  { id: "low", label: t("Niedrig"), note: t("Schnell und günstig, für kleine Aufgaben") },
  { id: "medium", label: t("Mittel"), note: t("Ausgewogen für den Alltag") },
  { id: "high", label: t("Hoch"), note: t("Gründlicher, dauert etwas länger") },
  { id: "xhigh", label: t("Sehr hoch"), note: t("Für knifflige Fehler und Architektur") },
  { id: "max", label: t("Maximal"), note: t("Am gründlichsten, langsam und teuer") },
];

/** Gespeicherte Stärke pro Chat (Agent oder Anbieter), "" = Standard des CLI */
export const loadEffort = (key: string) => { try { const v = localStorage.getItem(`lenzo.effort.${key}`) ?? ""; return EFFORT_LEVELS.some((l) => l.id === v) ? v : ""; } catch { return ""; } };
export const saveEffort = (key: string, v: string) => { try { localStorage.setItem(`lenzo.effort.${key}`, v); } catch { /* egal */ } };

export function EffortSlider({ value, onChange, codex = false }: { value: string; onChange: (v: string) => void; codex?: boolean }) {
  const [active, setActive] = useState(false);
  const index = Math.max(0, EFFORT_LEVELS.findIndex((l) => l.id === value));
  const level = value ? EFFORT_LEVELS[index] : null;
  const shown = level ?? EFFORT_LEVELS[1];
  const pct = (index / (EFFORT_LEVELS.length - 1)) * 100;
  const note = codex && index > 2 ? `${shown.note} ${t("(Codex nutzt hier «Hoch»)")}` : shown.note;
  return (
    <div className={`effort${value ? "" : " auto"}${active ? " active" : ""}`}>
      <div className="effort-head">
        <span>Denkstärke</span>
        {value
          ? <button type="button" className="effort-reset" onClick={() => onChange("")} title={t("Das CLI entscheidet selbst")}>{t("Standard")}</button>
          : <span className="muted">Standard</span>}
      </div>
      <div className="effort-track" style={{ "--effort-pct": `${pct}%` } as React.CSSProperties}>
        <span className="effort-fill" aria-hidden="true" />
        {EFFORT_LEVELS.map((l, i) => <span key={l.id} className={`effort-tick${i <= index && value ? " on" : ""}`} style={{ left: `${(i / (EFFORT_LEVELS.length - 1)) * 100}%` }} aria-hidden="true" />)}
        <span className="effort-bubble" aria-hidden="true"><b>{shown.label}</b></span>
        <input type="range" min={0} max={EFFORT_LEVELS.length - 1} step={1} value={index} aria-label="Denkstärke" aria-valuetext={value ? shown.label : "Standard"}
          onChange={(e) => onChange(EFFORT_LEVELS[Number(e.target.value)].id)}
          onPointerDown={() => setActive(true)} onPointerUp={() => setActive(false)} onFocus={() => setActive(true)} onBlur={() => setActive(false)} />
      </div>
      <div className="effort-scale" aria-hidden="true"><span>Schnell</span><span>Gründlich</span></div>
      <p key={shown.id + String(!!value)} className="effort-note">{value ? note : t("Ohne Wahl entscheidet das CLI selbst, meist «Mittel».")}</p>
    </div>
  );
}
