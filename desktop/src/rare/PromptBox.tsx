// Chat-Eingabe wie «prompt-box» aus Rare UI (https://rareui.com): Halten zum gründlicheren Nachdenken, der gesendete
// Text steigt nach oben, Stopp mit drehendem Ring, wechselnde Platzhalter. Für Lenzo ohne motion und Tailwind umgesetzt.
// Copyright (c) 2026 Swami Malode. MIT + Commons Clause + Attribution (Lizenz: https://github.com/swamimalode07/rare-ui).
import { useEffect, useRef, useState } from "react";
import { ArrowUp } from "lucide-react";
import { t } from "../i18n";

export interface Effort { id: string; label: string; color?: string }

/** Stufen beim Halten: kurz tippen sendet «Schnell», halten lädt auf */
export const EFFORTS: Effort[] = [
  { id: "quick", label: t("Schnell") },
  { id: "think", label: t("Nachdenken"), color: "#F5A524" },
  { id: "deep", label: t("Gründlich nachdenken"), color: "#F2552C" },
];

/** Was Claude Code zusätzlich bekommt, damit es länger nachdenkt (im Chat sichtbar bleibt nur dein Text) */
export function effortSuffix(effort: string): string {
  if (effort === "think") return "\n\nthink hard";
  if (effort === "deep") return "\n\nultrathink";
  return "";
}

const HOLD_DELAY = 180;
const LEVEL_MS = 650;
const RISE = 28;
const MAX_WORDS = 80;

const still = () => document.documentElement.dataset.motion === "reduziert" || matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Platzhalter, die alle paar Sekunden wechseln, solange das Feld leer ist */
export function useRotatingPlaceholder(list: string[], active: boolean, every = 3200): string {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!active || list.length < 2) return;
    const t = setInterval(() => setI((n) => n + 1), every);
    return () => clearInterval(t);
  }, [active, list.length, every]);
  return list[i % Math.max(list.length, 1)] ?? "";
}

/** Gesendeter Text steigt Wort für Wort aus dem Feld nach oben und verblasst */
export function flyAway(field: HTMLTextAreaElement | null, text: string) {
  if (!field || !text.trim() || still()) return;
  const host = field.parentElement;
  if (!host) return;
  const cs = getComputedStyle(field);
  const layer = document.createElement("div");
  layer.className = "pb-ghost";
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, {
    left: `${field.offsetLeft}px`, top: `${field.offsetTop - RISE}px`, width: `${field.clientWidth}px`,
    height: `${field.clientHeight + RISE}px`, paddingTop: `${RISE}px`,
    font: cs.font, lineHeight: cs.lineHeight, letterSpacing: cs.letterSpacing, paddingLeft: cs.paddingLeft, paddingRight: cs.paddingRight,
  });
  const inner = document.createElement("div");
  inner.style.marginTop = `${parseFloat(cs.paddingTop) - field.scrollTop}px`;
  const tokens = text.split(/(\s+)/);
  const words = tokens.filter((t) => t.trim()).length <= MAX_WORDS;
  if (words) for (const t of tokens) {
    if (!t.trim()) { inner.append(t); continue; }
    const s = document.createElement("span"); s.className = "pb-word"; s.textContent = t; inner.append(s);
  } else inner.textContent = text;
  layer.append(inner);
  host.append(layer);
  const view = layer.getBoundingClientRect();
  const spans = [...inner.querySelectorAll<HTMLElement>(".pb-word")].filter((w) => {
    const b = w.getBoundingClientRect();
    const seen = b.bottom > view.top + RISE && b.top < view.bottom;
    if (!seen) w.style.visibility = "hidden";
    return seen;
  });
  const step = Math.min(30, 300 / Math.max(spans.length, 1));
  const ease = "cubic-bezier(.32, .72, 0, 1)";
  const anims = (spans.length ? spans : [inner]).map((el, i) =>
    el.animate([{ transform: "none", opacity: 1, filter: "blur(0)" }, { transform: `translateY(${-RISE}px)`, opacity: 0, filter: "blur(4px)" }],
      { duration: 400, delay: i * step, easing: ease, fill: "forwards" }));
  void Promise.all(anims.map((a) => a.finished)).catch(() => {}).finally(() => layer.remove());
}

/**
 * Senden-Knopf mit Halten: Klick oder kurzes Enter sendet mit der ersten Stufe, Halten füllt den Knopf Stufe um Stufe.
 * Escape bricht ab. Während der Agent arbeitet, ist es der Stopp-Knopf mit drehendem Ring.
 */
export function useCharge(efforts: Effort[], canSend: boolean, onSend: (effort: Effort) => void) {
  const top = efforts.length - 1;
  const [level, setLevel] = useState(0);
  const [charging, setCharging] = useState(false);
  const [fill, setFill] = useState(0);
  const press = useRef<"key" | "pointer" | null>(null);
  const timer = useRef(0);
  const raf = useRef(0);
  const levelRef = useRef(0);
  const onSendRef = useRef(onSend);
  onSendRef.current = onSend;

  const stopAnim = () => { clearTimeout(timer.current); cancelAnimationFrame(raf.current); };
  const reset = () => { stopAnim(); press.current = null; setCharging(false); setFill(0); setLevel(0); levelRef.current = 0; };
  useEffect(() => () => stopAnim(), []);
  useEffect(() => {
    if (!press.current) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); reset(); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [charging]);

  const begin = (source: "key" | "pointer") => {
    if (!canSend || press.current) return;
    press.current = source;
    levelRef.current = 0; setLevel(0); setFill(0);
    if (!top) return;
    timer.current = window.setTimeout(() => {
      setCharging(true);
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.min((now - start) / LEVEL_MS, top);
        const next = Math.min(Math.floor(p + 0.001), top);
        if (next !== levelRef.current) { levelRef.current = next; setLevel(next); navigator.vibrate?.(8); }
        setFill(top ? p / top : 0);
        if (p < top) raf.current = requestAnimationFrame(tick);
      };
      raf.current = requestAnimationFrame(tick);
    }, HOLD_DELAY);
  };
  const release = () => {
    if (!press.current) return;
    const effort = efforts[Math.min(levelRef.current, top)];
    reset();
    onSendRef.current(effort);
  };
  return { level, charging, fill, begin, release, cancel: reset, pressing: () => press.current };
}

export function SendButton({ charge, efforts, canSend, streaming, onStop, onClickSend, hint = t("Halten zum gründlicheren Nachdenken") }: {
  charge: ReturnType<typeof useCharge>; efforts: Effort[]; canSend: boolean; streaming: boolean;
  onStop: () => void; onClickSend: () => void; hint?: string;
}) {
  const effort = efforts[Math.min(charge.level, efforts.length - 1)];
  const pointered = useRef(false);
  const top = efforts.length - 1;
  const ready = canSend || streaming;
  return (
    <>
      <span className="pb-effort" aria-live="polite">
        {charge.charging ? (
          <span key="effort" className="pb-effort-now">
            <span className="pb-bars" style={{ color: effort.color ?? "var(--muted)" }} aria-hidden="true">
              {efforts.map((e, i) => <i key={e.id} className={i <= charge.level ? "on" : ""} style={{ height: 5 + (7 * i) / Math.max(top, 1) }} />)}
            </span>
            <span key={effort.id} className="pb-effort-label">{effort.label}</span>
          </span>
        ) : canSend && top > 0 ? <span key="hint" className="pb-hint" aria-hidden="true">{hint}</span> : null}
      </span>
      <span className={`pb-send-wrap${streaming ? " streaming" : ""}`}>
        {streaming && <span className="pb-spinner" aria-hidden="true" />}
        <button type="button" className={`pb-send${ready ? " ready" : ""}${charge.charging ? " charging" : ""}`}
          disabled={!ready} aria-label={streaming ? t("Stoppen") : t("Senden, halten zum gründlicheren Nachdenken")}
          title={streaming ? t("Stoppen") : t("Senden (Enter), halten für gründlicheres Nachdenken")}
          style={{ "--pb-fill": `${(1 - charge.fill) * 100}%`, "--pb-tint": effort.color ?? "var(--muted)", transform: `scale(${1 - 0.08 * charge.fill})` } as React.CSSProperties}
          onMouseDown={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => { pointered.current = false; if (e.button !== 0 || streaming) return; pointered.current = true; e.currentTarget.setPointerCapture(e.pointerId); charge.begin("pointer"); }}
          onPointerUp={(e) => {
            if (charge.pressing() !== "pointer") return;
            const b = e.currentTarget.getBoundingClientRect();
            const inside = e.clientX >= b.left - 8 && e.clientX <= b.right + 8 && e.clientY >= b.top - 8 && e.clientY <= b.bottom + 8;
            if (inside) charge.release(); else charge.cancel();
          }}
          onPointerCancel={() => charge.cancel()}
          onClick={(e) => {
            // Loslassen hat schon gesendet, und der Knopf ist jetzt «Stoppen»: dieser Klick gehört noch zum Senden (detail 0 = Tastatur)
            const fromPointer = pointered.current && e.detail !== 0;
            pointered.current = false;
            if (fromPointer) return;
            if (streaming) onStop(); else onClickSend();
          }}>
          <span className="pb-liquid" aria-hidden="true" />
          {streaming ? <span className="pb-stop" aria-hidden="true" /> : <ArrowUp size={17} strokeWidth={2.3} className="pb-arrow" />}
        </button>
      </span>
    </>
  );
}
