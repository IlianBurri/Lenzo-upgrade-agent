// Karte «Desktop-App für Windows»: neueste Version aus dem GitHub-Release, Neuigkeiten, Download-Knopf.
// Der Link kommt erst beim Klick vom Server, weil GitHub ihn nur wenige Minuten gelten lässt.
import { useEffect, useState } from "react";
import { api } from "./api";
import { t } from "./i18n";
import { Markdown, useAction } from "./ui";

interface Release { version: string; publishedAt: string; notes: string; fileName: string; size: number }

export function DesktopDownload({ admin = false }: { admin?: boolean }) {
  const [rel, setRel] = useState<Release | null>(null);
  const [missing, setMissing] = useState("");
  const { busy, run } = useAction();
  useEffect(() => { api.get<Release>("/api/desktop/release").then(setRel, (e) => setMissing((e as Error).message)); }, []);

  const download = async () => {
    const r = await run(() => api.get<{ url: string }>("/api/desktop/download"));
    if (r) window.location.href = r.url;
  };

  // Ohne Release sieht nur der Admin einen Hinweis, alle anderen gar nichts
  if (!rel) return admin && missing ? <p className="faint small">{t("Desktop-App: {msg}", { msg: missing })}</p> : null;
  const mb = (rel.size / 1024 / 1024).toFixed(1);
  return (
    <section className="card desktop-dl" aria-labelledby="desktop-dl">
      <div className="card-head">
        <h2 id="desktop-dl">{t("Desktop-App für Windows")}</h2>
        <span className="right small muted">{t("Version {v} · {mb} MB", { v: rel.version, mb })}</span>
      </div>
      <div className="card-body stack" style={{ gap: 10 }}>
        <p className="muted" style={{ margin: 0 }}>{t("Planen, Agenten und Managen direkt auf deinem Rechner, mit deinem eigenen Claude-Abo.")}</p>
        <div className="row">
          <button className="btn primary" disabled={busy} onClick={() => void download()}>{t("Herunterladen")}</button>
          <span className="faint small">{new Date(rel.publishedAt).toLocaleDateString("de-CH")}</span>
        </div>
        {rel.notes.trim() && (
          <details>
            <summary className="small">{t("Neu in Version {v}", { v: rel.version })}</summary>
            <Markdown text={rel.notes} />
          </details>
        )}
      </div>
    </section>
  );
}
