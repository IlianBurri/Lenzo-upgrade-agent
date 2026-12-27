// Kleine Bausteine der Handy-Seite
import { useState, type FormEvent, type ReactNode } from "react";
import { RobotHead } from "../src/RobotHead";
import { resolveAvatar } from "../src/avatar";
import type { Face, FileLine } from "../src/phoneLine";
import { fill, type Texts } from "./texts";

export const Head = ({ face, name, size = 32, mood = "ruhig" }: { face?: Face; name: string; size?: number; mood?: "ruhig" | "arbeitet" | "wartet" }) =>
  <RobotHead seed={face?.seed ?? `${name}|`} color={face?.color ?? resolveAvatar(name).color} size={size} mood={mood} />;

/** Eingabe unten. Enter schickt, Umschalt+Enter macht eine neue Zeile. */
export function Composer({ hint, label, onSend, autoFocus }: { hint: string; label: string; onSend: (text: string) => void; autoFocus?: boolean }) {
  const [text, setText] = useState("");
  const go = (e?: FormEvent) => { e?.preventDefault(); if (!text.trim()) return; onSend(text.trim()); setText(""); };
  return (
    <form className="in" onSubmit={go}>
      <div className="grow" data-text={`${text}\n`}><textarea rows={1} value={text} placeholder={hint} aria-label={hint} autoFocus={autoFocus} enterKeyHint="send" onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) go(e); }} /></div>
      <button type="submit" aria-label={label} disabled={!text.trim()}><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
    </form>
  );
}

/** Text eines Agenten: fett, Code und Listen, sonst nichts. React setzt alles als reinen Text ein, nie als HTML. */
export function Prose({ text }: { text: string }) {
  const inline = (s: string): ReactNode[] => s.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((p, i) => (/^\*\*.+\*\*$/.test(p) ? <b key={i}>{p.slice(2, -2)}</b> : /^`.+`$/.test(p) ? <code key={i}>{p.slice(1, -1)}</code> : p));
  const out: ReactNode[] = [];
  text.split(/```[^\n]*\n?/).forEach((part, i) => {
    if (i % 2) { out.push(<pre key={i} className="code">{part.trimEnd()}</pre>); return; }
    part.split(/\n{2,}/).forEach((para, j) => {
      if (!para.trim()) return;
      out.push(<div key={`${i}-${j}`} className="para">{para.trim().split("\n").map((l, k) => {
        const li = /^\s*(?:[-*•]|\d+[.)])\s+(.*)/.exec(l), h = /^#{1,6}\s+(.*)/.exec(l);
        return li ? <div key={k} className="li">{inline(li[1])}</div> : <div key={k}>{h ? <b>{inline(h[1])}</b> : inline(l)}</div>;
      })}</div>);
    });
  });
  return <div className="prose">{out}</div>;
}

/** Zeilen mit + und − farbig */
export const Lines = ({ text }: { text: string }) => <pre className="diff">{text.split("\n").map((l, i) => <span key={i} className={l[0] === "+" ? "add" : l[0] === "-" ? "del" : l.startsWith("@@") ? "hunk" : ""}>{l || " "}{"\n"}</span>)}</pre>;

export interface DiffFile { path: string; text: string }
/** Git-Unterschied in Dateien teilen, ohne die technischen Kopfzeilen */
export function splitDiff(diff: string): DiffFile[] {
  const out: DiffFile[] = [];
  let body = false;
  for (const l of diff.split("\n")) {
    const f = /^diff --git a\/.* b\/(.*)$/.exec(l);
    if (f) { out.push({ path: f[1], text: "" }); body = false; continue; }
    if (l.startsWith("@@")) body = true;
    if (!out.length || (!body && /^(index |--- |\+\+\+ |old mode|new mode|similarity|rename|copy|deleted file|new file|Binary)/.test(l))) continue;
    out[out.length - 1].text += `${l.startsWith("@@") ? l.replace(/^(@@[^@]*@@).*/, "$1") : l}\n`;
  }
  return out.map((f) => ({ ...f, text: f.text.trimEnd() }));
}
export const sum = (files: FileLine[]) => files.reduce((a, f) => ({ added: a.added + (f.added ?? 0), removed: a.removed + (f.removed ?? 0) }), { added: 0, removed: 0 });
export function Counts({ added, removed }: { added: number; removed: number }) { return <em>{added > 0 && <span className="add">+{added}</span>} {removed > 0 && <span className="del">−{removed}</span>}</em>; }

/** Rückfrage von unten, bevor etwas weg ist */
export function Sheet({ text, yes, no, onYes, onNo }: { text: string; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  return <div className="veil" onClick={onNo}><div className="sheet" role="alertdialog" aria-label={text} onClick={(e) => e.stopPropagation()}><p>{text}</p><button className="btn danger" onClick={onYes}>{yes}</button><button className="btn" autoFocus onClick={onNo}>{no}</button></div></div>;
}
export function span(ms: number, x: Texts): string {
  const m = Math.floor(ms / 60_000);
  return m < 1 ? x.justNow : m < 60 ? fill(x.min, { n: m }) : fill(x.hours, { h: Math.floor(m / 60), m: m % 60 });
}
export const clock = (at: number, lang: string) => new Date(at).toLocaleTimeString(lang === "de" ? "de-CH" : lang, { hour: "2-digit", minute: "2-digit" });
