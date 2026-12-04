// Animierter Ordner wie «folder-component» aus Rare UI (https://rareui.com): beim Darüberfahren fächern sich die Blätter
// auf, beim Öffnen heben sie sich heraus und die Klappe kippt nach vorne. Für Lenzo ohne motion und Tailwind umgesetzt:
// Federn als CSS linear(), Zustand von aussen (`hovered`, `open`), damit die ganze Startkarte den Ordner steuert.
// Copyright (c) 2026 Swami Malode. MIT + Commons Clause + Attribution (Lizenz: https://github.com/swamimalode07/rare-ui).
import { useId } from "react";

const THEMES = {
  dark: {
    backFill: "#000", backShadow: "inset 0 0 6px 2px rgba(255,255,255,0.37)",
    flapFill: "#292929", flapOpacity: 0.25, flapStroke: "#979797", flapInset: "0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.08 0",
    cardFill: "#F1F1F1", cardStroke: "#E0E0E0", cardLine: "#D4D4D4", cardInset: "0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0",
  },
  light: {
    backFill: "#fff", backShadow: "inset 0 0 6px 2px rgba(178,178,178,0.25)",
    flapFill: "#f5f5f5", flapOpacity: 0.85, flapStroke: "#d4d4d4", flapInset: "0 0 0 0 0.6 0 0 0 0 0.6 0 0 0 0 0.6 0 0 0 0.15 0",
    cardFill: "#262626", cardStroke: "#404040", cardLine: "#737373", cardInset: "0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.15 0",
  },
} as const;
type Theme = (typeof THEMES)[keyof typeof THEMES];

const W = 321;
const H = 270;
const FLAP = "M0 25C0 11.1929 11.1929 0 25 0H136.084C143.044 0 149.689 2.90139 154.42 8.00608L178.08 33.5343C182.811 38.639 189.456 41.5404 196.416 41.5404H296C309.807 41.5404 321 52.7333 321 66.5404V216C321 229.807 309.807 241 296 241H25C11.1929 241 0 229.807 0 216V25Z";
// Feder wie im Original (Steifigkeit 120, Dämpfung 13): kurzes Nachschwingen
const SPRING = "linear(0, 0.006, 0.025 2.8%, 0.101 6.1%, 0.539 18.9%, 0.721 25.3%, 0.849 31.5%, 0.937 38.1%, 0.968 41.8%, 0.991 45.7%, 1.006 50.1%, 1.015 55%, 1.017 63.9%, 1.001 85.6%, 1)";
const MS = 700;

/** Lage der drei Blätter: [y, x, Drehung] je Zustand, und die Verzögerung beim Öffnen und Darüberfahren */
const CARDS = [
  { closed: [-10, 40, 10], hover: [-30, 40, 14], open: [-160, 70, 18], delay: { open: 100, hover: 120 } },
  { closed: [-20, 3, 2], hover: [-35, 3, -1], open: [-180, 0, -3], delay: { open: 50, hover: 60 } },
  { closed: [-22, -40, -5], hover: [-44, -40, -9], open: [-170, -65, -14], delay: { open: 0, hover: 0 } },
] as const;

export function Folder({ scale = 1, hovered = false, open = false, theme = "dark" }: { scale?: number; hovered?: boolean; open?: boolean; theme?: "dark" | "light" }) {
  const t = THEMES[theme];
  const uid = useId().replace(/:/g, "");
  const state = open ? "open" : hovered ? "hover" : "closed";
  return (
    <div className="rare-folder" style={{ width: W * scale, height: H * scale }} aria-hidden="true">
      <div className="rare-folder-stage" style={{ width: W, height: H, transform: `translate(-50%, -50%) scale(${scale})`, perspective: 800 * scale }}>
        <div className="rare-folder-center"><div style={{ width: W, height: H, borderRadius: 25, background: t.backFill, boxShadow: t.backShadow }} /></div>
        <div className="rare-folder-center rare-folder-cards">
          {CARDS.map((c, i) => {
            const [y, x, r] = c[state];
            const delay = state === "closed" ? 0 : c.delay[state];
            return (
              <div key={i} className="rare-folder-card" style={{ transform: `translate(${x}px, ${y}px) rotate(${r}deg)`, transition: `transform ${MS}ms ${SPRING} ${delay}ms` }}>
                <Card id={`${uid}c${i}`} theme={t} />
              </div>
            );
          })}
        </div>
        <div className="rare-folder-center rare-folder-flap" style={{ transform: `translate(-50%, -50%) rotateX(${open ? -55 : hovered ? -45 : -15}deg)`, transition: `transform ${MS}ms ${SPRING}` }}>
          <div className="rare-folder-glass" style={{ clipPath: `path('${FLAP}')` }} />
          <svg width="321" height="241" viewBox="0 0 321 241" fill="none">
            <g filter={`url(#${uid}f)`}>
              <path d={FLAP} fill={t.flapFill} fillOpacity={t.flapOpacity} />
              <path d="M25 0.5H136.084C142.905 0.5 149.417 3.3431 154.054 8.3457L177.713 33.874C182.539 39.0808 189.317 42.04 196.416 42.04H296C309.531 42.04 320.5 53.0092 320.5 66.54V216C320.5 229.531 309.531 240.5 296 240.5H25C11.469 240.5 0.5 229.531 0.5 216V25C0.5 11.469 11.469 0.5 25 0.5Z" stroke={t.flapStroke} />
            </g>
            <defs>
              <filter id={`${uid}f`} x="-25.4" y="-25.4" width="371.8" height="291.8" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
                <feFlood floodOpacity="0" result="bg" />
                <feBlend in="SourceGraphic" in2="bg" result="shape" />
                <feColorMatrix in="SourceAlpha" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="alpha" />
                <feOffset />
                <feGaussianBlur stdDeviation="2.65" />
                <feComposite in2="alpha" operator="arithmetic" k2="-1" k3="1" />
                <feColorMatrix values={t.flapInset} />
                <feBlend in2="shape" />
              </filter>
            </defs>
          </svg>
        </div>
      </div>
    </div>
  );
}

function Card({ id, theme }: { id: string; theme: Theme }) {
  // Zeilen wie im Original: eine Titelzeile, darunter zwei Spalten mit acht kurzen Zeilen
  const rows = Array.from({ length: 9 }, (_, i) => 61 + i * 14.118);
  return (
    <svg width="164" height="214" viewBox="0 0 164 214" fill="none">
      <g filter={`url(#${id})`}><rect width="163.078" height="213.262" rx="20" fill={theme.cardFill} /></g>
      <rect x="0.5" y="0.5" width="162.078" height="212.262" rx="19.5" stroke={theme.cardStroke} />
      <rect x="14.12" y="31.21" width="134.84" height="11.89" rx="5.94" fill={theme.cardLine} />
      {rows.map((y) => [14.83, 84.43].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width="64.52" height="5.88" rx="2.94" fill={theme.cardLine} />))}
      <defs>
        <filter id={id} x="0" y="0" width="166.078" height="218.262" filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
          <feFlood floodOpacity="0" result="bg" />
          <feBlend in="SourceGraphic" in2="bg" result="shape" />
          <feColorMatrix in="SourceAlpha" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="alpha" />
          <feOffset dx="3" dy="5" />
          <feGaussianBlur stdDeviation="3.05" />
          <feComposite in2="alpha" operator="arithmetic" k2="-1" k3="1" />
          <feColorMatrix values={theme.cardInset} />
          <feBlend in2="shape" />
        </filter>
      </defs>
    </svg>
  );
}
