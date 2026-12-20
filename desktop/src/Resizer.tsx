// Griff zum Ziehen zwischen zwei Flächen (Seitenleiste, rechte Seite im Projekt, Wissen daneben, Dateibaum).
// Die Breite wird pro Rechner gemerkt, ein Doppelklick setzt sie zurück.
import { useState, type CSSProperties } from "react";
import { t } from "./i18n";

/** Gemerkte Breite in Pixeln, `null` = Standard aus dem Design */
export function useWidth(key: string): [number | null, (v: number | null) => void] {
  const [w, setW] = useState<number | null>(() => { try { const v = Number(localStorage.getItem(key)); return v > 0 ? v : null; } catch { return null; } });
  const set = (v: number | null) => { setW(v); try { if (v === null) localStorage.removeItem(key); else localStorage.setItem(key, String(Math.round(v))); } catch { /* egal */ } };
  return [w, set];
}

export function Resizer({ label, get, set, min, max, invert, onReset, style }: {
  label: string; get: () => number; set: (v: number) => void; min: number; max: number;
  /** Ziehen nach links macht breiter (Fläche rechts vom Griff) */
  invert?: boolean; onReset?: () => void; style?: CSSProperties;
}) {
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const x0 = e.clientX, v0 = get();
    const move = (ev: PointerEvent) => set(Math.min(max, Math.max(min, v0 + (invert ? -1 : 1) * (ev.clientX - x0))));
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); document.body.classList.remove("resizing"); };
    document.body.classList.add("resizing");
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  };
  return <div className="resizer" role="separator" aria-orientation="vertical" aria-label={label} title={`${label} ${t("(Doppelklick: zurücksetzen)")}`}
    style={style} onPointerDown={down} onDoubleClick={onReset} />;
}
