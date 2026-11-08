// Eigener Ladebildschirm: dasselbe Logo wie beim allerersten Laden (Stile in web/index.html).
import { t } from "./i18n";

/** Ganzer Bildschirm (Anmeldung, App startet) oder inline im Inhalt (Seite lädt Daten) */
export function Loader({ label, inline = false }: { label?: string; inline?: boolean }) {
  return (
    <div className={`boot ${inline ? "boot--inline" : ""}`} role="status">
      <svg className="boot__mark" viewBox="12 11 40 40" aria-hidden="true">
        <defs><linearGradient id="boot-g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3c74da" /><stop offset="1" stopColor="#1fa9d1" /></linearGradient></defs>
        <path className="boot__line" d="M40.4 42A12 12 0 1 1 40.4 30V14M34.4 20l6-6 6 6" fill="none" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
        <path className="boot__spark" d="M30 30.5c.6 3.6 1.9 4.9 5.5 5.5-3.6.6-4.9 1.9-5.5 5.5-.6-3.6-1.9-4.9-5.5-5.5 3.6-.6 4.9-1.9 5.5-5.5z" fill="url(#boot-g2)" />
      </svg>
      <span className="boot__text">{label ?? t("Lenzo lädt …")}</span>
    </div>
  );
}
