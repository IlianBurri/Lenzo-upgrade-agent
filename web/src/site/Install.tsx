// Lenzo im Terminal mit einer Zeile installieren. Das Skript liegt in public/install.sh, die Datei dazu baut
// harness/scripts/release.mjs nach public/lenzo.mjs. Kopieren per Knopf; ohne JavaScript lässt sich die Zeile markieren.
import { useState } from "react";
import type { Copy } from "./copy";
import { Icon } from "./mock";

export const INSTALL = "curl -fsSL https://lenzo.fun/install.sh | sh";

export function Install({ c }: { c: Copy }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(INSTALL);
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    } catch { /* ohne Zugriff auf die Zwischenablage bleibt die Zeile zum Markieren */ }
  };
  return (
    <div className="lz-install">
      <div className="lz-install__line">
        <code><span aria-hidden="true">$ </span>{INSTALL}</code>
        <button type="button" className="lz-icon-btn" onClick={copy} aria-label={done ? c.terminal.copied : c.terminal.copy}>
          <Icon name={done ? "check" : "copy"} />
        </button>
        <span className="lz-sr" aria-live="polite">{done ? c.terminal.copied : ""}</span>
      </div>
      <p className="lz-install__note">{c.terminal.note} <a className="lz-link" href="/install.sh">{c.terminal.script}</a></p>
    </div>
  );
}
