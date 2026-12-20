// Inline-Status eines Agenten wie «ai-status» aus Rare UI (https://rareui.com): schimmerndes Wort, Symbol je Zustand,
// Detail (der letzte Schritt) und Zeit. Beim Nachdenken dreht sich das Lenzo-Zeichen. Für Lenzo ohne motion umgesetzt.
// Copyright (c) 2026 Swami Malode. MIT + Commons Clause + Attribution (Lizenz: https://github.com/swamimalode07/rare-ui).
import { useEffect, useState } from "react";
import { t as tr } from "../i18n";

export type AiState = "thinking" | "researching" | "analyzing" | "writing" | "done" | "error";

const LABEL: Record<AiState, (t?: string) => string> = {
  thinking: () => tr("Denkt nach"),
  researching: () => tr("Recherchiert"),
  analyzing: () => tr("Liest und prüft"),
  writing: () => tr("Schreibt"),
  done: (t) => (t ? tr("Gearbeitet {time}", { time: t }) : tr("Fertig")),
  error: (t) => (t ? tr("Abgebrochen nach {time}", { time: t }) : tr("Abgebrochen")),
};

/** Zustand aus einem Werkzeug-Schritt im Chat («Read  src/app.ts», «WebSearch  …», «Edit  …») */
export function stateOfStep(step: string | undefined): AiState {
  const tool = (step ?? "").trim().split(/\s+/)[0] ?? "";
  if (/^(WebSearch|WebFetch)$|browser_|^mcp__.*browser/i.test(tool)) return "researching";
  if (/^(Edit|MultiEdit|Write|NotebookEdit)$/.test(tool)) return "writing";
  if (/^(Read|Grep|Glob|LS|Bash|TodoWrite|Task)$/.test(tool)) return "analyzing";
  return "thinking";
}

/** 8 s, 1 min 05 s */
export const formatElapsed = (s: number) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`);

function StateIcon({ state }: { state: AiState }) {
  switch (state) {
    case "thinking": return (
      <svg className="ais-icon ais-think" viewBox="12 11 40 40" aria-hidden="true">
        <path className="ais-loop" d="M40.4 42A12 12 0 1 1 40.4 30V14M34.4 20l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
        <path className="ais-spark" d="M30 30.5c.6 3.6 1.9 4.9 5.5 5.5-3.6.6-4.9 1.9-5.5 5.5-.6-3.6-1.9-4.9-5.5-5.5 3.6-.6 4.9-1.9 5.5-5.5z" fill="var(--accent)" />
      </svg>
    );
    case "researching": return (
      <svg className="ais-icon ais-search" viewBox="0 0 24 24" aria-hidden="true">
        <g><circle cx="10.5" cy="10.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2.25" /><path d="M14.75 14.75L19 19" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /></g>
      </svg>
    );
    case "analyzing": return (
      <svg className="ais-icon ais-bars" viewBox="0 0 24 24" aria-hidden="true">
        {[6, 12, 18].map((x, i) => <rect key={x} x={x - 1.5} y="5" width="3" height="14" rx="1.5" fill="currentColor" style={{ animationDelay: `${i * 0.15}s` }} />)}
      </svg>
    );
    case "writing": return (
      <svg className="ais-icon ais-write" viewBox="0 0 24 24" aria-hidden="true">
        <path className="ais-wave" d="M3 19C4.11 16.3 5.06 16.3 6.17 19C7.27 21.7 8.22 21.7 9.33 19C10.44 16.3 11.39 16.3 12.5 19" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" pathLength={1} />
        <path className="ais-pen" d="M14.5 13.5L13.8 17.2L17.5 16.5L21 13L18 10Z" fill="currentColor" />
      </svg>
    );
    case "done": return (
      <svg className="ais-icon ais-done" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5L10 17.5L19 7" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" pathLength={1} /></svg>
    );
    case "error": return (
      <svg className="ais-icon ais-error" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7L17 17M17 7L7 17" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /></svg>
    );
  }
}

/**
 * `start`: Beginn des Laufs (ms), die Zeit zählt, solange der Zustand aktiv ist. `elapsed`: fertige Dauer in Sekunden.
 * `detail`: kurzer Zusatz, z. B. der letzte Schritt.
 */
export function AiStatus({ state, detail, start, elapsed, label }: { state: AiState; detail?: string; start?: number; elapsed?: number; label?: string }) {
  const active = state !== "done" && state !== "error";
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active || start === undefined) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active, start]);
  const seconds = elapsed ?? (start !== undefined ? Math.max(0, Math.floor((now - start) / 1000)) : undefined);
  const time = seconds !== undefined ? formatElapsed(seconds) : undefined;
  const text = label ?? LABEL[state](time);
  return (
    <span className={`ais${active ? " active" : ""}`} data-state={state} role="status">
      <span key={state} className="ais-icon-wrap"><StateIcon state={state} /></span>
      <span key={text} className={`ais-label${active ? " shimmer" : ""}`}>{text}</span>
      {detail && <span key={detail} className="ais-detail">{detail}</span>}
      {active && time && <span className="ais-time" aria-hidden="true">{time}</span>}
    </span>
  );
}
