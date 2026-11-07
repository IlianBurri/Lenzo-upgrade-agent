// Eigene Grafiken der Startseite: Wortmarke, Maskottchen, Wolken und kleine Symbole.
import type { ReactNode, SVGProps } from "react";

/** Bildmarke: ein Kreislauf (Runde für Runde nachbessern), der als Pfeil nach oben endet, innen der KI-Funke */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="lp-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3c74da" />
          <stop offset="1" stopColor="#7b5cf5" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill="url(#lp-mark)" />
      <path d="M40.4 42A12 12 0 1 1 40.4 30V14M34.4 20l6-6 6 6" fill="none" stroke="#fff" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M30 30.5c.6 3.6 1.9 4.9 5.5 5.5-3.6.6-4.9 1.9-5.5 5.5-.6-3.6-1.9-4.9-5.5-5.5 3.6-.6 4.9-1.9 5.5-5.5z" fill="#fff" />
    </svg>
  );
}

/** Sonne oder Mond für den Umschalter hell/dunkel */
export function ThemeButton({ resolved, onToggle, className = "lp-theme" }: { resolved: "light" | "dark"; onToggle: () => void; className?: string }) {
  const label = resolved === "dark" ? "Helles Design" : "Dunkles Design";
  return (
    <button type="button" className={className} onClick={onToggle} aria-label={label} title={label}>
      {resolved === "dark"
        ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
        : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>}
    </button>
  );
}

export function Wordmark() {
  return (
    <span className="lp-logo">
      <LogoMark />
      <span>Relvo</span>
    </span>
  );
}

/** Maskottchen «Kistl»: ein Paket mit Gesicht, aus dem ein Pfeil spriesst */
export function Mascot() {
  return (
    <svg className="lp-mascot" width="96" height="96" viewBox="0 0 96 96" aria-hidden="true">
      <defs>
        <linearGradient id="lp-box" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e3ecfb" />
        </linearGradient>
        <linearGradient id="lp-lid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3c74da" />
          <stop offset="1" stopColor="#2b63ca" />
        </linearGradient>
      </defs>
      <ellipse className="lp-mascot__shadow" cx="48" cy="88" rx="24" ry="4" fill="rgba(37,60,89,.18)" />
      <g className="lp-mascot__body">
        <path className="lp-mascot__sprout" d="M48 30V12M42 18l6-6 6 6" fill="none" stroke="#2b63ca" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="18" y="38" width="60" height="44" rx="14" fill="url(#lp-box)" stroke="rgba(37,60,89,.14)" />
        <rect x="14" y="28" width="68" height="16" rx="8" fill="url(#lp-lid)" />
        <rect x="44" y="28" width="8" height="16" fill="rgba(255,255,255,.28)" />
        <g className="lp-mascot__eyes" fill="#1c1f26">
          <ellipse cx="38" cy="58" rx="3.6" ry="4.4" />
          <ellipse cx="58" cy="58" rx="3.6" ry="4.4" />
        </g>
        <circle cx="31" cy="66" r="4" fill="#f6b4c0" opacity=".7" />
        <circle cx="65" cy="66" r="4" fill="#f6b4c0" opacity=".7" />
        <path d="M43 67q5 5 10 0" fill="none" stroke="#1c1f26" strokeWidth="2.6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** Weiche, leicht körnige Wolken für den Himmel im Hero */
export function Clouds() {
  return (
    <div className="lp-clouds" aria-hidden="true">
      <svg width="0" height="0" style={{ position: "absolute" }}>
        <filter id="lp-grain">
          <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch" />
          <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .5 0" />
          <feComposite in2="SourceGraphic" operator="in" />
        </filter>
      </svg>
      {[1, 2, 3, 4].map((n) => (
        <svg key={n} className={`lp-cloud lp-cloud--${n}`} viewBox="0 0 400 160">
          <g filter="url(#lp-grain)">
            <ellipse cx="120" cy="100" rx="110" ry="46" fill="#fff" />
            <ellipse cx="210" cy="78" rx="96" ry="62" fill="#fff" />
            <ellipse cx="300" cy="104" rx="90" ry="40" fill="#fff" />
          </g>
        </svg>
      ))}
    </div>
  );
}

type IconProps = SVGProps<SVGSVGElement>;
const icon = (children: ReactNode) => (p: IconProps) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>{children}</svg>
);

export const Icons = {
  arrowUp: icon(<path d="M12 19V5M6 11l6-6 6 6" />),
  chevron: icon(<path d="m6 9 6 6 6-6" />),
  plus: icon(<path d="M12 5v14M5 12h14" />),
  minus: icon(<path d="M5 12h14" />),
  menu: icon(<path d="M4 7h16M4 12h16M4 17h16" />),
  close: icon(<path d="M6 6l12 12M18 6 6 18" />),
  check: icon(<path d="m5 12.5 4.5 4.5L19 7.5" />),
  pause: icon(<><path d="M9 6v12" /><path d="M15 6v12" /></>),
  play: icon(<path d="M8 5.5v13l10-6.5z" />),
  globe: icon(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" /></>),
  github: (p: IconProps) => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...p}>
      <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
    </svg>
  ),
  // Kacheln der dunklen Sektion
  agent: icon(<><rect x="5" y="7" width="14" height="11" rx="3" /><path d="M12 7V4M9 12h.01M15 12h.01M9.5 15h5" /></>),
  actions: icon(<><circle cx="6" cy="6" r="2.2" /><circle cx="6" cy="18" r="2.2" /><circle cx="18" cy="12" r="2.2" /><path d="M6 8.2v7.6M8 6.8c4 .4 6.5 2 8 3.4" /></>),
  key: icon(<><circle cx="8" cy="15" r="4" /><path d="m11 12 8-8M16 7l2 2M14 9l2 2" /></>),
  clock: icon(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  shield: icon(<><path d="M12 3 5 6v6c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6z" /><path d="m9 12 2 2 4-4" /></>),
};
