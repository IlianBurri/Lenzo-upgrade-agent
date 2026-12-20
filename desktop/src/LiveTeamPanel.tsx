// Live-Team eines Projekts: Verbindung zum Relay (useLiveTeam) und das Fenster dazu (LiveTeamPanel).
// Schlüssel liegen im Schlüsselbund (team_secret_*), im Speicher der App steht nur, welcher Raum zu welchem Projekt gehört.
import { useEffect, useReducer, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Copy, Link2, LogOut, RefreshCw, UserPlus, Users, X } from "lucide-react";
import { LiveTeam, createTeam, inviteLink, isMember, isOwner, joinState, parseInvite, type TeamEvent, type TeamMessage, type TeamState } from "./liveTeam";
import { loadUser } from "./teammate";
import { t as tr } from "./i18n";

const roomKey = (root: string) => `lenzo.live:${root}`;
export const DEFAULT_RELAY = "ws://localhost:8787";
const loadRelay = () => { try { return localStorage.getItem("lenzo.relay") || DEFAULT_RELAY; } catch { return DEFAULT_RELAY; } };

export type LiveStatus = "aus" | "verbinde" | "verbunden" | "getrennt";

/** `onMessage`: Team-Nachrichten, die nicht zur Mitgliederverwaltung gehören (Agenten, Chats, Änderungen) */
export function useLiveTeam(root: string, onMessage?: (msg: TeamMessage) => void) {
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  const [team, setTeam] = useState<LiveTeam | null>(null);
  const [status, setStatus] = useState<LiveStatus>("aus");
  const [note, setNote] = useState("");
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const ws = useRef<WebSocket | null>(null);
  const stopped = useRef(false);

  const stop = () => {
    stopped.current = true;
    ws.current?.close();
    ws.current = null;
    setTeam(null);
    setStatus("aus");
  };
  const forget = async (room: string) => {
    stop();
    try { localStorage.removeItem(roomKey(root)); } catch { /* egal */ }
    await invoke("team_secret_delete", { room }).catch(() => {});
  };

  const start = (state: TeamState) => {
    stopped.current = false;
    let t!: LiveTeam;
    const save = (s: TeamState) => { void invoke("team_secret_save", { room: s.room, value: JSON.stringify(s) }).catch((e) => setNote(String(e))); };
    const onEvent = (e: TeamEvent) => {
      if (e.type === "welcomed") setNote(tr("Du bist jetzt im Team «{name}».", { name: t.state.name }));
      if (e.type === "rejected") { setNote("Der Beitritt wurde abgelehnt."); void forget(t.state.room); return; }
      if (e.type === "removed") { setNote("Du wurdest aus dem Team entfernt."); void forget(t.state.room); return; }
      if (e.type === "message") onMessageRef.current?.(e.msg);
      bump();
    };
    t = new LiveTeam(state, (text) => { if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(text); }, save, onEvent);
    setTeam(t);
    save(state);
    try { localStorage.setItem(roomKey(root), state.room); } catch { /* egal */ }
    const connect = () => {
      if (stopped.current) return;
      setStatus("verbinde");
      const sock = new WebSocket(`${state.relay.replace(/\/+$/, "")}/r/${state.room}`);
      ws.current = sock;
      sock.onopen = () => { setStatus("verbunden"); void t.connected(); };
      sock.onmessage = (m) => { void t.receive(String(m.data)).then(bump); };
      sock.onclose = () => {
        if (ws.current !== sock) return;
        setStatus("getrennt");
        setTimeout(connect, 3000);
      };
    };
    connect();
  };

  // Beim Öffnen des Projekts: vorhandenes Team laden und verbinden
  useEffect(() => {
    let room: string | null = null;
    try { room = localStorage.getItem(roomKey(root)); } catch { /* egal */ }
    if (room) {
      invoke<string | null>("team_secret_get", { room }).then((v) => { if (v) start(JSON.parse(v)); }, (e) => setNote(String(e)));
    }
    // Alle 20 Sekunden «bin da», damit die anderen sehen, wer online ist
    const tick = setInterval(() => { if (ws.current?.readyState === WebSocket.OPEN) void teamRef.current?.tick(); bump(); }, 20_000);
    return () => { clearInterval(tick); stop(); };
  }, [root]);
  const teamRef = useRef(team);
  teamRef.current = team;

  const myName = () => loadUser().name.trim() || "Ich";
  return {
    team, status, note, setNote, refresh: bump,
    /** Verschlüsselt an alle im Team (nur wenn verbunden und Mitglied) */
    post: (msg: TeamMessage) => {
      const t = teamRef.current;
      return t && isMember(t.state) && ws.current?.readyState === WebSocket.OPEN ? t.post(msg).catch(() => {}) : Promise.resolve();
    },
    create: async (name: string, relay: string) => {
      try { localStorage.setItem("lenzo.relay", relay); } catch { /* egal */ }
      start(await createTeam(name, myName(), relay));
    },
    join: async (link: string) => {
      const inv = parseInvite(link);
      if (!inv) throw new Error("Das ist kein gültiger Einladungslink (er beginnt mit lenzo://team).");
      start(await joinState(inv, myName()));
    },
    leave: async () => { if (team) { await team.leave().catch(() => {}); await forget(team.state.room); setNote(""); } },
  };
}
export type LiveTeamHandle = ReturnType<typeof useLiveTeam>;

/** Knopf im Projektkopf: wie viele online sind, Punkt bei offenen Anfragen */
export function LiveTeamButton({ live, onClick }: { live: LiveTeamHandle; onClick: () => void }) {
  const t = live.team;
  const online = t && isMember(t.state) ? t.state.members.filter((m) => t.online(m.id)).length : 0;
  return (
    <button className={`icon-btn live-btn ${t ? "on" : ""}`} onClick={onClick} title={t ? tr("Live-Team «{name}»", { name: t.state.name }) : tr("Live-Team: gemeinsam am Projekt arbeiten")} aria-label={tr("Live-Team")}>
      <Users size={16} aria-hidden="true" />
      {t && isMember(t.state) && <span className="live-count">{online}</span>}
      {!!t?.requests.size && <span className="live-dot" aria-label="Beitrittsanfrage" />}
    </button>
  );
}

export function LiveTeamPanel({ live, projectName, onClose }: { live: LiveTeamHandle; projectName: string; onClose: () => void }) {
  const t = live.team;
  const [name, setName] = useState(projectName);
  const [relay, setRelay] = useState(loadRelay);
  const [link, setLink] = useState("");
  const [invite, setInvite] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (t && isOwner(t.state)) void inviteLink(t.state).then(setInvite); }, [t, t?.state.inviteSecret]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  const run = (f: () => Promise<unknown> | unknown) => { setError(""); Promise.resolve().then(f).catch((e) => setError(String(e instanceof Error ? e.message : e))); };

  return (
    <div className="agent-layer open live-layer">
      <div className="agent-backdrop" onClick={onClose} />
      <section className="agent-window live-panel" role="dialog" aria-modal="true" aria-label={tr("Live-Team")}>
        <header className="live-head">
          <Users size={18} aria-hidden="true" />
          <b>{t ? t.state.name : "Live-Team"}</b>
          {t && <span className={`live-status st-${live.status}`}>{live.status === "verbunden" ? "Verbunden" : live.status === "verbinde" ? "Verbinde…" : live.status === "getrennt" ? "Getrennt, verbinde neu…" : ""}</span>}
          <span className="spacer" />
          <button className="icon-btn" title={tr("Schliessen (Esc)")} aria-label={tr("Schliessen")} onClick={onClose}><X size={16} /></button>
        </header>
        <div className="live-body">
          {live.note && <p className="ok-msg">{live.note}</p>}

          {!t && (
            <>
              <p className="muted">{tr("Arbeitet zu mehreren an diesem Projekt: ihr seht die Agenten der anderen, ihre Änderungen und Chats live. Alles ist Ende-zu-Ende verschlüsselt.")}</p>
              <div className="live-cards">
                <form className="live-card" onSubmit={(e) => { e.preventDefault(); run(() => live.create(name.trim() || projectName, relay.trim())); }}>
                  <b><Users size={15} aria-hidden="true" /> {tr("Team gründen")}</b>
                  <label className="field">Name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
                  <details>
                    <summary className="muted">Relay-Adresse</summary>
                    <input value={relay} onChange={(e) => setRelay(e.target.value)} aria-label="Relay-Adresse" spellCheck={false} />
                    <small className="muted">{tr("Leitet nur verschlüsselte Nachrichten weiter. Zum Testen lokal: {relay}", { relay: DEFAULT_RELAY })}</small>
                  </details>
                  <button className="primary-btn">Gründen</button>
                </form>
                <form className="live-card" onSubmit={(e) => { e.preventDefault(); run(() => live.join(link)); }}>
                  <b><Link2 size={15} aria-hidden="true" /> {tr("Mit Link beitreten")}</b>
                  <textarea rows={3} value={link} placeholder="lenzo://team?…" onChange={(e) => setLink(e.target.value)} aria-label={tr("Einladungslink")} spellCheck={false} />
                  <button className="primary-btn" disabled={!link.trim()}>Beitreten</button>
                </form>
              </div>
            </>
          )}

          {t && !isMember(t.state) && (
            <div className="live-wait">
              <span className="dots" aria-hidden="true"><i /><i /><i /></span>
              <p>{tr("Anfrage an «{name}» gesendet. Sobald der Gründer bestätigt, bist du drin.", { name: t.state.name })}</p>
              <button onClick={() => run(live.leave)}>Abbrechen</button>
            </div>
          )}

          {t && isMember(t.state) && (
            <>
              {[...t.requests.values()].map((r) => (
                <div key={r.id} className="live-request" role="alert">
                  <UserPlus size={16} aria-hidden="true" />
                  <span><b>{r.name}</b> {tr("möchte beitreten")}</span>
                  <span className="spacer" />
                  <button className="primary-btn with-icon" onClick={() => run(() => t.approve(r.id))}><Check size={14} aria-hidden="true" />Annehmen</button>
                  <button onClick={() => run(() => t.reject(r.id))}>Ablehnen</button>
                </div>
              ))}

              {isOwner(t.state) && (
                <div className="live-invite">
                  <span className="field-label">{tr("Einladungslink")}</span>
                  <div className="live-invite-row">
                    <input readOnly value={invite} aria-label={tr("Einladungslink")} onFocus={(e) => e.target.select()} />
                    <button className="with-icon" onClick={() => void navigator.clipboard.writeText(invite).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
                      {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{copied ? "Kopiert" : "Kopieren"}
                    </button>
                    <button className="icon-btn" title={tr("Neuer Link (der alte gilt nicht mehr)")} aria-label={tr("Neuer Link")} onClick={() => { t.newLink(); live.refresh(); }}><RefreshCw size={14} /></button>
                  </div>
                  <small className="muted">{tr("Schick den Link an dein Team. Jeden Beitritt bestätigst du hier.")}</small>
                </div>
              )}

              <span className="field-label">Mitglieder</span>
              <ul className="live-members">
                {t.state.members.map((m) => (
                  <li key={m.id}>
                    <span className="live-avatar" aria-hidden="true">{m.name.slice(0, 1).toUpperCase()}</span>
                    <span className="live-name"><b>{m.name}</b><small className="muted">{m.id === t.state.ownerId ? "Gründer" : "Mitglied"}{m.id === t.state.me.id ? " · du" : ""}</small></span>
                    <span className={`live-online ${t.online(m.id) ? "on" : ""}`}>{t.online(m.id) ? "online" : "offline"}</span>
                    {isOwner(t.state) && m.id !== t.state.me.id && (
                      <button className="icon-btn" title={`${m.name} entfernen`} aria-label={`${m.name} entfernen`} onClick={() => run(() => t.remove(m.id))}><X size={14} /></button>
                    )}
                  </li>
                ))}
              </ul>
              <div className="live-foot">
                <button className="danger with-icon" onClick={() => run(live.leave)}><LogOut size={14} aria-hidden="true" />{isOwner(t.state) ? tr("Team auf diesem Rechner beenden") : tr("Team verlassen")}</button>
              </div>
            </>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      </section>
    </div>
  );
}
