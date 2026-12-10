// Oberfläche von «lenzo web», aufgebaut wie DeepSeek: links Seitenleiste mit «Neue Sitzung» und dem Team, in der
// Mitte der Verlauf des gewählten Agenten, unten die Eingabe. Leerer Verlauf: Begrüssung mit Eingabe in der Mitte.
// Zeigt nur, was der Server über /api/events meldet, und schickt Eingaben und Freigaben an /api/*.
// Flach wie die Desktop-App: Flächen und Haarlinien, keine Verläufe, Farbe tragen die Buddies und die Zustände.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import type { AgentView, Entry, Status } from "../../core/hub";
import "./style.css";

interface State {
  project: string; dir: string; git: boolean; sandbox: boolean; personal: string;
  agents: AgentView[]; skills: { name: string; description: string }[];
}

const STATUS: Record<Status, string> = { bereit: "bereit", arbeitet: "arbeitet", wartet: "wartet auf dich", fertig: "fertig", fehler: "Fehler" };
const SELECTED = "lenzo-web:agent";

async function post(cmd: string, body: Record<string, unknown>): Promise<{ ok?: boolean; text?: string; error?: string }> {
  try {
    const r = await fetch(`/api/${cmd}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return await r.json();
  } catch {
    return { ok: false, text: "Lenzo antwortet nicht. Läuft «lenzo web» noch?" };
  }
}

/* ---------- Icons (Strichzeichnungen, 16px) ---------- */
const ICONS: Record<string, ReactNode> = {
  plus: <path d="M12 5v14M5 12h14" />,
  send: <path d="M12 19V5M5 12l7-7 7 7" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="1.5" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  branch: <><circle cx="6" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="8" r="2" /><path d="M6 8v8M18 10c0 4-6 3-10 6" /></>,
  diff: <path d="M12 4v8M8 8h8M8 18h8" />,
  merge: <><circle cx="6" cy="18" r="2" /><circle cx="6" cy="6" r="2" /><circle cx="18" cy="14" r="2" /><path d="M6 8v8M6 8c0 4 4 6 10 6" /></>,
  tool: <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  alert: <><path d="M12 3l9.5 17h-19z" /><path d="M12 10v4M12 17h.01" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  task: <path d="M5 12l4 4L19 6" />,
};
const Icon = ({ name, size = 16 }: { name: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
);

const Mark = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="var(--accent)" /><path d="M9 7v10h7" stroke="var(--accent-ink)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

const Avatar = ({ a, size = 28 }: { a: Pick<AgentView, "name" | "color">; size?: number }) => (
  <span className="avatar" style={{ width: size, height: size, background: a.color, fontSize: size * 0.45 }}>{a.name.slice(0, 1).toUpperCase()}</span>
);

/* ---------- Ein bisschen Markdown: Absätze, Listen, Überschriften, Codeblöcke, `code`, **fett** ---------- */
function inline(text: string): ReactNode[] {
  return text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).filter(Boolean).map((p, i) => {
    if (p.length > 2 && p.startsWith("`") && p.endsWith("`")) return <code key={i}>{p.slice(1, -1)}</code>;
    if (p.length > 4 && p.startsWith("**") && p.endsWith("**")) return <strong key={i}>{p.slice(2, -2)}</strong>;
    return p;
  });
}

function Markdown({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const parts = text.split(/```[^\n]*\n?/);
  parts.forEach((part, i) => {
    if (i % 2 === 1) { out.push(<pre key={i}><code>{part.replace(/\n$/, "")}</code></pre>); return; }
    part.split(/\n{2,}/).forEach((block, j) => {
      const lines = block.split("\n").filter((l) => l.trim());
      if (!lines.length) return;
      const k = `${i}-${j}`;
      if (lines.every((l) => /^\s*([-*]|\d+\.)\s/.test(l))) {
        const ordered = /^\s*\d+\./.test(lines[0]);
        const items = lines.map((l, n) => <li key={n}>{inline(l.replace(/^\s*([-*]|\d+\.)\s/, ""))}</li>);
        out.push(ordered ? <ol key={k}>{items}</ol> : <ul key={k}>{items}</ul>);
      } else if (/^#{1,4}\s/.test(lines[0]) && lines.length === 1) {
        out.push(<h4 key={k}>{inline(lines[0].replace(/^#+\s/, ""))}</h4>);
      } else {
        out.push(<p key={k}>{lines.map((l, n) => <span key={n}>{n > 0 && <br />}{inline(l)}</span>)}</p>);
      }
    });
  });
  return <div className="md">{out}</div>;
}

/* ---------- Verlauf ---------- */
function EntryView({ e, agent }: { e: Entry; agent: AgentView }) {
  switch (e.kind) {
    case "du": return <div className="msg msg--du"><div className="bubble">{e.text}</div></div>;
    case "agent": return <div className="msg msg--agent"><Avatar a={agent} size={24} /><Markdown text={e.text} /></div>;
    case "werkzeug": return <div className="line line--tool"><Icon name="tool" size={13} /><span>{e.text}</span></div>;
    case "info": return <div className="line"><Icon name="info" size={13} /><span>{e.text}</span></div>;
    case "fehler": return <div className="line line--error"><Icon name="alert" size={13} /><span>{e.text}</span></div>;
    case "auftrag": case "ergebnis":
      return <div className="task"><Icon name="task" size={13} /><Markdown text={e.text} /></div>;
  }
}

function Approvals({ agent }: { agent: AgentView }) {
  if (!agent.approvals.length) return null;
  return (
    <div className="approvals">
      {agent.approvals.map((p) => (
        <div key={p.id} className={`approval${p.critical ? " approval--critical" : ""}`}>
          <div className="approval__head">
            <span className="approval__dot" />
            <strong>{p.title}</strong>
            {p.critical && <span className="tag tag--critical">wichtig</span>}
          </div>
          {p.detail && <pre className="approval__detail">{p.detail}</pre>}
          <div className="approval__actions">
            <button className="btn btn--primary" onClick={() => post("approve", { id: agent.id, approval: p.id, allow: true })}>Erlauben</button>
            {!p.once && !p.critical && <button className="btn" onClick={() => post("approve", { id: agent.id, approval: p.id, allow: true, always: true })}>Für diese Sitzung immer</button>}
            <button className="btn btn--quiet" onClick={() => post("approve", { id: agent.id, approval: p.id, allow: false })}>Ablehnen</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function Composer({ agent, skills, big }: { agent: AgentView; skills: State["skills"]; big?: boolean }) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const busy = agent.status === "arbeitet" || agent.status === "wartet";
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [text]);
  useEffect(() => { ref.current?.focus(); }, [agent.id]);
  const submit = () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    void post("send", { id: agent.id, text: t });
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
  };
  return (
    <div className={`composer${big ? " composer--big" : ""}`}>
      <textarea ref={ref} rows={big ? 3 : 1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey}
        placeholder={busy ? `${agent.name} arbeitet. Deine Nachricht wartet, bis er fertig ist.` : `Nachricht an ${agent.name}`} aria-label={`Nachricht an ${agent.name}`} />
      <div className="composer__bar">
        <span className="chip"><Avatar a={agent} size={16} />{agent.name}</span>
        <span className="chip chip--muted">{agent.provider}{agent.model ? ` · ${agent.model}` : ""}</span>
        {big && skills.slice(0, 3).map((s) => (
          <button key={s.name} className="chip chip--btn" title={s.description} onClick={() => { setText(`/${s.name} `); ref.current?.focus(); }}>/{s.name}</button>
        ))}
        <span className="spacer" />
        {busy && <button className="round round--quiet" onClick={() => post("stop", { id: agent.id })} aria-label="Anhalten" title="Anhalten"><Icon name="stop" /></button>}
        <button className="round" onClick={submit} disabled={!text.trim()} aria-label="Senden" title="Senden (Enter)"><Icon name="send" /></button>
      </div>
    </div>
  );
}

function Chat({ agent, state }: { agent: AgentView; state: State }) {
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setNote(null), [agent.id]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [agent.entries, agent.approvals]);
  const onScroll = () => {
    const el = scroller.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };
  const run = async (cmd: string) => {
    const r = await post(cmd, { id: agent.id });
    setNote({ ok: r.ok !== false, text: r.text ?? r.error ?? "" });
  };
  const empty = !agent.entries.length;

  if (empty) {
    return (
      <div className="welcome">
        <Avatar a={agent} size={44} />
        <h1>Woran arbeitest du heute?</h1>
        <p className="muted">{agent.name}{agent.title ? `, ${agent.title}` : ""} · {state.project}</p>
        <Composer agent={agent} skills={state.skills} big />
      </div>
    );
  }

  return (
    <div className="chat">
      <header className="chat__head">
        <Avatar a={agent} size={26} />
        <div className="chat__title">
          <strong>{agent.name}</strong>
          <span className="muted">{agent.title || agent.provider} · <span className={`status status--${agent.status}`}>{STATUS[agent.status]}</span></span>
        </div>
        <span className="spacer" />
        {agent.context !== null && (
          <span className={`chip chip--muted${agent.context >= 80 ? " chip--warn" : ""}`} title="Wie voll das Gedächtnis dieser Sitzung ist. Je voller, desto schlechter denkt der Agent.">
            Kontext {agent.context} %
          </span>
        )}
        {agent.context !== null && agent.context >= 50 && agent.status !== "arbeitet" && (
          <button className="btn btn--small" title="Fasst den Stand zusammen und startet frisch" onClick={() => run("compact")}>Aufräumen</button>
        )}
        {agent.branch && <span className="chip chip--muted" title="Eigener Worktree"><Icon name="branch" size={13} />{agent.branch}</span>}
        {state.git && agent.id !== "agent" && <>
          <button className="btn btn--small" onClick={() => run("diff")}><Icon name="diff" size={14} />Änderungen</button>
          <button className="btn btn--small" title="Lässt die Tests des Projekts in seiner Kopie laufen (fragt vorher)" onClick={() => run("verify")}><Icon name="task" size={14} />Prüfen</button>
          <button className="btn btn--small" onClick={() => run("takeover")}><Icon name="merge" size={14} />Übernehmen</button>
        </>}
      </header>
      {note?.text && <div className={`note${note.ok ? "" : " note--error"}`}><pre>{note.text}</pre><button className="btn btn--quiet btn--small" onClick={() => setNote(null)}>Schliessen</button></div>}
      <div className="chat__scroll" ref={scroller} onScroll={onScroll}>
        <div className="chat__col">
          {agent.entries.map((e, i) => <EntryView key={i} e={e} agent={agent} />)}
          {agent.status === "arbeitet" && <div className="working"><span /><span /><span /></div>}
        </div>
      </div>
      <div className="chat__foot">
        <div className="chat__col">
          <Approvals agent={agent} />
          <Composer agent={agent} skills={state.skills} />
        </div>
      </div>
    </div>
  );
}

function Sidebar({ state, selected, onSelect, open }: { state: State; selected: string; onSelect: (id: string) => void; open: boolean }) {
  const agent = state.agents.find((a) => a.id === selected);
  const fresh = () => {
    if (!agent?.entries.length) return;
    if (agent.status === "arbeitet" && !confirm(`${agent.name} arbeitet noch. Trotzdem neu anfangen?`)) return;
    void post("reset", { id: selected });
  };
  return (
    <aside className={`side${open ? " side--open" : ""}`}>
      <div className="side__brand"><Mark /><span>Lenzo</span></div>
      <button className="side__new" onClick={fresh}><Icon name="plus" />Neue Sitzung</button>
      <div className="side__label">Team in {state.project}</div>
      <nav className="side__list">
        {state.agents.map((a) => (
          <button key={a.id} className={`side__row${a.id === selected ? " on" : ""}`} onClick={() => onSelect(a.id)}>
            <Avatar a={a} size={26} />
            <span className="side__text">
              <span className="side__name">{a.name}{a.approvals.length > 0 && <span className="badge">{a.approvals.length}</span>}</span>
              <span className="side__sub">{a.started && a.last ? a.last : a.title || a.provider}</span>
            </span>
            <span className={`dot dot--${a.status}`} title={STATUS[a.status]} />
          </button>
        ))}
      </nav>
      <div className="side__foot">
        <span className="side__dir" title={state.dir}>{state.dir}</span>
        <span className="side__local"><Icon name="lock" size={12} />Nur auf diesem Rechner</span>
        {state.sandbox && <span className="side__local"><Icon name="lock" size={12} />Agenten im Container</span>}
      </div>
    </aside>
  );
}

function App() {
  const [state, setState] = useState<State | null>(null);
  const [lost, setLost] = useState(false);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string>(() => { try { return localStorage.getItem(SELECTED) ?? ""; } catch { return ""; } });

  useEffect(() => {
    const es = new EventSource("/api/events");
    es.onmessage = (m) => { setState(JSON.parse(m.data)); setLost(false); };
    es.onerror = () => setLost(true);
    return () => es.close();
  }, []);

  const waiting = state?.agents.filter((a) => a.approvals.length).length ?? 0;
  useEffect(() => { document.title = waiting ? `(${waiting}) Lenzo` : state ? `Lenzo · ${state.project}` : "Lenzo"; }, [waiting, state?.project]);

  if (!state) return <div className="boot">{lost ? "Lenzo antwortet nicht. Läuft «lenzo web» noch?" : "Lenzo startet …"}</div>;
  const agent = state.agents.find((a) => a.id === selected) ?? state.agents.find((a) => a.id === state.personal) ?? state.agents[0];
  const select = (id: string) => {
    setSelected(id);
    setOpen(false);
    try { localStorage.setItem(SELECTED, id); } catch { /* privat */ }
  };

  return (
    <div className="app">
      <Sidebar state={state} selected={agent.id} onSelect={select} open={open} />
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <main className="main">
        <button className="menu-btn" onClick={() => setOpen(true)} aria-label="Team zeigen"><Icon name="menu" /></button>
        {lost && <div className="lost">Verbindung zu Lenzo unterbrochen, versuche es erneut …</div>}
        <Chat key={agent.id} agent={agent} state={state} />
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
