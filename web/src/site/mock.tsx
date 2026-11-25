// Bausteine der Startseite: Logo, Linien-Symbole, echte Screenshots von Lenzo IDE (public/site/)
// und zwei kleine HTML-Ansichten für das, was es in Lenzo IDE noch nicht als Screenshot gibt.
import type { Copy } from "./copy";

/** Lenzo-Zeichen, flach in Textfarbe mit blauem Funken */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="12 11 40 40" aria-hidden="true" className="lz-mark">
      <path d="M40.4 42A12 12 0 1 1 40.4 30V14M34.4 20l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M30 30.5c.6 3.6 1.9 4.9 5.5 5.5-3.6.6-4.9 1.9-5.5 5.5-.6-3.6-1.9-4.9-5.5-5.5 3.6-.6 4.9-1.9 5.5-5.5z" fill="var(--lz-spark)" />
    </svg>
  );
}

// Linien-Symbole im Stil von lucide: 16px, Strich 1.5, Farbe aus dem Text
const ICONS = {
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
};
export const Icon = ({ name, size = 16 }: { name: keyof typeof ICONS; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
);

/** Echter Screenshot in einem ruhigen Rahmen. Die Bilder liegen als 1x und 2x WebP in public/site/. */
export function Shot({ src, alt, width, height, priority = false, className = "" }: { src: string; alt: string; width: number; height: number; priority?: boolean; className?: string }) {
  const oneX = src.replace(/\.webp$/, "-1x.webp");
  return (
    <img
      className={`lz-shot ${className}`}
      src={oneX}
      srcSet={`${oneX} 1x, ${src} 2x`}
      alt={alt}
      width={width}
      height={height}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      {...(priority ? { fetchpriority: "high" } : {})}
    />
  );
}

export function ModelsMock({ c }: { c: Copy }) {
  return (
    <ul className="lz-models" aria-label={c.models.pickerLabel}>
      {c.models.items.map((m) => (
        <li key={m.name} className={m.ready ? "ready" : ""}>
          <span><b>{m.name}</b><small>{m.detail}</small></span>
          <em>{m.ready ? c.models.available : c.soonShort}</em>
        </li>
      ))}
    </ul>
  );
}

export function BoardMock({ c }: { c: Copy }) {
  return (
    <div className="lz-board" role="img" aria-label={c.knowledge.boardLabel}>
      {c.knowledge.columns.map((col) => (
        <div key={col.name} className="lz-board__col">
          <span className="lz-board__head">{col.name} <small>{col.cards.length}</small></span>
          {col.cards.map(([id, title]) => <span key={id} className="lz-board__card"><small>{id}</small>{title}</span>)}
        </div>
      ))}
    </div>
  );
}
