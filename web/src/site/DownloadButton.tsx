// «Herunterladen»: erkennt das System des Besuchers und startet den Download der passenden Datei aus der neuesten
// Version auf GitHub. Über den kleinen Pfeil lässt sich ein anderes System wählen. Ohne JavaScript bleibt es ein Link zu
// den Versionen auf GitHub. GitHub wird erst beim Klick gefragt (download.ts), nicht beim Laden der Seite.
import { useEffect, useRef, useState } from "react";
import type { Copy } from "./copy";
import { decide, detectOs, OSES, type Os, type Release } from "./download";
import { Icon } from "./mock";

const API = "https://api.github.com/repos/IlianBurri/Lenzo-upgrade-agent/releases/latest";

/** Neueste Version von GitHub; null, wenn GitHub nicht antwortet (dann geht es zur Seite mit den Versionen) */
async function latest(): Promise<{ release: Release | null; failed: boolean }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 7000);
  try {
    const r = await fetch(API, { headers: { Accept: "application/vnd.github+json" }, signal: ctl.signal });
    if (r.status === 404) return { release: null, failed: false };
    if (!r.ok) return { release: null, failed: true };
    return { release: (await r.json()) as Release, failed: false };
  } catch {
    return { release: null, failed: true };
  } finally {
    clearTimeout(timer);
  }
}

interface Props { c: Copy; label: string; releases: string; className?: string }

export function DownloadButton({ c, label, releases, className = "" }: Props) {
  const [os, setOs] = useState<Os | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const box = useRef<HTMLSpanElement>(null);

  // Erst nach dem Laden erkennen, damit Server und Browser dasselbe zeigen
  useEffect(() => { setOs(detectOs(navigator)); }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!(e.target instanceof Node) || !box.current?.contains(e.target)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const osName = (o: Os) => c.dl.os[o];
  const run = async (target: Os) => {
    setOpen(false);
    setBusy(true);
    setNote("");
    const { release, failed } = await latest();
    setBusy(false);
    if (failed) { window.location.assign(releases); return; }
    const outcome = decide(release, target);
    if (outcome.kind === "file") { setNote(c.dl.started); window.location.assign(outcome.url); return; }
    setNote(outcome.kind === "soon" ? c.dl.soon : c.dl.noFile.replace("{os}", osName(target)));
  };

  const main = (e: React.MouseEvent) => {
    if (os === undefined) return; // noch nicht erkannt oder kein JavaScript: der Link gilt
    e.preventDefault();
    if (os) void run(os);
    else { setNote(c.dl.mobile); setOpen(true); }
  };

  const text = busy ? c.dl.busy : os ? c.dl.forOs.replace("{os}", osName(os)) : label;

  // Der längste Text hält den Platz frei, damit der Knopf beim Erkennen des Systems nicht breiter wird
  const wide = OSES.map((o) => c.dl.forOs.replace("{os}", osName(o))).sort((a, b) => b.length - a.length)[0];

  return (
    <>
      <span className={`lz-dl ${className}`} ref={box}>
        <a className="lz-btn lz-btn--primary" href={releases} onClick={main} aria-busy={busy}>
          <span className="lz-dl__label" data-wide={wide}>{text}</span>
        </a>
        {/* Von Anfang an da, damit nichts springt; wählbar, sobald das Skript läuft */}
        <button type="button" disabled={os === undefined} className="lz-btn lz-btn--primary lz-dl__more" aria-label={c.dl.pick} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="chevron" size={14} />
        </button>
        {open && (
          <ul className="lz-dl__menu" role="menu">
            {OSES.map((o) => (
              <li key={o} role="none">
                <button type="button" role="menuitem" onClick={() => void run(o)} aria-current={o === os ? "true" : undefined}>
                  {osName(o)}{o === "mac" ? ` (${c.dl.preview})` : ""}
                </button>
              </li>
            ))}
            <li role="none"><a role="menuitem" href={releases}>{c.dl.all}</a></li>
          </ul>
        )}
      </span>
      {note && <p className="lz-dl__note" role="status">{note}</p>}
    </>
  );
}
