// Agent-Chat in Lenzo IDE (rechte Seitenleiste und breite Agentenansicht). Die Sitzung läuft in der Erweiterung
// (src/chat.ts), hier ist nur die Oberfläche. Farben aus dem Theme von VS Code (--vscode-*), flach, ohne Leuchten.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import DOMPurify from "dompurify";
import { marked } from "marked";
import type { FromView, ToView } from "../src/chat";
import "./chat.css";

declare function acquireVsCodeApi(): { postMessage(m: FromView): void };
const vscode = acquireVsCodeApi();

type Item =
  | { kind: "user"; text: string }
  | { kind: "assistant"; text: string; open: boolean }
  | { kind: "tool"; name: string; detail: string }
  | { kind: "note"; text: string; tone: "muted" | "error" }
  | { kind: "approval"; id: string; title: string; detail: string; critical: boolean };

const md = (text: string) => DOMPurify.sanitize(marked.parse(text, { async: false, gfm: true, breaks: true }) as string);

function reduce(items: Item[], m: ToView): Item[] {
  const close = (list: Item[]) => list.map((x) => (x.kind === "assistant" && x.open ? { ...x, open: false } : x));
  switch (m.type) {
    case "reset": return [];
    case "user": return [...close(items), { kind: "user", text: m.text }];
    case "text": {
      const last = items[items.length - 1];
      return last?.kind === "assistant" && last.open ? [...items.slice(0, -1), { ...last, text: last.text + m.text }] : [...items, { kind: "assistant", text: m.text, open: true }];
    }
    case "tool": return [...close(items), { kind: "tool", name: m.name, detail: m.detail }];
    case "approval": return [...close(items), { kind: "approval", id: m.id, title: m.title, detail: m.detail, critical: m.critical }];
    case "approvalGone": return items.filter((x) => !(x.kind === "approval" && x.id === m.id));
    case "denied": return [...close(items), { kind: "note", text: m.text, tone: "muted" }];
    case "error": return [...close(items), { kind: "note", text: m.text, tone: "error" }];
    case "done": return [...close(items), ...(m.cost > 0 ? [{ kind: "note" as const, text: `Fertig · ${m.cost.toFixed(3)} USD`, tone: "muted" as const }] : [])];
    default: return items;
  }
}

function App() {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [folder, setFolder] = useState<string | null>(null);
  const [trusted, setTrusted] = useState(true);
  const [input, setInput] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    const on = (e: MessageEvent<ToView>) => {
      const m = e.data;
      if (m.type === "busy") { setBusy(m.busy); return; }
      if (m.type === "reset") { setFolder(m.folder); setTrusted(m.trusted); }
      setItems((list) => reduce(list, m));
    };
    addEventListener("message", on);
    vscode.postMessage({ type: "ready" });
    return () => removeEventListener("message", on);
  }, []);

  // Unten bleiben, solange man nicht selbst nach oben gescrollt hat
  useLayoutEffect(() => { if (stick.current && log.current) log.current.scrollTop = log.current.scrollHeight; }, [items, busy]);
  useLayoutEffect(() => {
    const t = box.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${Math.min(t.scrollHeight, 220)}px`;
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
        <span className="chat-title">Agent{name ? <small> · {name}</small> : null}</span>
        <button className="ghost" title="Neuer Chat (beendet die Sitzung)" onClick={() => vscode.postMessage({ type: "new" })}>Neuer Chat</button>
      </header>
      <div className="chat-log" ref={log}
        onClick={(e) => { const a = (e.target as HTMLElement).closest("a"); if (!a) return; e.preventDefault(); if (/^https?:\/\//.test(a.href)) vscode.postMessage({ type: "open", url: a.href }); }}
        onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
        {items.length === 0 && (
          <div className="empty">
            <b>Was soll ich tun?</b>
            <p>{folder ? <>Ich arbeite in <code>{name}</code> mit Claude Code. Bevor ich etwas Wichtiges ausführe, frage ich.</> : <>Öffne zuerst einen Ordner, dann arbeite ich darin.</>}</p>
            {folder && !trusted && <p>Der Ordner ist im eingeschränkten Modus. Ich starte erst, wenn du ihm vertraust. <button className="primary" onClick={() => vscode.postMessage({ type: "trust" })}>Ordner vertrauen …</button></p>}
          </div>
        )}
        {items.map((it, i) => {
          switch (it.kind) {
            case "user": return <div key={i} className="msg user">{it.text}</div>;
            case "assistant": return <div key={i} className="msg assistant md" dangerouslySetInnerHTML={{ __html: md(it.text) }} />;
            case "tool": return <div key={i} className="tool" title={it.detail}><b>{it.name}</b> <span>{it.detail}</span></div>;
            case "note": return <div key={i} className={`note ${it.tone}`}>{it.text}</div>;
            case "approval": return (
              <div key={it.id} className={`approval${it.critical ? " critical" : ""}`}>
                <div className="approval-title">{it.title}</div>
                {it.detail && <pre className="approval-detail">{it.detail}</pre>}
                <div className="approval-actions">
                  <button className="primary" onClick={() => vscode.postMessage({ type: "approve", id: it.id, allow: true })}>Erlauben</button>
                  {!it.critical && <button onClick={() => vscode.postMessage({ type: "approve", id: it.id, allow: true, always: true })}>Für diese Sitzung</button>}
                  <button onClick={() => vscode.postMessage({ type: "approve", id: it.id, allow: false })}>Ablehnen</button>
                </div>
              </div>
            );
          }
        })}
        {busy && !items.some((x) => x.kind === "approval") && <div className="working">arbeitet …</div>}
      </div>
      <div className="composer">
        <textarea ref={box} rows={2} value={input} placeholder={folder ? "Auftrag oder Frage (Enter sendet, Umschalt+Enter neue Zeile)" : "Erst einen Ordner öffnen"}
          disabled={!folder} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        <div className="composer-row">
          <small>Claude Code · fragt vor wichtigen Schritten</small>
          {busy
            ? <button onClick={() => vscode.postMessage({ type: "stop" })}>Stoppen</button>
            : <button className="primary" disabled={!input.trim() || !folder} onClick={send}>Senden</button>}
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
