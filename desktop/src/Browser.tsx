// Browser-Reiter: Adresszeile und Steuerung für das Browserfenster (browser.rs), dazu der Verlauf.
// Ruft ein Agent mit Browser-Zugriff eine Seite ab, steht sie im Verlauf; ist das Fenster offen, lädt es sie gleich (`follow`).
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { AppWindow, ArrowLeft, ArrowRight, Bot, ExternalLink, Globe, House, LoaderCircle, RotateCw, X } from "lucide-react";
import { HOME_URL, toUrl } from "./browserUrl";
import { BrowserLive } from "./BrowserLive";
import { Routines } from "./Routines";
import { t } from "./i18n";

interface Visit { url: string; by: string; at: number }

export function Browser({ follow }: { follow?: { url: string; by: string; n: number } }) {
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [current, setCurrent] = useState("");
  const [visits, setVisits] = useState<Visit[]>([]);
  const [error, setError] = useState("");
  const editing = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    void invoke<boolean>("browser_is_open").then(setOpen, () => {});
    const un = listen<{ url?: string; loading?: boolean; closed?: boolean }>("browser", ({ payload: p }) => {
      if (p.closed) { setOpen(false); setLoading(false); return; }
      setOpen(true);
      setLoading(!!p.loading);
      if (p.url) { setCurrent(p.url); if (!editing.current) setInput(p.url); }
    });
    return () => { un.then((f) => f()); };
  }, []);

  const go = (target: string, by = "") => {
    const url = toUrl(target);
    setInput(url);
    setError("");
    setVisits((v) => [{ url, by, at: Date.now() }, ...v.filter((x) => x.url !== url)].slice(0, 30));
    invoke("browser_open", { url }).then(() => setOpen(true), (e) => setError(String(e)));
  };

  // Ein Agent hat eine Seite abgerufen: in den Verlauf, und mitladen, wenn das Fenster schon offen ist
  const firstFollow = useRef(follow?.n);
  useEffect(() => {
    if (!follow || follow.n === firstFollow.current) return;
    if (openRef.current) go(follow.url, follow.by);
    else setVisits((v) => [{ url: follow.url, by: follow.by, at: Date.now() }, ...v.filter((x) => x.url !== follow.url)].slice(0, 30));
  }, [follow?.n]);

  const nav = (action: string) => invoke("browser_go", { action }).catch((e) => setError(String(e)));

  return (
    <div className="browser">
      <form className="browser-bar" onSubmit={(e) => { e.preventDefault(); editing.current = false; go(input || HOME_URL); }}>
        <button type="button" className="icon-btn" title="Zurück" aria-label="Zurück" disabled={!open} onClick={() => void nav("back")}><ArrowLeft size={16} /></button>
        <button type="button" className="icon-btn" title="Vorwärts" aria-label="Vorwärts" disabled={!open} onClick={() => void nav("forward")}><ArrowRight size={16} /></button>
        <button type="button" className="icon-btn" title={t("Neu laden")} aria-label={t("Neu laden")} disabled={!open} onClick={() => void nav("reload")}>{loading ? <LoaderCircle size={16} className="spin" /> : <RotateCw size={15} />}</button>
        <button type="button" className="icon-btn" title="Startseite" aria-label="Startseite" onClick={() => go(HOME_URL)}><House size={15} /></button>
        <label className="browser-url">
          <Globe size={14} aria-hidden="true" />
          <input value={input} spellCheck={false} aria-label={t("Adresse oder Suche")} autoFocus
            onFocus={(e) => { editing.current = true; e.target.select(); }} onBlur={() => { editing.current = false; }}
            onChange={(e) => setInput(e.target.value)} placeholder={t("Adresse oder Suchbegriff, Enter öffnet das Browserfenster")} />
        </label>
        {open
          ? <button type="button" className="with-icon" onClick={() => void nav("close")}><X size={15} aria-hidden="true" />{t("Fenster schliessen")}</button>
          : <button type="submit" className="primary-btn with-icon"><AppWindow size={15} aria-hidden="true" />{t("Browser öffnen")}</button>}
      </form>
      {error && <p className="error">{error}</p>}

      <div className="browser-body">
        <BrowserLive />
        <div className={`browser-state ${open ? "on" : ""}`}>
          <AppWindow size={30} strokeWidth={1.4} aria-hidden="true" />
          <div>
            <b>{open ? t("Browserfenster ist offen") : t("Der Browser öffnet sich in einem eigenen Fenster")}</b>
            <p className="muted">{open ? current || t("Lädt…") : t("Gib oben eine Adresse oder einen Suchbegriff ein. Agenten mit Browser-Zugriff zeigen hier, welche Seiten sie gelesen haben.")}</p>
          </div>
        </div>

        <Routines browserOpen={open} />

        <h3 className="browser-h">Verlauf</h3>
        {visits.length === 0 && <p className="muted">{t("Noch keine Seiten.")}</p>}
        <ul className="visits">
          {visits.map((v) => (
            <li key={v.url}>
              <button className="visit" onClick={() => go(v.url, v.by)} title={t("{url} im Browserfenster öffnen", { url: v.url })}>
                {v.by ? <span className="visit-by"><Bot size={13} aria-hidden="true" />{v.by}</span> : <Globe size={14} aria-hidden="true" className="muted" />}
                <span className="visit-url">{v.url.replace(/^https?:\/\//, "")}</span>
                <span className="muted visit-time">{new Date(v.at).toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" })}</span>
                <ExternalLink size={14} aria-hidden="true" className="muted" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
