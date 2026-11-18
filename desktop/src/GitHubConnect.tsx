// Mit GitHub verbinden: Anmelden im Browser per Code (Device Flow). Braucht einmal die Client-ID einer GitHub-OAuth-App.
// Der Schlüssel landet im Schlüsselbund (github.rs), hier sieht man nur, ob und als wer man angemeldet ist.
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Copy, ExternalLink, Github, LoaderCircle, LogOut } from "lucide-react";
import { BUILTIN } from "./oauthApps";

const CLIENT_KEY = "lenzo.githubClientId";
// Mit Lenzos eigener GitHub-App (oauthApps.ts) braucht es keine eigene Client-ID: ein Klick genügt
export const loadClientId = () => { if (BUILTIN.githubClientId) return BUILTIN.githubClientId; try { return localStorage.getItem(CLIENT_KEY) ?? ""; } catch { return ""; } };

interface Device { deviceCode: string; userCode: string; verificationUri: string; interval: number; expiresIn: number }

export function GitHubConnect({ onChange }: { onChange?: (login: string | null) => void }) {
  const [login, setLogin] = useState<string | null | undefined>(undefined);
  const [clientId, setClientId] = useState(loadClientId);
  const [device, setDevice] = useState<Device | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const stopped = useRef(false);

  const check = () => invoke<string | null>("gh_user").then((l) => { setLogin(l); onChange?.(l); }, (e) => { setLogin(null); setError(String(e)); });
  useEffect(() => { void check(); return () => { stopped.current = true; }; }, []);

  const start = async () => {
    setError("");
    if (!BUILTIN.githubClientId) localStorage.setItem(CLIENT_KEY, clientId.trim());
    try {
      const d = await invoke<Device>("gh_device_start", { clientId });
      setDevice(d);
      void navigator.clipboard?.writeText(d.userCode).then(() => setCopied(true), () => {});
      void invoke("browser_open", { url: d.verificationUri });
      // Nachfragen, bis du im Browser bestätigt hast
      let wait = d.interval;
      const deadline = Date.now() + d.expiresIn * 1000;
      stopped.current = false;
      while (!stopped.current && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, wait * 1000));
        if (stopped.current) return;
        const st = await invoke<string>("gh_device_poll", { clientId, deviceCode: d.deviceCode });
        if (st === "ok") { setDevice(null); await check(); return; }
        if (st === "langsamer") wait += 5;
      }
      if (!stopped.current) { setDevice(null); setError("Der Code ist abgelaufen. Bitte neu starten."); }
    } catch (e) { setDevice(null); setError(String(e)); }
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
      {device ? (
        <div className="gh-device">
          <p>Gib diesen Code im Browserfenster bei GitHub ein:</p>
          <div className="gh-code">{device.userCode}</div>
          <div className="gh-device-actions">
            <button className="with-icon" onClick={() => void navigator.clipboard?.writeText(device.userCode).then(() => setCopied(true))}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Kopiert" : "Code kopieren"}</button>
            <button className="with-icon" onClick={() => void invoke("browser_open", { url: device.verificationUri })}><ExternalLink size={14} />{device.verificationUri.replace("https://", "")}</button>
            <button onClick={() => { stopped.current = true; setDevice(null); }}>Abbrechen</button>
          </div>
          <p className="muted"><LoaderCircle size={13} className="spin" /> Warte auf deine Bestätigung bei GitHub…</p>
        </div>
      ) : (
        <>
          {!BUILTIN.githubClientId && <>
          <label className="field">Client-ID deiner GitHub-OAuth-App
            <input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="z. B. Ov23li…" spellCheck={false} />
          </label>
          <details className="gh-help">
            <summary>So bekommst du eine Client-ID (einmal, 2 Minuten)</summary>
            <ol>
              <li>Auf GitHub: Settings → Developer settings → OAuth Apps → New OAuth App.</li>
              <li>Name «Lenzo», Homepage und Callback-URL zum Beispiel https://lenzo.fun.</li>
              <li>Nach dem Anlegen «Enable Device Flow» einschalten und speichern.</li>
              <li>Die angezeigte Client-ID hier einfügen. Ein Client-Secret braucht Lenzo nicht.</li>
            </ol>
          </details>
          </>}
          <div><button className="primary-btn with-icon" disabled={clientId.trim().length < 10} onClick={() => void start()}><Github size={15} aria-hidden="true" />Mit GitHub anmelden</button></div>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
