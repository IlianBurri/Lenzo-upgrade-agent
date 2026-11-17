// Einstellungen → MCP-Server: Server per Klick aus der Auswahl oder selbst anlegen, ein- und ausschalten, Agenten zuweisen.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Globe, Pencil, Plus, Server, Trash2, X } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import { loadProfiles } from "./agentProfiles";
import { MCP_TEMPLATES, OWN_CHAT, emptyServer, serverProblem, type McpServer } from "./mcp";

/** Schlüssel=Wert pro Zeile, für Umgebungsvariablen und Header */
const toLines = (m: Record<string, string>) => Object.entries(m).map(([k, v]) => `${k}=${v}`).join("\n");
const fromLines = (t: string, sep = "=") => Object.fromEntries(t.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
  const i = l.indexOf(sep);
  return i < 0 ? [l, ""] : [l.slice(0, i).trim(), l.slice(i + 1).trim()];
}));

export function McpSettings() {
  const [list, setList] = useState<McpServer[] | null>(null);
  const [editing, setEditing] = useState<{ index: number; s: McpServer } | null>(null);
  const [error, setError] = useState("");
  const agents = loadProfiles();

  useEffect(() => { invoke<McpServer[]>("mcp_list").then(setList, (e) => setError(String(e))); }, []);

  const persist = async (next: McpServer[]) => {
    setError("");
    try { await invoke("mcp_save", { servers: next }); setList(next); return true; }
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
  const addTemplate = (s: McpServer) => {
    let name = s.name, n = 2;
    while (list?.some((x) => x.name === name)) name = `${s.name}-${n++}`;
    setEditing({ index: -1, s: { ...s, name } });
  };
  const toggleAgent = (s: McpServer, id: string) => {
    const all = s.agents.length === 0;
    const agentsNow = all ? [OWN_CHAT, ...agents.map((a) => a.id)] : s.agents;
    const next = agentsNow.includes(id) ? agentsNow.filter((x) => x !== id) : [...agentsNow, id];
    return { ...s, agents: next.length === agents.length + 1 ? [] : next };
  };

  if (list === null) return <p className="muted">Lädt…</p>;
  const e = editing?.s;
  return (
    <div className="settings-stack">
      <p className="muted">MCP-Server geben deinen Agenten neue Werkzeuge, zum Beispiel einen Browser, Doku oder GitHub. Ob ein Agent sie ohne Rückfrage benutzen darf, steht in seinen Rechten unter «Verbundene Apps». Zurzeit bekommt sie nur Claude Code.</p>

      <h4>Hinzufügen</h4>
      <div className="role-grid">
        {MCP_TEMPLATES.map((t) => (
          <button key={t.id} className="role-card" onClick={() => addTemplate(t.server)}>
            {t.server.kind === "http" ? <Globe size={18} aria-hidden="true" /> : <Server size={18} aria-hidden="true" />}
            <b>{t.title}</b><small className="muted">{t.description}</small>
          </button>
        ))}
        <button className="role-card" onClick={() => setEditing({ index: -1, s: emptyServer() })}>
          <Plus size={18} aria-hidden="true" /><b>Eigener Server</b><small className="muted">Befehl oder Adresse selbst eintragen.</small>
        </button>
      </div>

      {editing && e && (
        <form className="mcp-form" onSubmit={(ev) => { ev.preventDefault(); void saveEdit(); }}>
          <div className="mcp-form-head"><b>{editing.index < 0 ? "Neuer Server" : `${e.name} bearbeiten`}</b><button type="button" className="icon-btn" aria-label="Abbrechen" onClick={() => { setEditing(null); setError(""); }}><X size={15} /></button></div>
          {MCP_TEMPLATES.find((t) => t.server.command === e.command && t.server.url === e.url)?.needs && <p className="perm-note muted">Braucht: {MCP_TEMPLATES.find((t) => t.server.command === e.command && t.server.url === e.url)!.needs}</p>}
          <label className="field">Name<input value={e.name} onChange={(x) => setEditing({ ...editing, s: { ...e, name: x.target.value.toLowerCase() } })} placeholder="z. B. playwright" /></label>
          <div className="pref-row"><span>Art</span>
            <div className="segmented">
              <button type="button" className={e.kind === "stdio" ? "on" : ""} onClick={() => setEditing({ ...editing, s: { ...e, kind: "stdio" } })}>Programm</button>
              <button type="button" className={e.kind === "http" ? "on" : ""} onClick={() => setEditing({ ...editing, s: { ...e, kind: "http" } })}>Adresse (HTTP)</button>
            </div>
          </div>
          {e.kind === "stdio" ? (
            <>
              <label className="field">Befehl<input value={e.command} onChange={(x) => setEditing({ ...editing, s: { ...e, command: x.target.value } })} placeholder="z. B. npx" /></label>
              <label className="field">Argumente <small className="muted">(eins pro Zeile)</small><textarea rows={3} value={e.args.join("\n")} onChange={(x) => setEditing({ ...editing, s: { ...e, args: x.target.value.split("\n") } })} /></label>
              <label className="field">Umgebungsvariablen <small className="muted">(NAME=wert pro Zeile, bleiben auf diesem Gerät)</small><textarea rows={2} value={toLines(e.env)} onChange={(x) => setEditing({ ...editing, s: { ...e, env: fromLines(x.target.value) } })} /></label>
            </>
          ) : (
            <>
              <label className="field">Adresse<input value={e.url} onChange={(x) => setEditing({ ...editing, s: { ...e, url: x.target.value } })} placeholder="https://…" /></label>
              <label className="field">Header <small className="muted">(Name: Wert pro Zeile, z. B. Authorization: Bearer …)</small>
                <textarea rows={2} value={Object.entries(e.headers).map(([k, v]) => `${k}: ${v}`).join("\n")} onChange={(x) => setEditing({ ...editing, s: { ...e, headers: fromLines(x.target.value, ":") } })} />
              </label>
            </>
          )}
          <div className="mcp-form-foot"><button className="primary-btn with-icon"><Check size={15} aria-hidden="true" />Speichern</button></div>
        </form>
      )}
      {error && <p className="error">{error}</p>}

      <h4>Deine Server</h4>
      {list.length === 0 && <p className="muted">Noch keine. Wähl oben einen aus.</p>}
      <ul className="mcp-list">
        {list.map((s, i) => (
          <li key={s.name} className={`mcp-item ${s.enabled ? "" : "off"}`}>
            <div className="mcp-item-head">
              {s.kind === "http" ? <Globe size={16} aria-hidden="true" /> : <Server size={16} aria-hidden="true" />}
              <b>{s.name}</b>{s.oauth && <span className="chip">Anmeldung im Browser</span>}
              <code className="muted mcp-cmd">{s.kind === "http" ? s.url : [s.command, ...s.args].join(" ")}</code>
              <label className="switch" title={s.enabled ? "Ausschalten" : "Einschalten"}>
                <input type="checkbox" checked={s.enabled} onChange={() => void persist(list.map((x, j) => (j === i ? { ...x, enabled: !x.enabled } : x)))} /><span />
              </label>
              <button className="icon-btn" aria-label={`${s.name} bearbeiten`} onClick={() => setEditing({ index: i, s })}><Pencil size={14} /></button>
              <button className="icon-btn danger" aria-label={`${s.name} entfernen`} onClick={() => { if (confirm(`«${s.name}» entfernen?`)) void persist(list.filter((_, j) => j !== i)); }}><Trash2 size={14} /></button>
            </div>
            <div className="mcp-agents">
              <span className="muted">Für:</span>
              <button className={`chip ${s.agents.length === 0 ? "on" : ""}`} onClick={() => void persist(list.map((x, j) => (j === i ? { ...x, agents: [] } : x)))}>Alle</button>
              {[{ id: OWN_CHAT, name: "Dein Chat" }, ...agents].map((a) => {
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
    </div>
  );
}
