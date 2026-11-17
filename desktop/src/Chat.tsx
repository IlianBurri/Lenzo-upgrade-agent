import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { BAUPLAN_PATH } from "./bauplan";
import { ModelPicker } from "./ModelPicker";
import { ArrowUp, ChevronDown } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import { installSkills } from "./skillInstall";
import { loadProfiles, type AgentProfile } from "./agentProfiles";

export type Mode = "plan" | "acceptEdits" | "bypassPermissions";
type Agent = "claude" | "codex";
const AGENTS: [Agent, string][] = [["claude", "Claude Code"], ["codex", "Codex"]];
// Pro Agent: Ereignisname und Befehle im Rust-Teil (claude.rs, codex.rs)
const CMD: Record<Agent, { event: string; start: string; send: string; stop: string }> = {
  claude: { event: "claude", start: "chat_start", send: "chat_send", stop: "chat_stop" },
  codex: { event: "codex", start: "codex_start", send: "codex_send", stop: "codex_stop" },
};
type Item = { kind: "user" | "assistant" | "tool" | "error"; text: string; open?: boolean };

const MODES: [Mode, string][] = [
  ["plan", "Nur planen (liest, ändert nichts)"],
  ["acceptEdits", "Dateien ändern erlaubt"],
  ["bypassPermissions", "Alles erlaubt (inkl. Befehle)"],
];

const BLUEPRINT_PROMPT = "Hol den Bauplan von Lenzo mit get_blueprint und fass ihn kurz zusammen. Offene Schritte besprichst du mit mir und trägst meine Wahl mit update_blueprint ein. Bau danach nach dem Bauplan.";

const short = (v: unknown) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 200 ? s.slice(0, 200) + "…" : s;
};

/** Chat mit dem lokalen claude-Prozess. `onDone` läuft nach jeder fertigen Antwort (z. B. um offene Dateien neu zu laden). */
export function Chat({ root, onDone, locked = false, hasBauplan = false, runRequest, profileRequest }: { root: string; onDone: () => void; locked?: boolean; hasBauplan?: boolean; runRequest?: { text: string; n: number }; profileRequest?: { id: string; n: number } }) {
  const [mode, setMode] = useState<Mode>("acceptEdits");
  // Modell je Agent, leer = Standard des CLI. Wird im Speicher der App gemerkt.
  const [model, setModel] = useState(() => localStorage.getItem(`lenzo.model.${localStorage.getItem("lenzo.agent") ?? "claude"}`) ?? "");
  const [agent, setAgent] = useState<Agent>(() => (localStorage.getItem("lenzo.agent") === "codex" ? "codex" : "claude"));
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [cost, setCost] = useState(0);
  const [input, setInput] = useState("");
  // Aufklappfeld unter dem Chat-Kopf: Profil, Agent, Modell, Status und Lenzo-Verbindung
  const [panel, setPanel] = useState(false);
  // Mit lenzo.fun verbunden: Der Chat bekommt die Bauplan-Werkzeuge. null = noch unbekannt.
  const [lenzo, setLenzo] = useState<boolean | null>(null);
  const [keyInput, setKeyInput] = useState<string | null>(null);
  // Ist das gewählte CLI installiert? Ganz ohne Schlüssel, die Anmeldung liegt im CLI selbst.
  const [agentInfo, setAgentInfo] = useState<{ name: string; installed: boolean; version: string }[]>([]);
  const checkAgents = () => invoke<{ name: string; installed: boolean; version: string }[]>("agent_status").then(setAgentInfo, () => setAgentInfo([]));
  const sid = useRef<number | null>(null);
  const turnError = useRef(false);
  // Der erste Auftrag einer Sitzung verweist auf den Plan, danach nicht mehr
  const briefed = useRef(false);
  const bottom = useRef<HTMLDivElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const push = (it: Item) => setItems((p) => [...p, it]);
  const appendText = (t: string) =>
    setItems((p) => {
      const last = p[p.length - 1];
      return last?.kind === "assistant" && last.open
        ? [...p.slice(0, -1), { ...last, text: last.text + t }]
        : [...p, { kind: "assistant", text: t, open: true }];
    });
  const closeText = () => setItems((p) => p.map((i) => (i.open ? { ...i, open: false } : i)));

  const handleClaude = (line: string) => {
    let e: any;
    try { e = JSON.parse(line); } catch { return; }
    if (e.type === "stream_event" && e.event?.type === "content_block_delta" && e.event.delta?.type === "text_delta") {
      appendText(e.event.delta.text);
    } else if (e.type === "assistant") {
      closeText();
      for (const b of e.message?.content ?? []) {
        if (b.type === "tool_use") push({ kind: "tool", text: `${b.name}  ${short(b.input)}` });
      }
    } else if (e.type === "result") {
      closeText();
      setBusy(false);
      setCost((c) => c + (e.total_cost_usd ?? 0));
      if (e.is_error) push({ kind: "error", text: String(e.result ?? "Fehler") });
      onDoneRef.current();
    }
  };

  // Codex: ein Prozess pro Nachricht; `turnEnd` meldet das Ende (Rust), `ok` ist der Exit-Status
  const handleCodex = (line: string) => {
    let e: any;
    try { e = JSON.parse(line); } catch { return; }
    const item = e.item;
    if (e.type === "item.started") {
      const label =
        item?.type === "command_execution" ? `Bash  ${short(item.command)}` :
        item?.type === "file_change" ? `Edit  ${short((item.changes ?? []).map((c: any) => c.path).join(", "))}` :
        item?.type === "mcp_tool_call" ? `${item.server}.${item.tool}  ${short(item.arguments)}` :
        item?.type === "web_search" ? `WebSearch  ${short(item.query)}` : "";
      if (label) push({ kind: "tool", text: label });
    } else if (e.type === "item.completed" && item?.type === "agent_message" && item.text?.trim()) {
      push({ kind: "assistant", text: item.text });
    } else if (e.type === "turn.failed" || e.type === "error" || (e.type === "item.completed" && item?.type === "error")) {
      turnError.current = true;
      push({ kind: "error", text: String(e.error?.message ?? e.message ?? item?.message ?? "Fehler") });
    }
  };
  const codexTurnEnd = (ok: boolean) => {
    setBusy(false);
    if (!ok && !turnError.current) push({ kind: "error", text: "Codex wurde mit einem Fehler beendet. Ist Codex installiert und angemeldet (codex login)?" });
    turnError.current = false;
    onDoneRef.current();
  };

  useEffect(() => localStorage.setItem("lenzo.agent", agent), [agent]);
  useEffect(() => { void checkAgents(); }, []);
  const info = agentInfo.find((a) => a.name === agent);

  // Agent-Profil: setzt Agent und Modell, die Rolle geht mit dem ersten Auftrag der Sitzung mit
  const [profiles, setProfiles] = useState<AgentProfile[]>(() => loadProfiles());
  const [profileId, setProfileId] = useState(() => localStorage.getItem("lenzo.profile") ?? "");
  const profile = profiles.find((p) => p.id === profileId);
  const chooseProfile = (id: string) => {
    setProfileId(id);
    localStorage.setItem("lenzo.profile", id);
    // Frisch lesen: Profile können inzwischen im Agenten-Bereich geändert worden sein
    const all = loadProfiles();
    setProfiles(all);
    const p = all.find((x) => x.id === id);
    if (!p) return;
    const a: Agent = p.provider === "codex-cli" ? "codex" : "claude";
    setAgent(a);
    localStorage.setItem("lenzo.agent", a);
    setModel(p.model);
    localStorage.setItem(`lenzo.model.${a}`, p.model);
    // Skills des Agenten ins Projekt legen, damit Claude Code sie lädt
    installSkills(root, p).then((n) => { if (n) push({ kind: "tool", text: `${n} Skill(s) für «${p.name}» ins Projekt gelegt (.claude/skills)` }); },
      (err) => push({ kind: "error", text: `Skills konnten nicht geschrieben werden: ${err}` }));
  };
  // Ein Agent wurde links in der Seitenleiste angeklickt
  useEffect(() => { if (profileRequest?.id) chooseProfile(profileRequest.id); }, [profileRequest?.n]);
  useEffect(() => { invoke<boolean>("lenzo_connected").then(setLenzo, () => setLenzo(false)); }, []);

  const connect = async () => {
    try { await invoke("lenzo_connect", { key: keyInput ?? "" }); setKeyInput(null); setLenzo(true); }
    catch (err) { push({ kind: "error", text: String(err) }); }
  };
  const disconnect = async () => {
    try { await invoke("lenzo_disconnect"); setLenzo(false); } catch (err) { push({ kind: "error", text: String(err) }); }
  };

  // Neue Sitzung bei Ordner-, Agent-, Modus- oder Lenzo-Wechsel (die MCP-Konfiguration gilt ab Start).
  useEffect(() => {
    if (lenzo === null) return;
    let id = 0;
    let cancelled = false;
    const cmd = CMD[agent];
    const unlisten = listen<{ id: number; line?: string; err?: string; closed?: boolean; turnEnd?: boolean; ok?: boolean }>(cmd.event, ({ payload: p }) => {
      if (p.id !== id) return;
      if (p.line) (agent === "codex" ? handleCodex : handleClaude)(p.line);
      else if (p.turnEnd) codexTurnEnd(!!p.ok);
      else if (p.closed) { setBusy(false); sid.current = null; }
      else if (p.err) console.warn(`${agent}:`, p.err);
    });
    invoke<number>(cmd.start, { mode, model })
      .then((n) => { if (cancelled) invoke(cmd.stop, { id: n }); else { id = n; sid.current = n; } })
      .catch((err) => push({ kind: "error", text: String(err) }));
    return () => {
      cancelled = true;
      unlisten.then((f) => f());
      if (id) invoke(cmd.stop, { id });
      sid.current = null;
      turnError.current = false;
      briefed.current = false;
      setBusy(false);
    };
  }, [root, mode, lenzo, agent, model, profileId]);

  useEffect(() => bottom.current?.scrollIntoView({ block: "end" }), [items]);

  // Jobs warten in einer Schlange, wenn der Agent gerade arbeitet, und laufen nacheinander
  const [queued, setQueued] = useState<string[]>([]);
  useEffect(() => { if (runRequest?.text) setQueued((q) => [...q, runRequest.text]); }, [runRequest?.n]);
  useEffect(() => {
    if (busy || locked || queued.length === 0 || sid.current === null) return;
    const [next, ...rest] = queued;
    setQueued(rest);
    send(next);
  }, [busy, locked, queued, items]);

  const send = (preset?: string) => {
    const text = (preset ?? input).trim();
    if (!text || busy || locked || sid.current === null) return;
    if (!preset) setInput("");
    setBusy(true);
    push({ kind: "user", text });
    const brief: string[] = [];
    if (!briefed.current && profile?.role) brief.push(`Deine Rolle als «${profile.name}»: ${profile.role}`);
    if (!briefed.current && hasBauplan) brief.push(`Der Plan dieses Projekts steht in ${BAUPLAN_PATH}. Lies ihn zuerst und halte dich daran.`);
    const outgoing = brief.length ? `${brief.join("\n\n")}\n\n${text}` : text;
    briefed.current = true;
    invoke(CMD[agent].send, { id: sid.current, text: outgoing }).catch((err) => { setBusy(false); push({ kind: "error", text: String(err) }); });
  };

  const agentLabel = AGENTS.find(([a]) => a === agent)![1];
  const status = info === undefined ? "prüfe…" : info.installed ? (info.version || "bereit") : "nicht gefunden";

  return (
    <div className="chat">
      <div className="chat-head">
        <button type="button" className="agent-chip" aria-expanded={panel} onClick={() => setPanel(!panel)} title="Agent, Modell und Verbindung">
          {profile
            ? <AgentAvatar name={profile.name} size={28} />
            : <span className={`model-badge badge-${agent}`} aria-hidden="true">{agent === "codex" ? "X" : "C"}</span>}
          <span className="agent-chip-text">
            <b>{profile?.name ?? agentLabel}</b>
            <small>{model || "Standard-Modell"}{profile ? ` · ${agentLabel}` : ""}</small>
          </span>
          <span className={`status-dot ${info === undefined ? "" : info.installed ? "ok" : "bad"}`} title={status} />
          <ChevronDown size={14} aria-hidden="true" />
        </button>
        <span className="muted chat-cost">{cost > 0 ? `$${cost.toFixed(3)}` : ""}</span>
      </div>

      {panel && (
        <div className="chat-panel">
          <label className="panel-row">
            <span>Profil</span>
            <select value={profile ? profileId : ""} onFocus={() => setProfiles(loadProfiles())} onChange={(e) => chooseProfile(e.target.value)}>
              <option value="">Ohne Profil</option>
              {profiles.map((p) => {
                const api = p.provider.endsWith("-api");
                return <option key={p.id} value={p.id} disabled={api}>{p.name}{api ? " (API, folgt)" : ""}</option>;
              })}
            </select>
          </label>
          <label className="panel-row">
            <span>Agent</span>
            <select value={agent} onChange={(e) => { const a = e.target.value as Agent; setAgent(a); localStorage.setItem("lenzo.agent", a); setModel(localStorage.getItem(`lenzo.model.${a}`) ?? ""); }}>
              {AGENTS.map(([a, label]) => <option key={a} value={a}>{label}</option>)}
            </select>
          </label>
          <div className="panel-row">
            <span>Modell</span>
            <ModelPicker agent={agent} value={model} onChange={(v) => { setModel(v); localStorage.setItem(`lenzo.model.${agent}`, v); }} />
          </div>
          <div className="panel-row">
            <span>Status</span>
            <span className={`agent-state ${info?.installed ? "ok" : ""}`}>{status}</span>
            {info && !info.installed && <button onClick={() => void checkAgents()}>Erneut prüfen</button>}
          </div>
          <div className="panel-row panel-lenzo">
            <span>Lenzo</span>
            {lenzo ? <>
              <button disabled={busy || locked} onClick={() => send(BLUEPRINT_PROMPT)}>Bauplan holen</button>
              <button onClick={() => void disconnect()}>Trennen</button>
            </> : keyInput === null ? (
              <button onClick={() => setKeyInput("")}>Mit Lenzo verbinden</button>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); void connect(); }}>
                <input type="password" autoFocus value={keyInput} placeholder="Schlüssel aus Lenzo → Bauplan" onChange={(e) => setKeyInput(e.target.value)} />
                <button disabled={!keyInput.trim()}>Verbinden</button>
                <button type="button" onClick={() => setKeyInput(null)}>Abbrechen</button>
              </form>
            )}
          </div>
        </div>
      )}

      <div className="chat-log">
        {items.length === 0 && !busy && <div className="chat-empty muted">Schreib einen Auftrag. {profile ? `«${profile.name}» übernimmt.` : "Wähl oben ein Profil, wenn ein bestimmter Agent arbeiten soll."}</div>}
        {items.map((it, i) => <div key={i} className={`msg ${it.kind}`}>{it.text}</div>)}
        {queued.length > 0 && <div className="msg muted">{queued.length} Job(s) warten, bis der Agent frei ist.</div>}
        {busy && <div className="msg muted working">{profile?.name ?? agentLabel} arbeitet…</div>}
        <div ref={bottom} />
      </div>
      {locked && <p className="chat-lock muted">Erst den Plan ausfüllen, dann arbeitet der Agent am Projekt.</p>}
      <div className="chat-input">
        <textarea
          value={input}
          disabled={locked}
          placeholder={locked ? "Plan zuerst ausfüllen" : "Auftrag oder Frage zum Projekt"}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
        />
        <div className="chat-input-bar">
          <select className="mode-select" value={mode} aria-label="Modus" onChange={(e) => setMode(e.target.value as Mode)}>
            {MODES.map(([m, label]) => <option key={m} value={m}>{label}</option>)}
          </select>
          <span className="muted hint">Enter sendet · Umschalt+Enter neue Zeile</span>
          <button className="send-btn" aria-label="Senden" onClick={() => send()} disabled={busy || locked || !input.trim()}>
            <ArrowUp size={16} strokeWidth={2.2} />
          </button>
        </div>
      </div>
    </div>
  );
}
