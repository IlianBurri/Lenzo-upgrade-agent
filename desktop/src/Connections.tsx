// Einstellungen → Verbindungen: Dienste per Klick verbinden (Anmeldung im Browser, oauth.rs) und den Kalender über den iCal-Link.
// Verbundene Dienste erscheinen als MCP-Server; welche Agenten sie bekommen, steht unter MCP-Server.
// Ob ein Agent sie ohne Rückfrage nutzt, bestimmen seine Rechte («Verbundene Apps»).
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CalendarDays, Check, Link2, LoaderCircle, Plug, Unplug } from "lucide-react";
import { CONNECTORS, emptyServer, type McpServer } from "./mcp";
import { agenda } from "./calendar";

export function Connections({ onGoMcp }: { onGoMcp?: () => void }) {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [connected, setConnected] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [cal, setCal] = useState<boolean | null>(null);
  const [calUrl, setCalUrl] = useState("");
  const [preview, setPreview] = useState("");

  const load = async () => {
    const list = await invoke<McpServer[]>("mcp_list").catch(() => [] as McpServer[]);
    setServers(list);
    setConnected(await invoke<string[]>("mcp_oauth_status", { names: list.filter((s) => s.oauth).map((s) => s.name) }).catch(() => []));
    setCal(await invoke<boolean>("calendar_status").catch(() => false));
  };
  useEffect(() => { void load(); }, []);

  const connect = async (c: (typeof CONNECTORS)[number]) => {
    setBusy(c.id); setError("");
    try {
      // Als MCP-Server mit Anmeldung eintragen (falls noch nicht da), dann im Browser anmelden
      if (!servers.some((s) => s.name === c.id)) {
        const next = [...servers, { ...emptyServer(), name: c.id, kind: "http" as const, url: c.url, oauth: true }];
        await invoke("mcp_save", { servers: next });
        setServers(next);
      }
      await invoke("mcp_oauth_connect", { name: c.id });
      await load();
    } catch (e) { setError(String(e)); }
    setBusy("");
  };
  const disconnect = async (id: string) => {
    setBusy(id); setError("");
    try {
      await invoke("mcp_oauth_disconnect", { name: id });
      const next = servers.filter((s) => s.name !== id);
      await invoke("mcp_save", { servers: next });
      await load();
    } catch (e) { setError(String(e)); }
    setBusy("");
  };
  const saveCal = async () => {
    setBusy("kalender"); setError("");
    try { await invoke("calendar_set", { url: calUrl }); setCalUrl(""); await load(); await showPreview(); }
    catch (e) { setError(String(e)); }
    setBusy("");
  };
  const showPreview = async () => {
    try { setPreview(agenda(await invoke<string>("calendar_fetch"))); } catch (e) { setError(String(e)); }
  };

  return (
    <div className="settings-stack">
      <p className="muted">Verbinde Dienste per Klick. Du meldest dich im Browser an, der Schlüssel landet im Schlüsselbund deines Systems. Welche Agenten einen Dienst bekommen, legst du unter <button className="link-btn" onClick={onGoMcp}>MCP-Server</button> fest, was sie ohne Rückfrage dürfen, in ihren Rechten.</p>

      <h4>Dienste</h4>
      <div className="conn-grid">
        {CONNECTORS.map((c) => {
          const on = connected.includes(c.id);
          return (
            <div key={c.id} className={`conn-card ${on ? "on" : ""}`}>
              <div className="conn-head"><Plug size={16} aria-hidden="true" /><b>{c.title}</b>{on && <span className="conn-ok"><Check size={12} />verbunden</span>}</div>
              <small className="muted">{c.description}</small>
              {on
                ? <button className="with-icon" disabled={!!busy} onClick={() => void disconnect(c.id)}><Unplug size={14} aria-hidden="true" />Trennen</button>
                : <button className="primary-btn with-icon" disabled={!!busy} onClick={() => void connect(c)}>{busy === c.id ? <><LoaderCircle size={14} className="spin" />Warte auf Browser…</> : <><Link2 size={14} aria-hidden="true" />Verbinden</>}</button>}
            </div>
          );
        })}
      </div>
      {busy && busy !== "kalender" && <p className="muted small">Im Browser hat sich die Anmeldung geöffnet. Nach dem Bestätigen geht es hier von selbst weiter (bis 5 Minuten).</p>}

      <h4>Kalender</h4>
      <div className="conn-card wide">
        <div className="conn-head"><CalendarDays size={16} aria-hidden="true" /><b>Kalender (Google, Outlook, Apple)</b>{cal && <span className="conn-ok"><Check size={12} />verbunden</span>}</div>
        <small className="muted">Über den privaten iCal-Link deines Kalenders, nur lesen. Deine Agenten bekommen damit deine Termine, zum Beispiel im Morgenbericht. Schreib dazu {"{termine}"} in einen Auftrag oder eine Routine, oder füg sie im Chat mit dem Kalender-Knopf ein.</small>
        {cal ? (
          <div className="git-actions" style={{ justifyContent: "flex-start" }}>
            <button className="with-icon" onClick={() => void showPreview()}><CalendarDays size={14} aria-hidden="true" />Nächste 7 Tage zeigen</button>
            <button className="with-icon" onClick={() => void invoke("calendar_clear").then(() => { setPreview(""); void load(); })}><Unplug size={14} aria-hidden="true" />Trennen</button>
          </div>
        ) : (
          <>
            <div className="mem-add">
              <input type="password" value={calUrl} onChange={(e) => setCalUrl(e.target.value)} placeholder="Privater iCal-Link (https://… oder webcal://…)" autoComplete="off" />
              <button className="primary-btn" disabled={!calUrl.trim() || busy === "kalender"} onClick={() => void saveCal()}>{busy === "kalender" ? "Prüfe…" : "Verbinden"}</button>
            </div>
            <details className="gh-help">
              <summary>Wo finde ich den Link?</summary>
              <ol>
                <li><b>Google:</b> Kalender-Einstellungen → dein Kalender → «Privatadresse im iCal-Format».</li>
                <li><b>Outlook:</b> Einstellungen → Kalender → Freigegebene Kalender → «Kalender veröffentlichen» → ICS-Link.</li>
                <li><b>Apple (iCloud):</b> Kalender teilen → «Öffentlicher Kalender» → Link kopieren.</li>
              </ol>
            </details>
          </>
        )}
        {preview && <pre className="cal-preview">{preview}</pre>}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
