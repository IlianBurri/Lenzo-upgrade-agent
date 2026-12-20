// Google (Gmail, Kalender, Drive) und Microsoft 365 (Outlook, Kalender, OneDrive) verbinden.
// Anmeldung im Browser mit deinem App-Zugang (workspace.rs). Danach trägt Lenzo sich selbst als Werkzeug-Server ein
// (lenzo-desktop --mcp google|microsoft), den du wie jede Verbindung Agenten zuweist.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Link2, LoaderCircle, Mail, Unplug } from "lucide-react";
import { BUILTIN } from "./oauthApps";
import { emptyServer, type McpServer } from "./mcp";
import { t } from "./i18n";

type Provider = "google" | "microsoft";
const ID_KEY = (p: Provider) => `lenzo.clientId.${p}`;

const INFO: Record<Provider, { title: string; tools: string; steps: string[] }> = {
  google: {
    title: "Google",
    tools: t("Gmail (suchen, lesen, Entwürfe), Google Kalender (ansehen, eintragen), Google Drive (suchen, lesen)"),
    steps: [
      "console.cloud.google.com öffnen und ein Projekt anlegen, z. B. «Lenzo».",
      "Unter «APIs und Dienste» die Gmail API, die Google Calendar API und die Google Drive API aktivieren.",
      "«OAuth-Zustimmungsbildschirm»: Typ «Extern», dich selbst als Testnutzer eintragen.",
      "«Anmeldedaten» → «OAuth-Client-ID erstellen» → Anwendungstyp «Desktop-App».",
      "Client-ID und Client-Secret hier einfügen. Das Secret ist bei Desktop-Apps kein Geheimnis.",
    ],
  },
  microsoft: {
    title: "Microsoft 365",
    tools: t("Outlook (suchen, lesen, Entwürfe), Outlook-Kalender (ansehen, eintragen), OneDrive (suchen, lesen)"),
    steps: [
      "entra.microsoft.com öffnen → «App-Registrierungen» → «Neue Registrierung».",
      "Kontotypen: «Konten in einem beliebigen Organisationsverzeichnis und persönliche Microsoft-Konten».",
      "Umleitungs-URI: Plattform «Öffentlicher Client/nativ (mobil und Desktop)», Adresse http://localhost.",
      "Nach dem Registrieren die «Anwendungs-ID (Client)» kopieren und hier einfügen.",
    ],
  },
};

export function WorkspaceCards({ onChange }: { onChange?: () => void }) {
  const [status, setStatus] = useState<{ google: boolean; microsoft: boolean } | null>(null);
  const [ids, setIds] = useState<Record<Provider, string>>(() => ({
    google: localStorage.getItem(ID_KEY("google")) ?? "", microsoft: localStorage.getItem(ID_KEY("microsoft")) ?? "",
  }));
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState<Provider | "">("");
  const [error, setError] = useState("");

  const load = () => invoke<{ google: boolean; microsoft: boolean }>("ws_status").then(setStatus, () => setStatus({ google: false, microsoft: false }));
  useEffect(() => { void load(); }, []);

  const builtinId = (p: Provider) => (p === "google" ? BUILTIN.googleClientId : BUILTIN.microsoftClientId);
  const connect = async (p: Provider) => {
    setBusy(p); setError("");
    const clientId = builtinId(p) || ids[p].trim();
    const clientSecret = p === "google" ? (BUILTIN.googleClientSecret || secret.trim()) : null;
    try {
      if (!builtinId(p)) localStorage.setItem(ID_KEY(p), clientId);
      await invoke("ws_connect", { providerId: p, clientId, clientSecret });
      // Lenzo selbst als Werkzeug-Server eintragen
      const exe = await invoke<string>("self_exe");
      const list = await invoke<McpServer[]>("mcp_list");
      const server: McpServer = { ...emptyServer(), name: p, kind: "stdio", command: exe, args: ["--mcp", p] };
      await invoke("mcp_save", { servers: [...list.filter((s) => s.name !== p), server] });
      setSecret("");
      await load();
      onChange?.();
    } catch (e) { setError(String(e)); }
    setBusy("");
  };
  const disconnect = async (p: Provider) => {
    setBusy(p); setError("");
    try {
      await invoke("ws_disconnect", { providerId: p });
      const list = await invoke<McpServer[]>("mcp_list");
      await invoke("mcp_save", { servers: list.filter((s) => s.name !== p) });
      await load();
      onChange?.();
    } catch (e) { setError(String(e)); }
    setBusy("");
  };

  return (
    <div className="settings-stack">
      <div className="conn-grid">
        {(["google", "microsoft"] as Provider[]).map((p) => {
          const on = !!status?.[p];
          const info = INFO[p];
          const ready = !!builtinId(p) || (ids[p].trim().length > 8 && (p !== "google" || !!BUILTIN.googleClientSecret || secret.trim().length > 5));
          return (
            <div key={p} className={`conn-card ${on ? "on" : ""}`}>
              <div className="conn-head"><Mail size={16} aria-hidden="true" /><b>{info.title}</b>{on && <span className="conn-ok"><Check size={12} />{t("verbunden")}</span>}</div>
              <small className="muted">{info.tools}</small>
              <small className="conn-auth">{t("Mails werden nie gesendet, nur als Entwurf angelegt.")}</small>
              {on ? (
                <button className="with-icon" disabled={!!busy} onClick={() => void disconnect(p)}><Unplug size={14} aria-hidden="true" />Trennen</button>
              ) : (
                <>
                  {!builtinId(p) && (
                    <>
                      <input value={ids[p]} onChange={(e) => setIds({ ...ids, [p]: e.target.value })} placeholder={p === "google" ? "Client-ID (…apps.googleusercontent.com)" : "Anwendungs-ID (Client)"} spellCheck={false} />
                      {p === "google" && !BUILTIN.googleClientSecret && <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={t("Client-Secret der Desktop-App")} autoComplete="off" />}
                      <details className="gh-help"><summary>{t("So bekommst du die ID (einmal, ca. 5 Minuten)")}</summary><ol>{info.steps.map((s) => <li key={s}>{s}</li>)}</ol></details>
                    </>
                  )}
                  <button className="primary-btn with-icon" disabled={!!busy || !ready} onClick={() => void connect(p)}>
                    {busy === p ? <><LoaderCircle size={14} className="spin" />{t("Warte auf Browser…")}</> : <><Link2 size={14} aria-hidden="true" />{t("Verbinden")}</>}
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
