// Mit GitHub verbinden: ein Knopf öffnet GitHub im Browser, nach «Authorize» ist Lenzo verbunden (github.rs).
// Der Schlüssel landet im Schlüsselbund, hier sieht man nur, ob und als wer man angemeldet ist.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Github, LoaderCircle, LogOut } from "lucide-react";

export function GitHubConnect({ onChange }: { onChange?: (login: string | null) => void }) {
  const [login, setLogin] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const check = () => invoke<string | null>("gh_user").then((l) => { setLogin(l); onChange?.(l); }, (e) => { setLogin(null); setError(String(e)); });
  useEffect(() => { void check(); }, []);

  const start = async () => {
    setError("");
    setBusy(true);
    try {
      const l = await invoke<string>("gh_login_browser");
      setLogin(l);
      onChange?.(l);
    } catch (e) { setError(String(e)); } finally { setBusy(false); }
  };
  const logout = async () => { await invoke("gh_logout").catch(() => {}); setLogin(null); onChange?.(null); };

  if (login === undefined) return <p className="muted"><LoaderCircle size={14} className="spin" /> Prüfe GitHub…</p>;
  if (login) {
    return (
      <div className="settings-card">
        <Github size={20} aria-hidden="true" />
        <div><b>Verbunden als {login}</b><p className="muted">Lenzo kann deine Repos klonen, pushen und Pull Requests öffnen. Der Schlüssel liegt im Schlüsselbund deines Systems.</p></div>
        <button className="with-icon" onClick={() => void logout()}><LogOut size={14} aria-hidden="true" />Trennen</button>
      </div>
    );
  }
  return (
    <div className="settings-stack">
      <div><button className="primary-btn with-icon" disabled={busy} onClick={() => void start()}>
        {busy ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : <Github size={15} aria-hidden="true" />}Mit GitHub anmelden
      </button></div>
      {busy && <p className="muted">Bestätige im Browser mit «Authorize». Danach geht es hier von selbst weiter.</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
