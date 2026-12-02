// Agent-Chat in Lenzo IDE (rechte Seitenleiste und breite Agentenansicht). Die Sitzungen laufen in der Erweiterung
// (src/chat.ts), eine pro Buddy; hier ist nur die Oberfläche. Oben wählt man, mit wem man spricht.
// Farben aus dem Theme von VS Code (--vscode-*), flach, ohne Leuchten.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import DOMPurify from "dompurify";
import { marked } from "marked";
import type { FromView, SeatInfo, ToView } from "../src/chat";
import { STRINGS, langOf } from "../src/i18n";
import { MODELS, PROVIDERS, modelLabel, type Provider } from "../src/models";
import { ProviderLogo } from "./providerLogo";
import "./chat.css";

declare function acquireVsCodeApi(): { postMessage(m: FromView): void };
const vscode = acquireVsCodeApi();
const t = STRINGS[langOf(document.documentElement.lang)];

type Item =
  | { kind: "user"; text: string }
  | { kind: "task"; from: string; text: string }
  | { kind: "assistant"; text: string; open: boolean }
  | { kind: "tool"; name: string; detail: string }
  | { kind: "note"; text: string; tone: "muted" | "error" }
  | { kind: "delegated"; to: string; task: string }
  | { kind: "result"; from: string; ok: boolean }
  | { kind: "login" }
  | { kind: "proof"; id: string; files: number; running: boolean; results: { label: string; ok: boolean; ms: number; tail: string }[]; pending: string[]; undone?: number }
  | { kind: "approval"; id: string; title: string; detail: string; critical: boolean };

// Aufträge deines Buddys stehen als Block in seiner Antwort; im Chat zeigt Lenzo sie als Karte statt als Code
const BLOCK = /```lenzo-auftrag[\s\S]*?(```|$)/g;
const md = (text: string) => DOMPurify.sanitize(marked.parse(text.replace(BLOCK, "").trim(), { async: false, gfm: true, breaks: true }) as string);

type SeatMsg = Extract<ToView, { seat: string }>;

function reduce(items: Item[], m: SeatMsg): Item[] {
  const close = (list: Item[]) => list.map((x) => (x.kind === "assistant" && x.open ? { ...x, open: false } : x));
  switch (m.type) {
    case "user": return [...close(items), { kind: "user", text: m.text }];
    case "task": return [...close(items), { kind: "task", from: m.from, text: m.text }];
    case "text": {
      const last = items[items.length - 1];
      return last?.kind === "assistant" && last.open ? [...items.slice(0, -1), { ...last, text: last.text + m.text }] : [...items, { kind: "assistant", text: m.text, open: true }];
    }
    case "tool": return [...close(items), { kind: "tool", name: m.name, detail: m.detail }];
    case "approval": return [...close(items), { kind: "approval", id: m.id, title: m.title, detail: m.detail, critical: m.critical }];
    case "approvalGone": return items.filter((x) => !(x.kind === "approval" && x.id === m.id));
    case "denied": return [...close(items), { kind: "note", text: m.text, tone: "muted" }];
    case "error": return [...close(items), { kind: "note", text: m.text, tone: "error" }];
    case "delegated": return [...close(items), { kind: "delegated", to: m.to, task: m.task }];
    case "result": return [...close(items), { kind: "result", from: m.from, ok: m.ok }];
    case "login": return [...close(items).filter((x) => x.kind !== "login"), { kind: "login" }];
    // Beweis kommt mehrmals (läuft, fertig): dieselbe Karte an ihrem Platz aktualisieren
    case "proof": {
      const item = { kind: "proof" as const, id: m.id, files: m.files, running: m.running, results: m.results, pending: m.pending };
      return items.some((x) => x.kind === "proof" && x.id === m.id) ? items.map((x) => (x.kind === "proof" && x.id === m.id ? item : x)) : [...close(items), item];
    }
    case "undone": return items.map((x) => (x.kind === "proof" && x.id === m.id ? { ...x, undone: m.files } : x));
    case "done": return [...close(items), ...(m.cost > 0 ? [{ kind: "note" as const, text: t.done(m.cost.toFixed(3)), tone: "muted" as const }] : [])];
    default: return items;
  }
}

const initial = (name: string) => (name.trim()[0] ?? "?").toUpperCase();

function Avatar({ seat, size = 18 }: { seat: Pick<SeatInfo, "name" | "color">; size?: number }) {
  if (!seat.color) return <span className="avatar plain" style={{ width: size, height: size }} aria-hidden="true">A</span>;
  return <span className="avatar" style={{ width: size, height: size, background: seat.color, fontSize: Math.round(size * 0.55) }} aria-hidden="true">{initial(seat.name)}</span>;
}

function Proof({ it }: { it: Extract<Item, { kind: "proof" }> }) {
  const failed = it.results.some((r) => !r.ok);
  const none = !it.running && it.results.length === 0;
  const state = it.running ? "" : none ? "none" : failed ? "bad" : "good";
  return (
    <div className={`proof ${state}`}>
      <div className="proof-title">{t.proofTitle(it.files)}</div>
      {it.results.map((r) => (
        <details key={r.label} className={`proof-check ${r.ok ? "ok" : "bad"}`} open={!r.ok}>
          <summary><span aria-hidden="true">{r.ok ? "✓" : "✗"}</span> {r.label} <small>{(r.ms / 1000).toFixed(1)} s</small></summary>
          {r.tail && <pre>{r.tail}</pre>}
        </details>
      ))}
      {it.pending.map((label, i) => <div key={label} className="proof-check wait">{label} <small>{i === 0 && it.running ? t.proofRunning : ""}</small></div>)}
      {!it.running && <p className="proof-verdict">{none ? t.proofNone : failed ? t.proofFailed : t.proofOk}</p>}
      {it.undone !== undefined ? <p className="proof-verdict">{t.undone(it.undone)}</p> : (
        <div className="approval-actions">
          {failed && !it.running && <button className="primary" onClick={() => vscode.postMessage({ type: "fix", id: it.id })}>{t.fix}</button>}
          <button onClick={() => vscode.postMessage({ type: "undo", id: it.id })}>{t.undo}</button>
        </div>
      )}
    </div>
  );
}

function Approval({ it }: { it: Extract<Item, { kind: "approval" }> }) {
  return (
    <div className={`approval${it.critical ? " critical" : ""}`}>
      <div className="approval-title">{it.title}</div>
      {it.detail && <pre className="approval-detail">{it.detail}</pre>}
      <div className="approval-actions">
        <button className="primary" onClick={() => vscode.postMessage({ type: "approve", id: it.id, allow: true })}>{t.allow}</button>
        {!it.critical && <button onClick={() => vscode.postMessage({ type: "approve", id: it.id, allow: true, always: true })}>{t.allowSession}</button>}
        <button onClick={() => vscode.postMessage({ type: "approve", id: it.id, allow: false })}>{t.deny}</button>
      </div>
    </div>
  );
}

const label = (s: SeatInfo) => (s.id === "agent" ? t.plainAgent : s.name);

function Picker({ seats, active }: { seats: SeatInfo[]; active: SeatInfo | undefined }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("mousedown", off);
    addEventListener("keydown", esc);
    return () => { removeEventListener("mousedown", off); removeEventListener("keydown", esc); };
  }, [open]);
  if (!active) return null;
  const choose = (id: string) => { vscode.postMessage({ type: "select", seat: id }); setOpen(false); };
  const others = seats.some((s) => s.id !== active.id && (s.asking || s.busy));
  return (
    <div className="picker" ref={box}>
      <button className="picker-btn" aria-haspopup="menu" aria-expanded={open} title={t.pick} onClick={() => setOpen((v) => !v)}>
        <Avatar seat={active} />
        <span className="picker-name">{label(active)}</span>
        {others && <span className="dot" aria-hidden="true" />}
        <span className="chev" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="picker-menu" role="menu" aria-label={t.pick}>
          {seats.map((s) => (
            <button key={s.id} role="menuitemradio" aria-checked={s.id === active.id} className={`picker-item${s.id === active.id ? " on" : ""}`} onClick={() => choose(s.id)}>
              <Avatar seat={s} />
              <span className="who">
                <b>{label(s)}</b>
                <small>{s.id === "agent" ? t.plainHint : s.personal ? t.yourBuddy : s.title}</small>
              </span>
              {s.asking ? <span className="state asking">{t.asking}</span> : s.busy ? <span className="state">{t.working}</span> : null}
            </button>
          ))}
          <button role="menuitem" className="picker-item add" onClick={() => { vscode.postMessage({ type: "newBuddy" }); setOpen(false); }}>{t.newBuddy}</button>
        </div>
      )}
    </div>
  );
}

/** Modell und Anbieter für das laufende Gespräch, unten in der Eingabe (wie in Cursor) */
function ModelPicker({ seat, disabled }: { seat: SeatInfo | undefined; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("mousedown", off);
    addEventListener("keydown", esc);
    return () => { removeEventListener("mousedown", off); removeEventListener("keydown", esc); };
  }, [open]);
  if (!seat) return <small className="model-status">{t.status}</small>;
  const name = (p: Provider, m: string) => modelLabel(p, m, t.modelDefault);
  const current = `${PROVIDERS.find((p) => p.id === seat.provider)?.label} · ${name(seat.provider, seat.model)}`;
  // Ein eigenes Modell des Buddys (nicht in der Liste) bleibt wählbar
  const options = (p: Provider) => (p === seat.provider && seat.model && !MODELS[p].some((x) => x.id === seat.model) ? [...MODELS[p], { id: seat.model, label: seat.model }] : MODELS[p]);
  const choose = (provider: Provider, model: string) => { vscode.postMessage({ type: "model", provider, model }); setOpen(false); };
  return (
    <div className="model-picker" ref={box}>
      <button className="model-btn" disabled={disabled} aria-haspopup="menu" aria-expanded={open} title={`${t.modelPick} · ${t.status}`} onClick={() => setOpen((v) => !v)}>
        <ProviderLogo provider={seat.provider} /> <span className="model-name">{current}</span> <span className="chev" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="picker-menu model-menu" role="menu" aria-label={t.modelPick}>
          {PROVIDERS.map((p) => (
            <div key={p.id} role="group" aria-label={p.label}>
              <div className="menu-group"><ProviderLogo provider={p.id} size={12} /> {p.label}</div>
              {options(p.id).map((m) => {
                const on = seat.provider === p.id && seat.model === m.id;
                return (
                  <button key={m.id || "default"} role="menuitemradio" aria-checked={on} className={`picker-item${on ? " on" : ""}`} onClick={() => choose(p.id, m.id)}>
                    <ProviderLogo provider={p.id} /><span className="who"><b>{name(p.id, m.id)}</b></span>
                  </button>
                );
              })}
            </div>
          ))}
          <div className="menu-hint">{t.modelOther}</div>
        </div>
      )}
    </div>
  );
}

function App() {
  const [bySeat, setBySeat] = useState<Record<string, Item[]>>({});
  const [seats, setSeats] = useState<SeatInfo[]>([]);
  const [activeId, setActiveId] = useState("agent");
  const [folder, setFolder] = useState<string | null>(null);
  const [trusted, setTrusted] = useState(true);
  const [input, setInput] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const on = (e: MessageEvent<ToView>) => {
      const m = e.data;
      if (m.type === "reset") { setFolder(m.folder); setTrusted(m.trusted); return; }
      if (m.type === "seats") { setSeats(m.seats); setActiveId(m.active); return; }
      if (m.type === "clear") { setBySeat((all) => ({ ...all, [m.seat]: [] })); return; }
      setBySeat((all) => ({ ...all, [m.seat]: reduce(all[m.seat] ?? [], m) }));
    };
    addEventListener("message", on);
    vscode.postMessage({ type: "ready" });
    return () => removeEventListener("message", on);
  }, []);

  const active = seats.find((s) => s.id === activeId);
  const items = bySeat[activeId] ?? [];
  const busy = !!active?.busy;
  const isBuddy = !!active && active.id !== "agent";
  // Freigaben anderer Buddies, damit nichts unbemerkt wartet
  const elsewhere = seats.filter((s) => s.id !== activeId && s.asking)
    .flatMap((s) => (bySeat[s.id] ?? []).filter((x): x is Extract<Item, { kind: "approval" }> => x.kind === "approval").map((x) => ({ seat: s, it: x })));

  // Unten bleiben, solange man nicht selbst nach oben gescrollt hat
  useLayoutEffect(() => { if (stick.current && log.current) log.current.scrollTop = log.current.scrollHeight; }, [items, busy, activeId]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [input]);

  const send = () => {
    const text = input.trim();
    if (!text || busy) return;
    stick.current = true;
    vscode.postMessage({ type: "send", text });
    setInput("");
  };
  const name = folder ? folder.split(/[\\/]/).filter(Boolean).pop() : null;

  return (
    <div className="chat">
      <header className="chat-head">
        <Picker seats={seats} active={active} />
        <span className="chat-title">{name ?? ""}</span>
        <button className="ghost" title={t.newChatHint} onClick={() => vscode.postMessage({ type: "new" })}>{t.newChat}</button>
      </header>
      {elsewhere.length > 0 && (
        <div className="elsewhere">
          {elsewhere.map(({ seat, it }) => (
            <div key={it.id} className="elsewhere-item">
              <div className="line-head">
                <Avatar seat={seat} size={16} /> <b>{t.askingFrom(seat.name)}</b>
                <button className="link" onClick={() => vscode.postMessage({ type: "select", seat: seat.id })}>{t.show}</button>
              </div>
              <Approval it={it} />
            </div>
          ))}
        </div>
      )}
      <div className="chat-log" ref={log}
        onClick={(e) => { const a = (e.target as HTMLElement).closest("a"); if (!a) return; e.preventDefault(); if (/^https?:\/\//.test(a.href)) vscode.postMessage({ type: "open", url: a.href }); }}
        onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {items.length === 0 && (
          <div className="empty">
            {isBuddy && <Avatar seat={active!} size={32} />}
            <b>{t.emptyTitle}</b>
            <p>{!folder ? t.emptyNoFolder : isBuddy ? t.emptyBuddy(active!.name, active!.personal ? t.yourBuddy : active!.title) : t.emptyFolder(name ?? "")}</p>
            {folder && !trusted && <p>{t.untrusted} <button className="primary" onClick={() => vscode.postMessage({ type: "trust" })}>{t.trust}</button></p>}
          </div>
        )}
        {items.map((it, i) => {
          switch (it.kind) {
            case "user": return <div key={i} className="msg user">{it.text}</div>;
            case "task": return <div key={i} className="msg user"><small className="msg-from">{t.taskFrom(it.from)}</small>{it.text}</div>;
            case "assistant": { const html = md(it.text); return html ? <div key={i} className="msg assistant md" dangerouslySetInnerHTML={{ __html: html }} /> : null; }
            case "tool": return <div key={i} className="tool" title={it.detail}><b>{it.name}</b> <span>{it.detail}</span></div>;
            case "note": return <div key={i} className={`note ${it.tone}`}>{it.text}</div>;
            case "delegated": {
              const to = seats.find((s) => s.name === it.to);
              return (
                <div key={i} className="handoff">
                  <div className="line-head">
                    {to && <Avatar seat={to} size={16} />} <b>{t.delegated(it.to)}</b>
                    {to && <button className="link" onClick={() => vscode.postMessage({ type: "select", seat: to.id })}>{t.show}</button>}
                  </div>
                  <p>{it.task}</p>
                </div>
              );
            }
            case "result": return <div key={i} className={`note ${it.ok ? "muted" : "error"}`}>{it.ok ? t.resultFrom(it.from) : t.cancelledFrom(it.from)}</div>;
            case "approval": return <Approval key={it.id} it={it} />;
            case "proof": return <Proof key={it.id} it={it} />;
            case "login": return (
              <div key={i} className="approval">
                <div className="approval-title">{t.connectNeeded}</div>
                <div className="approval-actions"><button className="primary" onClick={() => vscode.postMessage({ type: "connect" })}>{t.connect}</button></div>
              </div>
            );
          }
        })}
        {busy && !items.some((x) => x.kind === "approval") && <div className="working">{t.working}</div>}
      </div>
      <div className="composer">
        <textarea ref={box} rows={2} value={input} placeholder={folder ? t.placeholder : t.placeholderNoFolder}
          disabled={!folder} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        <div className="composer-row">
          <ModelPicker seat={active} disabled={busy} />
          {busy
            ? <button onClick={() => vscode.postMessage({ type: "stop" })}>{t.stop}</button>
            : <button className="primary" disabled={!input.trim() || !folder} onClick={send}>{t.send}</button>}
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
