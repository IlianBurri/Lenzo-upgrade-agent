// Eigene Grafiken der Startseite: Wortmarke, Maskottchen und kleine Symbole.

/** Bildmarke ohne Hintergrund: links ein runder Gedanke, rechts Bausteine, der fliegende trägt die Markenfarbe.
 *  Der Rest nimmt die Textfarbe an. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="7 5 50 50" aria-hidden="true">
      <path d="M30.5 47H21C9.5 47 8.5 31 17.5 29 15.5 17.5 29.5 12.5 30.5 21.5Z" fill="currentColor" />
      <rect x="34" y="22" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="42" y="22" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="34" y="31" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="42" y="31" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="50" y="32" width="5.5" height="5.5" rx="1.21" fill="currentColor" />
      <rect x="34" y="40" width="7" height="7" rx="1.54" fill="currentColor" />
      <rect x="42" y="40" width="6" height="6" rx="1.32" fill="currentColor" />
      <rect x="50" y="14" width="6" height="6" rx="1.32" transform="rotate(14 53.0 17.0)" fill="var(--accent)" />
    </svg>
  );
}

/** Sonne oder Mond für den Umschalter hell/dunkel */
export function ThemeButton({ resolved, onToggle, className = "lp-theme" }: { resolved: "light" | "dark"; onToggle: (from?: { clientX: number; clientY: number }) => void; className?: string }) {
  const label = resolved === "dark" ? "Helles Design" : "Dunkles Design";
  return (
    <button type="button" className={className} onClick={(e) => onToggle(e)} aria-label={label} title={label}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" />
        <path d={resolved === "dark" ? "M12 3.5a8.5 8.5 0 0 1 0 17z" : "M12 3.5a8.5 8.5 0 0 0 0 17z"} fill="currentColor" stroke="none" />
      </svg>
    </button>
  );
}

export function Wordmark() {
  return (
    <span className="lp-logo">
      <LogoMark />
      <span>Lenzo</span>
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
          <stop offset="0" stopColor="#e4b979" />
          <stop offset="1" stopColor="#b8792b" />
        </linearGradient>
      </defs>
      <ellipse className="lp-mascot__shadow" cx="48" cy="88" rx="24" ry="4" fill="rgba(37,60,89,.18)" />
      <g className="lp-mascot__body">
        <path className="lp-mascot__sprout" d="M48 30V12M42 18l6-6 6 6" fill="none" stroke="#d9a866" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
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

/** Weiche, langsam fliessende Farbflächen als Hintergrund (nur transform, kein Filter: bleibt flüssig) */
/** Hintergrund: weiche Farbflächen als Grundton, darüber der Abhängigkeitsgraph (graph.tsx) */
export function Mesh() {
  return <div className="lp-mesh" aria-hidden="true"><i /><i /><i /><i /></div>;
}
