// Einstellungen → Verbindungen: alles, was deinen Agenten neue Werkzeuge gibt, an einem Ort.
// Oben der Katalog (Suche, Kategorien, Verbinden per Klick), darunter der Kalender, dann deine Verbindungen mit
// Agenten-Zuweisung und ganz unten «Eigener Server» (McpSettings). Technisch ist jede Verbindung ein MCP-Server.
// Ob ein Agent eine Verbindung ohne Rückfrage nutzt, bestimmen seine Rechte («Verbundene Apps»).
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CalendarDays, Check, Github, Globe, Laptop, Link2, LoaderCircle, Plug, Search, Unplug } from "lucide-react";
import { CATEGORIES, CONNECTORS, filterConnectors, toServer, type Category, type Connector } from "./connectors";
import { emptyServer, type McpServer } from "./mcp";
import { McpSettings } from "./McpSettings";
import { ObsidianCard } from "./ObsidianCard";
import { WorkspaceCards } from "./WorkspaceCards";
import { agenda } from "./calendar";
import { CONNECTOR_LOGOS, CONNECTOR_TILES, ink, readable } from "./connectorLogos";
import { t } from "./i18n";

/** Logo des Tools auf einer kleinen Kachel. Ohne Logo: Anfangsbuchstabe in der Markenfarbe, sonst das Symbol der Anmeldeart. */
function ConnectorLogo({ id, fallback: Fallback }: { id: string; fallback: typeof Plug }) {
  const logo = CONNECTOR_LOGOS[id];
  if (logo) return (
    <span className="conn-logo" title={logo.name} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="16" height="16" fill={readable(logo.hex) ? logo.hex : "currentColor"}><path d={logo.d} /></svg>
    </span>
  );
  const tile = CONNECTOR_TILES[id];
  if (tile) return <span className={`conn-logo conn-letter${readable(tile.hex) ? "" : " plain"}`} title={tile.name} aria-hidden="true" style={readable(tile.hex) ? { background: tile.hex, color: ink(tile.hex) } : undefined}>{tile.letter}</span>;
  return <span className="conn-logo" aria-hidden="true"><Fallback size={15} /></span>;
}

const AUTH_LABEL: Record<Connector["auth"], string> = { klick: t("Anmeldung im Browser"), offen: t("ohne Anmeldung"), github: t("über deine GitHub-Anmeldung"), lokal: t("auf deinem Rechner") };

export function Connections({ onGoGithub }: { onGoGithub?: () => void }) {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [connected, setConnected] = useState<string[]>([]);
  const [github, setGithub] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "alle">("alle");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [cal, setCal] = useState<boolean | null>(null);
  const [calUrl, setCalUrl] = useState("");
  const [preview, setPreview] = useState("");

  const load = async () => {
    const list = await invoke<McpServer[]>("mcp_list").catch(() => [] as McpServer[]);
    setServers(list);
    setConnected(await invoke<string[]>("mcp_oauth_status", { names: list.filter((s) => s.oauth).map((s) => s.name) }).catch(() => []));
    setCal(await invoke<boolean>("calendar_status").catch(() => false));
    setGithub(await invoke<string | null>("gh_user").catch(() => null));
  };
  useEffect(() => { void load(); }, []);

  const isOn = (c: Connector) => servers.some((s) => s.name === c.id) && (c.auth !== "klick" || connected.includes(c.id));
  const add = async (c: Connector) => {
    if (servers.some((s) => s.name === c.id)) return;
    const next = [...servers, toServer(c, emptyServer())];
    await invoke("mcp_save", { servers: next });
    setServers(next);
  };
  const connect = async (c: Connector) => {
    setBusy(c.id); setError("");
    try {
      await add(c);
      if (c.auth === "klick") await invoke("mcp_oauth_connect", { name: c.id });
      await load();
      setVersion((v) => v + 1);
    } catch (e) { setError(String(e)); }
    setBusy("");
  };
  const disconnect = async (c: Connector) => {
    setBusy(c.id); setError("");
    try {
      if (c.auth === "klick") await invoke("mcp_oauth_disconnect", { name: c.id });
      await invoke("mcp_save", { servers: servers.filter((s) => s.name !== c.id) });
      await load();
      setVersion((v) => v + 1);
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

  const shown = filterConnectors(CONNECTORS, query, category);
  const onCount = CONNECTORS.filter(isOn).length;

  return (
    <div className="settings-stack">
      <p className="muted">{t("Verbindungen geben deinen Agenten neue Werkzeuge: Apps, Daten, Suche. Du meldest dich im Browser an, der Schlüssel landet im Schlüsselbund. Welche Agenten eine Verbindung bekommen, legst du unten fest, was sie ohne Rückfrage dürfen, in ihren Rechten («Verbundene Apps»). Zurzeit bekommt sie nur Claude Code.")}</p>

      <ObsidianCard />

      <div className="conn-filter">
        <label className="catalog-search"><Search size={13} aria-hidden="true" /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`${CONNECTORS.length} Apps durchsuchen`} /></label>
        <div className="choice-row">
          <button className={`choice small ${category === "alle" ? "on" : ""}`} onClick={() => setCategory("alle")}>{t("Alle")}</button>
          {CATEGORIES.map(([id, label]) => <button key={id} className={`choice small ${category === id ? "on" : ""}`} onClick={() => setCategory(id)}>{label}</button>)}
        </div>
        {onCount > 0 && <small className="muted">{onCount} verbunden</small>}
      </div>

      <div className="conn-grid">
        {shown.map((c) => {
          const on = isOn(c);
          const needsGithub = c.auth === "github" && !github;
          const Icon = c.auth === "github" ? Github : c.auth === "lokal" ? Laptop : c.auth === "offen" ? Globe : Plug;
          return (
            <div key={c.id} className={`conn-card ${on ? "on" : ""}`}>
              <div className="conn-head"><ConnectorLogo id={c.id} fallback={Icon} /><b>{c.title}</b>{on && <span className="conn-ok"><Check size={12} />{t("verbunden")}</span>}</div>
              <small className="muted">{c.description}</small>
              <small className="conn-auth">{AUTH_LABEL[c.auth]}</small>
              {c.warning && !on && <small className="conn-warn">{c.warning}</small>}
              {on ? (
                <button className="with-icon" disabled={!!busy} onClick={() => void disconnect(c)}><Unplug size={14} aria-hidden="true" />Trennen</button>
              ) : needsGithub ? (
                <button className="with-icon" onClick={onGoGithub}><Github size={14} aria-hidden="true" />{t("Erst bei GitHub anmelden")}</button>
              ) : (
                <button className="primary-btn with-icon" disabled={!!busy} onClick={() => void connect(c)}>
                  {busy === c.id ? <><LoaderCircle size={14} className="spin" />{c.auth === "klick" ? t("Warte auf Browser…") : t("Verbinde…")}</> : <><Link2 size={14} aria-hidden="true" />{t("Verbinden")}</>}
                </button>
              )}
            </div>
          );
        })}
        {shown.length === 0 && <p className="muted">{t("Nichts gefunden. Unten kannst du einen eigenen Server eintragen.")}</p>}
      </div>
      {busy && CONNECTORS.find((c) => c.id === busy)?.auth === "klick" && <p className="muted small">{t("Im Browser hat sich die Anmeldung geöffnet. Nach dem Bestätigen geht es hier von selbst weiter (bis 5 Minuten).")}</p>}
      {error && <p className="error">{error}</p>}

      <h4>{t("Google und Microsoft")}</h4>
      <WorkspaceCards onChange={() => { void load(); setVersion((v) => v + 1); }} />

      <h4>{t("Kalender ohne Anmeldung (nur lesen)")}</h4>
      <div className="conn-card wide">
        <div className="conn-head"><CalendarDays size={16} aria-hidden="true" /><b>{t("Kalender über iCal-Link (Google, Outlook, Apple)")}</b>{cal && <span className="conn-ok"><Check size={12} />{t("verbunden")}</span>}</div>
        <small className="muted">{t("Nur lesen. Deine Agenten bekommen damit deine Termine, zum Beispiel im Morgenbericht. Schreib dazu {tag} in einen Auftrag oder eine Routine, oder füg sie im Chat mit dem Kalender-Knopf ein.", { tag: "{termine}" })}</small>
        {cal ? (
          <div className="git-actions" style={{ justifyContent: "flex-start" }}>
            <button className="with-icon" onClick={() => void showPreview()}><CalendarDays size={14} aria-hidden="true" />{t("Nächste 7 Tage zeigen")}</button>
            <button className="with-icon" onClick={() => void invoke("calendar_clear").then(() => { setPreview(""); void load(); })}><Unplug size={14} aria-hidden="true" />Trennen</button>
          </div>
        ) : (
          <>
            <div className="mem-add">
              <input type="password" value={calUrl} onChange={(e) => setCalUrl(e.target.value)} placeholder={t("Privater iCal-Link (https://… oder webcal://…)")} autoComplete="off" />
              <button className="primary-btn" disabled={!calUrl.trim() || busy === "kalender"} onClick={() => void saveCal()}>{busy === "kalender" ? t("Prüfe…") : t("Verbinden")}</button>
            </div>
            <details className="gh-help">
              <summary>{t("Wo finde ich den Link?")}</summary>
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

      <McpSettings version={version} connected={connected} onChange={() => void load()} />
    </div>
  );
}
