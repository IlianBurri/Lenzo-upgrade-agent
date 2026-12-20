// Unterer Teil von Einstellungen → Verbindungen: deine Verbindungen (ein- und ausschalten, Agenten zuweisen, bearbeiten)
// und ganz unten «Eigener Server» für Fortgeschrittene. Der Katalog darüber steht in Connections.tsx.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Globe, Pencil, Plus, Server, Trash2, X } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import { loadProfiles } from "./agentProfiles";
import { OWN_CHAT, emptyServer, serverProblem, type McpServer } from "./mcp";
import { ask } from "./Ask";
import { t } from "./i18n";

/** Schlüssel=Wert pro Zeile, für Umgebungsvariablen und Header */
const toLines = (m: Record<string, string>) => Object.entries(m).map(([k, v]) => `${k}=${v}`).join("\n");
const fromLines = (t: string, sep = "=") => Object.fromEntries(t.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
  const i = l.indexOf(sep);
  return i < 0 ? [l, ""] : [l.slice(0, i).trim(), l.slice(i + 1).trim()];
}));

/** `version` zählt hoch, wenn der Katalog etwas hinzugefügt hat. `connected`: Server mit gültiger Anmeldung. */
export function McpSettings({ version = 0, connected = [], onChange }: { version?: number; connected?: string[]; onChange?: () => void }) {
  const [list, setList] = useState<McpServer[] | null>(null);
  const [editing, setEditing] = useState<{ index: number; s: McpServer } | null>(null);
  const [error, setError] = useState("");
  const agents = loadProfiles();

  useEffect(() => { invoke<McpServer[]>("mcp_list").then(setList, (e) => setError(String(e))); }, [version]);

  const persist = async (next: McpServer[]) => {
    setError("");
    try { await invoke("mcp_save", { servers: next }); setList(next); onChange?.(); return true; }
    catch (e) { setError(String(e)); return false; }
  };
  const saveEdit = async () => {
    if (!editing || !list) return;
    const others = list.filter((_, i) => i !== editing.index);
    const p = serverProblem(editing.s, others);
    if (p) { setError(p); return; }
    const next = editing.index < 0 ? [...list, editing.s] : list.map((s, i) => (i === editing.index ? editing.s : s));
    if (await persist(next)) setEditing(null);
  };
  const toggleAgent = (s: McpServer, id: string) => {
    const all = s.agents.length === 0;
    const agentsNow = all ? [OWN_CHAT, ...agents.map((a) => a.id)] : s.agents;
    const next = agentsNow.includes(id) ? agentsNow.filter((x) => x !== id) : [...agentsNow, id];
    return { ...s, agents: next.length === agents.length + 1 ? [] : next };
  };

  if (list === null) return <p className="muted">{t("Lädt…")}</p>;
  const e = editing?.s;
  return (
    <div className="settings-stack">
      {error && <p className="error">{error}</p>}

      <h4>{t("Deine Verbindungen")}</h4>
      {list.length === 0 && <p className="muted">{t("Noch keine. Wähl oben im Katalog eine aus.")}</p>}
      <ul className="mcp-list">
        {list.map((s, i) => (
          <li key={s.name} className={`mcp-item ${s.enabled ? "" : "off"}`}>
            <div className="mcp-item-head">
              {s.kind === "http" ? <Globe size={16} aria-hidden="true" /> : <Server size={16} aria-hidden="true" />}
              <b>{s.name}</b>
              {s.oauth && <span className={`chip ${connected.includes(s.name) ? "conn-chip-ok" : "conn-chip-off"}`}>{connected.includes(s.name) ? t("angemeldet") : t("nicht angemeldet")}</span>}
              {s.tokenFrom === "github" && <span className="chip">{t("über GitHub-Anmeldung")}</span>}
              <code className="muted mcp-cmd">{s.kind === "http" ? s.url : [s.command, ...s.args].join(" ")}</code>
              <label className="switch" title={s.enabled ? "Ausschalten" : "Einschalten"}>
                <input type="checkbox" checked={s.enabled} onChange={() => void persist(list.map((x, j) => (j === i ? { ...x, enabled: !x.enabled } : x)))} /><span />
              </label>
              <button className="icon-btn" aria-label={`${s.name} bearbeiten`} onClick={() => setEditing({ index: i, s })}><Pencil size={14} /></button>
              <button className="icon-btn danger" aria-label={t("{name} entfernen", { name: s.name })} onClick={async () => { if (await ask(t("«{name}» entfernen?", { name: s.name }), { danger: true, ok: t("Entfernen") })) void persist(list.filter((_, j) => j !== i)); }}><Trash2 size={14} /></button>
            </div>
            <div className="mcp-agents">
              <span className="muted">Für:</span>
              <button className={`chip ${s.agents.length === 0 ? "on" : ""}`} onClick={() => void persist(list.map((x, j) => (j === i ? { ...x, agents: [] } : x)))}>Alle</button>
              {[{ id: OWN_CHAT, name: t("Dein Chat") }, ...agents].map((a) => {
                const on = s.agents.length === 0 || s.agents.includes(a.id);
                return (
                  <button key={a.id} className={`chip agent-chip-sm ${on ? "on" : ""}`} onClick={() => void persist(list.map((x, j) => (j === i ? toggleAgent(x, a.id) : x)))}>
                    {a.id !== OWN_CHAT && <AgentAvatar name={a.name} size={16} />}{a.name}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ul>

      <h4>{t("Eigener Server")}</h4>
      {!editing && (
        <div><button className="with-icon" onClick={() => setEditing({ index: -1, s: emptyServer() })}><Plus size={14} aria-hidden="true" />{t("Eigenen MCP-Server eintragen")}</button>
          <small className="muted"> {t("Für Fortgeschrittene: ein Programm auf deinem Rechner oder eine Adresse im Netz.")}</small></div>
      )}
      {editing && e && (
        <form className="mcp-form" onSubmit={(ev) => { ev.preventDefault(); void saveEdit(); }}>
          <div className="mcp-form-head"><b>{editing.index < 0 ? "Neuer Server" : `${e.name} bearbeiten`}</b><button type="button" className="icon-btn" aria-label="Abbrechen" onClick={() => { setEditing(null); setError(""); }}><X size={15} /></button></div>
          <label className="field">{t("Name")}<input value={e.name} onChange={(x) => setEditing({ ...editing, s: { ...e, name: x.target.value.toLowerCase() } })} placeholder={t("z. B. playwright")} /></label>
          <div className="pref-row"><span>{t("Art")}</span>
            <div className="segmented">
              <button type="button" className={e.kind === "stdio" ? "on" : ""} onClick={() => setEditing({ ...editing, s: { ...e, kind: "stdio" } })}>{t("Programm")}</button>
              <button type="button" className={e.kind === "http" ? "on" : ""} onClick={() => setEditing({ ...editing, s: { ...e, kind: "http" } })}>{t("Adresse (HTTP)")}</button>
            </div>
          </div>
          {e.kind === "stdio" ? (
            <>
              <label className="field">{t("Befehl")}<input value={e.command} onChange={(x) => setEditing({ ...editing, s: { ...e, command: x.target.value } })} placeholder={t("z. B. npx")} /></label>
              <label className="field">{t("Argumente")} <small className="muted">{t("(eins pro Zeile)")}</small><textarea rows={3} value={e.args.join("\n")} onChange={(x) => setEditing({ ...editing, s: { ...e, args: x.target.value.split("\n") } })} /></label>
              <label className="field">{t("Umgebungsvariablen")} <small className="muted">{t("(NAME=wert pro Zeile, bleiben auf diesem Gerät)")}</small><textarea rows={2} value={toLines(e.env)} onChange={(x) => setEditing({ ...editing, s: { ...e, env: fromLines(x.target.value) } })} /></label>
            </>
          ) : (
            <>
              <label className="field">{t("Adresse")}<input value={e.url} onChange={(x) => setEditing({ ...editing, s: { ...e, url: x.target.value } })} placeholder="https://…" /></label>
              <label className="field">Header <small className="muted">{t("(Name: Wert pro Zeile, z. B. Authorization: Bearer …)")}</small>
                <textarea rows={2} value={Object.entries(e.headers).map(([k, v]) => `${k}: ${v}`).join("\n")} onChange={(x) => setEditing({ ...editing, s: { ...e, headers: fromLines(x.target.value, ":") } })} />
              </label>
            </>
          )}
          <div className="mcp-form-foot"><button className="primary-btn with-icon"><Check size={15} aria-hidden="true" />{t("Speichern")}</button></div>
        </form>
      )}
    </div>
  );
}
