// Repo von GitHub klonen: Liste deiner Repos mit Suche, Ordner wählen, klonen und als Projekt öffnen.
// Kleines Fenster über Lenzo. Ohne Anmeldung zeigt es zuerst «Mit GitHub verbinden».
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { pickFolder } from "./pick";
import { Download, Github, LoaderCircle, Lock, Search, X } from "lucide-react";
import { GitHubConnect } from "./GitHubConnect";
import { t } from "./i18n";

interface Repo { fullName: string; description: string; private: boolean; updatedAt: string; language: string }

export function CloneDialog({ onCloned, onClose }: { onCloned: (path: string) => void; onClose: () => void }) {
  const [login, setLogin] = useState<string | null | undefined>(undefined);
  const [repos, setRepos] = useState<Repo[] | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [busy, onClose]);
  useEffect(() => { invoke<string | null>("gh_user").then(setLogin, () => setLogin(null)); }, []);
  useEffect(() => { if (login) invoke<Repo[]>("gh_repos").then(setRepos, (e) => setError(String(e))); }, [login]);

  const clone = async (r: Repo) => {
    const parent = await pickFolder(t("Wohin soll «{name}»?", { name: r.fullName }));
    if (typeof parent !== "string") return;
    setBusy(r.fullName); setError("");
    try { onCloned(await invoke<string>("gh_clone", { fullName: r.fullName, parent })); }
    catch (e) { setError(String(e)); }
    setBusy("");
  };

  const q = query.trim().toLowerCase();
  const shown = (repos ?? []).filter((r) => !q || `${r.fullName} ${r.description} ${r.language}`.toLowerCase().includes(q));

  return (
    <div className="agent-layer open wizard-layer">
      <div className="agent-backdrop" onClick={() => !busy && onClose()} />
      <section className="agent-window wizard" role="dialog" aria-modal="true" aria-label={t("Repo von GitHub klonen")}>
        <header className="wizard-head">
          <span className="personal-plus"><Github size={20} aria-hidden="true" /></span>
          <div className="wizard-title"><b>{t("Repo von GitHub")}</b><small className="muted">{login ? t("Angemeldet als {login}", { login }) : t("Erst mit GitHub verbinden")}</small></div>
          <button className="icon-btn" aria-label="Schliessen" disabled={!!busy} onClick={onClose}><X size={16} /></button>
        </header>
        <div className="wizard-body">
          {login === undefined && <p className="muted"><LoaderCircle size={14} className="spin" /> {t("Prüfe GitHub…")}</p>}
          {login === null && <GitHubConnect onChange={setLogin} />}
          {login && (
            <>
              <label className="catalog-search"><Search size={13} aria-hidden="true" /><input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Repo suchen")} /></label>
              {repos === null && !error && <p className="muted"><LoaderCircle size={14} className="spin" /> {t("Lade deine Repos…")}</p>}
              <ul className="repo-list">
                {shown.slice(0, 150).map((r) => (
                  <li key={r.fullName}>
                    <button className="repo-item" disabled={!!busy} onClick={() => void clone(r)}>
                      <span className="repo-text">
                        <b>{r.fullName}{r.private && <Lock size={12} aria-label="privat" />}</b>
                        {r.description && <small className="muted">{r.description}</small>}
                      </span>
                      {r.language && <span className="chip">{r.language}</span>}
                      {busy === r.fullName ? <LoaderCircle size={15} className="spin" /> : <Download size={15} aria-hidden="true" />}
                    </button>
                  </li>
                ))}
              </ul>
              {repos && shown.length === 0 && <p className="muted">{t("Keine Treffer.")}</p>}
            </>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      </section>
    </div>
  );
}
