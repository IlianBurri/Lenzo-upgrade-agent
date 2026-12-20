// Websuche eines Agenten wie «web-search» aus Rare UI (https://rareui.com): eine Pille mit Globus, Fortschrittsring,
// schimmerndem Text und gestapelten Seiten-Symbolen; aufgeklappt die Quellen als Karten (drei, dann «N weitere»).
// Für Lenzo ohne motion und Tailwind umgesetzt; Seiten-Symbole sind Buchstaben, damit keine fremden Server angefragt werden.
// Copyright (c) 2026 Swami Malode. MIT + Commons Clause + Attribution (Lizenz: https://github.com/swamimalode07/rare-ui).
import { useState } from "react";
import { siteHue, siteName, type WebSource } from "./webSources";
import { t } from "../i18n";

const COLUMNS = 4;
const STACK = 4;
const STEP = 0.3;

function Favicon({ url, size }: { url: string; size: number }) {
  const hue = siteHue(url);
  return (
    <span className="ws-fav" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.5, background: `linear-gradient(135deg, oklch(0.72 0.15 ${hue}), oklch(0.58 0.17 ${(hue + 30) % 360}))` }}>
      {siteName(url).charAt(0)}
    </span>
  );
}

function Stack({ sources, size = 18 }: { sources: WebSource[]; size?: number }) {
  return (
    <span className="ws-stack">
      {sources.slice(0, STACK).map((s, i) => (
        <span key={s.id} className="ws-plate" style={{ zIndex: STACK - i, marginLeft: i ? -(Math.round(size * 0.3) + 4) : 0 }}><Favicon url={s.url} size={size} /></span>
      ))}
    </span>
  );
}

export function WebSearch({ sources, searching, query, onOpen }: {
  sources: WebSource[]; searching: boolean; query?: string;
  /** Quelle öffnen (in Lenzo im eigenen Browser) */
  onOpen: (url: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const count = sources.length;
  const ring = searching ? Math.min(1, Math.max(0.08, 1 - (1 - STEP) ** count)) : 1;
  const text = searching ? (query ? t("Sucht «{query}»", { query }) : t("Sucht im Web")) : count === 1 ? t("1 Seite durchsucht") : t("{n} Seiten durchsucht", { n: count });
  const overflow = !expanded && count >= COLUMNS;
  const shown = overflow ? sources.slice(0, COLUMNS - 1) : sources;
  const hidden = overflow ? sources.slice(COLUMNS - 1) : [];
  return (
    <div className={`ws${open ? " open" : ""}`} data-status={searching ? "searching" : "done"}>
      <button type="button" className="ws-pill" aria-expanded={open} onClick={() => setOpen(!open)} disabled={count === 0 && !searching}>
        <span className={`ws-globe${searching ? " searching" : ""}`} style={{ "--ws-ring": ring } as React.CSSProperties}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
          </svg>
        </span>
        <span key={text} className={`ws-label${searching ? " shimmer" : ""}`} aria-live="polite">{text}</span>
        {count > 0 && <Stack sources={sources} />}
        <svg className="ws-chev" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && count > 0 && (
        <ol className="ws-grid">
          {shown.map((s, i) => (
            <li key={s.id} style={{ animationDelay: `${i * 45}ms` }}>
              <button type="button" className="ws-card" title={s.title} onClick={() => onOpen(s.url)}>
                <span className="ws-title">{s.title}</span>
                <span className="ws-meta"><Favicon url={s.url} size={15} /><span className="ws-site">{siteName(s.url)}</span><span className="ws-n">{i + 1}</span></span>
              </button>
            </li>
          ))}
          {hidden.length > 0 && (
            <li style={{ animationDelay: `${shown.length * 45}ms` }}>
              <button type="button" className="ws-card ws-more" onClick={() => setExpanded(true)} aria-label={`${hidden.length} weitere Quellen zeigen`}>
                <Stack sources={hidden} />
                <span className="ws-title">{hidden.length} weitere {hidden.length === 1 ? "Quelle" : "Quellen"}</span>
              </button>
            </li>
          )}
          {expanded && count >= COLUMNS && (
            <li><button type="button" className="ws-card ws-less" onClick={() => setExpanded(false)}>{t("Weniger zeigen")}</button></li>
          )}
        </ol>
      )}
    </div>
  );
}
