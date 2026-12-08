// Raster der Tools, die sich in Lenzo verbinden lassen. Es liest den Katalog der App (desktop/src/connectors.ts), so steht hier
// nie etwas, das die App nicht kann. Das Feld unter der Maus hebt sich ab und zieht seine vier Nachbarn ein Stück mit.
import { useRef, useState, type CSSProperties } from "react";
import { CONNECTOR_LOGOS, readable } from "../../../desktop/src/connectorLogos";
import { CONNECTORS } from "../../../desktop/src/connectors";
import type { Copy } from "./copy";

// Nur Tools mit echtem Logo, jede Marke einmal (Cloudflare hat im Katalog drei Einträge)
const TOOLS = [...new Map(CONNECTORS.flatMap((c) => { const l = CONNECTOR_LOGOS[c.id]; return l ? [[l.name, l] as const] : []; })).values()];
// Acht und vier Spalten gehen auf; das letzte Feld sagt, wie viele Verbindungen es noch gibt
const SHOWN = TOOLS.slice(0, Math.floor((TOOLS.length + 1) / 8) * 8 - 1);
/** Schriftzüge statt Zeichen: brauchen mehr Breite, damit man sie lesen kann */
const WORDMARKS = ["Cal.com", "Wix"];
const REST = CONNECTORS.length - SHOWN.length;

/** Abstand im Raster: 0 = das Feld selbst, 1 = direkter Nachbar, sonst ruhig */
const near = (i: number, at: number, cols: number) => Math.abs((i % cols) - (at % cols)) + Math.abs(Math.floor(i / cols) - Math.floor(at / cols));

export function Tools({ c }: { c: Copy }) {
  const [at, setAt] = useState<{ i: number; cols: number } | null>(null);
  const leave = useRef(0);
  const list = useRef<HTMLUListElement>(null);
  const enter = (i: number) => {
    clearTimeout(leave.current);
    setAt({ i, cols: getComputedStyle(list.current!).gridTemplateColumns.split(" ").length });
  };
  const lift = (i: number) => { const d = at ? near(i, at.i, at.cols) : 9; return d === 0 ? " is-up" : d === 1 ? " is-near" : ""; };
  return (
    <ul className="lz-tools" ref={list} aria-label={c.tools.label} onPointerLeave={() => { leave.current = window.setTimeout(() => setAt(null), 90); }}>
      {SHOWN.map((t, i) => (
        <li key={t.name} className={`lz-tool${lift(i)}`} onPointerEnter={() => enter(i)}>
          <svg viewBox="0 0 24 24" className={WORDMARKS.includes(t.name) ? "is-word" : undefined} aria-hidden="true" style={readable(t.hex) ? { "--brand": t.hex } as CSSProperties : undefined}><path d={t.d} fill="currentColor" /></svg>
          <span>{t.name}</span>
        </li>
      ))}
      <li className={`lz-tool lz-tool--more${lift(SHOWN.length)}`} onPointerEnter={() => enter(SHOWN.length)}><b>+{REST}</b><span>{c.tools.more}</span></li>
    </ul>
  );
}
