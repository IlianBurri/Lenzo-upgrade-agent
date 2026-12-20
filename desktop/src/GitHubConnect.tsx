// Mit GitHub verbinden per Gerätecode (github.rs): Lenzo zeigt einen kurzen Code, du gibst ihn auf github.com ein,
// danach ist Lenzo verbunden. Ohne Lenzo-Server. Der Schlüssel landet im Schlüsselbund, hier sieht man nur, ob und als wer man angemeldet ist.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Copy, Github, LoaderCircle, LogOut } from "lucide-react";
import { t } from "./i18n";

export function GitHubConnect({ onChange }: { onChange?: (login: string | null) => void }) {
  const [login, setLogin] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<{ userCode: string; verificationUri: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const check = () => invoke<string | null>("gh_user").then((l) => { setLogin(l); onChange?.(l); }, (e) => { setLogin(null); setError(String(e)); });
  useEffect(() => { void check(); }, []);

  const start = async () => {
    setError("");
    setBusy(true);
    try {
      setCode(await invoke<{ userCode: string; verificationUri: string }>("gh_login_start"));
      const l = await invoke<string>("gh_login_wait");
      setLogin(l);
      onChange?.(l);
    } catch (e) { if (String(e) !== "Abgebrochen.") setError(String(e)); } finally { setBusy(false); setCode(null); }
  };
  const cancel = () => { void invoke("gh_login_cancel"); setBusy(false); setCode(null); };
  const copy = () => { if (code) void navigator.clipboard.writeText(code.userCode).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); };
  const logout = async () => { await invoke("gh_logout").catch(() => {}); setLogin(null); onChange?.(null); };

  if (login === undefined) return <p className="muted"><LoaderCircle size={14} className="spin" /> {t("Prüfe GitHub…")}</p>;
  if (login) {
    return (
      <div className="settings-card">
        <Github size={20} aria-hidden="true" />
        <div><b>{t("Verbunden als {login}", { login })}</b><p className="muted">{t("Lenzo kann deine Repos klonen, pushen und Pull Requests öffnen. Der Schlüssel liegt im Schlüsselbund deines Systems.")}</p></div>
        <button className="with-icon" onClick={() => void logout()}><LogOut size={14} aria-hidden="true" />Trennen</button>
      </div>
    );
  }
  return (
    <div className="settings-stack">
      <div><button className="primary-btn with-icon" disabled={busy} onClick={() => void start()}>
        {busy ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : <Github size={15} aria-hidden="true" />}Mit GitHub anmelden
      </button></div>
      {code && (
        <div className="settings-card">
          <Github size={20} aria-hidden="true" />
          <div>
            <b>{t("Code auf GitHub eingeben")}</b>
            <p className="muted">{t("Auf")} <a href={code.verificationUri} target="_blank" rel="noreferrer">{code.verificationUri.replace(/^https:\/\//, "")}</a> {t("diesen Code eingeben und «Authorize» drücken. Danach geht es hier von selbst weiter.")}</p>
            <p><code className="device-code">{code.userCode}</code></p>
          </div>
          <button className="with-icon" onClick={copy}>{copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{copied ? "Kopiert" : "Kopieren"}</button>
          <button onClick={cancel}>Abbrechen</button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
