// Neben dem Gespräch: die Seiten, die der Agent geöffnet hat, als Reiter und als Lesetext (reader.rs).
// So sieht man direkt neben dem Chat, was der Agent liest. Die volle Seite öffnet das Browserfenster.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AppWindow, Globe, LoaderCircle, PanelRightClose, RotateCw } from "lucide-react";
import { BrowserLive } from "./BrowserLive";
import { t } from "./i18n";

interface Page { url: string; title: string; text: string }

export function AgentReader({ urls, onHide }: { urls: string[]; onHide: () => void }) {
  const [current, setCurrent] = useState(urls[urls.length - 1] ?? "");
  const [pages, setPages] = useState<Record<string, Page | { error: string } | "laden">>({});

  // Neue Seite des Agenten: gleich anzeigen
  useEffect(() => { if (urls.length) setCurrent(urls[urls.length - 1]); }, [urls.length]);

  const load = (url: string) => {
    setPages((p) => ({ ...p, [url]: "laden" }));
    invoke<Page>("web_read", { url }).then((page) => setPages((p) => ({ ...p, [url]: page })), (e) => setPages((p) => ({ ...p, [url]: { error: String(e) } })));
  };
  useEffect(() => { if (current && !pages[current]) load(current); }, [current]);

  const page = pages[current];
  const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

  return (
    <aside className="reader" aria-label={t("Seiten des Agenten")}>
      <div className="reader-tabs">
        {urls.map((u) => (
          <button key={u} className={u === current ? "on" : ""} title={u} onClick={() => setCurrent(u)}><Globe size={12} aria-hidden="true" />{host(u)}</button>
        ))}
        <span className="spacer" />
        <button className="icon-btn" title={t("Neu laden")} aria-label={t("Neu laden")} onClick={() => load(current)}><RotateCw size={14} /></button>
        <button className="icon-btn" title={t("Im Browserfenster öffnen")} aria-label={t("Im Browserfenster öffnen")} onClick={() => void invoke("browser_open", { url: current })}><AppWindow size={14} /></button>
        <button className="icon-btn" title={t("Seitenleiste ausblenden")} aria-label={t("Seitenleiste ausblenden")} onClick={onHide}><PanelRightClose size={15} /></button>
      </div>
      <BrowserLive compact />
      <div className="reader-body">
        {page === "laden" || page === undefined ? <div className="empty muted"><LoaderCircle size={20} className="spin" aria-hidden="true" />{t("Seite lädt…")}</div>
          : "error" in page ? <p className="error">{page.error}</p>
          : (
            <article>
              <a className="reader-url" href={page.url} onClick={(e) => { e.preventDefault(); void invoke("browser_open", { url: page.url }); }}>{page.url}</a>
              <h2>{page.title || host(page.url)}</h2>
              {page.text.split("\n").map((line, i) => (line.startsWith("• ") ? <li key={i}>{line.slice(2)}</li> : <p key={i}>{line}</p>))}
            </article>
          )}
      </div>
    </aside>
  );
}
