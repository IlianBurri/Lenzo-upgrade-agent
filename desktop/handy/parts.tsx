// Kleine Bausteine der Handy-Seite
import { useEffect, useState, type ReactNode } from "react";
import { RobotHead } from "../src/RobotHead";
import { resolveAvatar } from "../src/avatar";
import type { Face, FileLine } from "../src/phoneLine";
import { fill, type Texts } from "./texts";

export const Head = ({ face, name, size = 40, mood = "ruhig" }: { face?: Face; name: string; size?: number; mood?: "ruhig" | "arbeitet" | "wartet" }) =>
  <RobotHead seed={face?.seed ?? `${name}|`} color={face?.color ?? resolveAvatar(name).color} size={size} mood={mood} />;

const BRICKS = [[34, 22, 7], [42, 22, 7], [34, 31, 7], [42, 31, 7], [50, 32, 5.5], [34, 40, 7], [42, 40, 6]];
/** Das Lenzo-Zeichen. Mit `think` fallen die Bausteine einzeln an ihren Platz, der blaue zuletzt: so sieht man, dass ein Agent arbeitet. */
export const Logo = ({ size = 36, think }: { size?: number; think?: boolean }) =>
  <svg className={`lg${think ? " think" : ""}`} width={size} height={size * 0.84} viewBox="8 9 50 42" fill="currentColor" aria-hidden="true">
    <path d="M30.5 47H21C9.5 47 8.5 31 17.5 29 15.5 17.5 29.5 12.5 30.5 21.5Z" />
    {BRICKS.map(([x, y, w], i) => <rect key={i} className={`b b${i}`} x={x} y={y} width={w} height={w} rx={w * 0.22} />)}
    <g className="blue"><rect x="50" y="14" width="6" height="6" rx="1.32" transform="rotate(14 53 17)" /></g></svg>;

const PATHS = {
  home: <path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z" />, chat: <path d="M20 12a8 8 0 0 1-11.5 7.2L4 20l.9-4.3A8 8 0 1 1 20 12z" />,
  task: <path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 1.5-2M4 12l1 1 1.5-2M4 18l1 1 1.5-2" />, folder: <path d="M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />,
  back: <path d="M15 5l-7 7 7 7" />, plus: <path d="M12 5v14M5 12h14" />, mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>, up: <path d="M12 19V5M6 11l6-6 6 6" />,
  git: <><circle cx="7" cy="6" r="2.5" /><circle cx="7" cy="18" r="2.5" /><circle cx="17" cy="9" r="2.5" /><path d="M7 8.500v7M17 11.500c0 3-5 2.500-8 5" /></>, clock: <><circle cx="12" cy="12" r="8.500" /><path d="M12 7v5l3.500 2" /></>,
  book: <path d="M6 4h11a1 1 0 0 1 1 1v15H7a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1zM5 18a2 2 0 0 1 2-2h11M9 8h5" />, file: <path d="M6 3h8l5 5v13H6zM14 3v5h5" />, plan: <path d="M7 4h10v17H7zM10 9h4M10 13h4" />,
  set: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></>, stop: <rect x="7" y="7" width="10" height="10" rx="2" />, down: <path d="M6 9l6 6 6-6" />, right: <path d="M9 6l6 6-6 6" />,
  re: <path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6" />, x: <path d="M6 6l12 12M18 6L6 18" />, ok: <path d="M5 12.500l4.500 4.500L19 7.500" />, bin: <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" />, search: <><circle cx="11" cy="11" r="6.500" /><path d="M16 16l4 4" /></>,
};
export const Icon = ({ n }: { n: keyof typeof PATHS }) => <svg className="i" viewBox="0 0 24 24" aria-hidden="true">{PATHS[n]}</svg>;
export type IconName = keyof typeof PATHS;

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

/** Zeilen mit + und − farbig. Zwischen zwei Stellen einer Datei steht ⋯ statt der Zeilennummern von git. */
export const Lines = ({ text }: { text: string }) => <pre className="diff">{text.split("\n").map((l, i) => (l.startsWith("@@") && !i ? null : <span key={i} className={l[0] === "+" ? "add" : l[0] === "-" ? "del" : l.startsWith("@@") ? "hunk" : ""}>{l.startsWith("@@") ? "⋯" : l || " "}{"\n"}</span>))}</pre>;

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

/** Etwas von unten hereinschieben: Rückfragen und Auswahl. Tippen daneben schliesst. */
export function Sheet({ label, onClose, children, alert }: { label: string; onClose: () => void; children: ReactNode; alert?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); });
  return <div className="veil" onClick={onClose}><div className="sheet" role={alert ? "alertdialog" : "dialog"} aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>{children}</div></div>;
}
export const Seg = <T extends string>({ value, list, onChange }: { value: T; list: [T, string][]; onChange: (v: T) => void }) =>
  <div className="seg">{list.map(([v, l]) => <button type="button" key={v} className={v === value ? "on" : ""} aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div>;
/** Zeile in einer Liste */
export const Line = ({ icon, title, note, end, onClick }: { icon?: IconName; title: string; note?: string; end?: ReactNode; onClick: () => void }) =>
  <button type="button" className="ln" onClick={onClick}>{icon && <Icon n={icon} />}<span>{title}{note && <small>{note}</small>}</span>{end}</button>;
/** Grosse ruhige Ansicht: nichts offen, kein Projekt, lädt noch */
export const Idle = ({ title, text, think, children }: { title: string; text?: string; think?: boolean; children?: ReactNode }) =>
  <><div className="idle" role={think ? "status" : undefined}><Logo size={92} think={think} /><h2>{title}</h2>{text && <p>{text}</p>}</div>{children}</>;
/** Wird nach einer Weile wahr: dann braucht das Laden eine Erklärung */
export function useSlow(on: boolean, ms = 8000): boolean { const [slow, set] = useState(false); useEffect(() => { set(false); if (!on) return; const i = setTimeout(() => set(true), ms); return () => clearTimeout(i); }, [on, ms]); return slow; }
export const Empty = ({ children, busy }: { children: ReactNode; busy?: boolean }) => <p className="empty">{busy && <i className="spin" />} {children}</p>;
export function span(ms: number, x: Texts): string {
  const m = Math.floor(ms / 60_000);
  return m < 1 ? x.justNow : m < 60 ? fill(x.min, { n: m }) : fill(x.hours, { h: Math.floor(m / 60), m: m % 60 });
}
export const clock = (at: number, lang: string) => new Date(at).toLocaleTimeString(lang === "de" ? "de-CH" : lang, { hour: "2-digit", minute: "2-digit" });
/** Heute die Uhrzeit, sonst der Tag */
export function when(at: number, lang: string, x: Texts): string {
  if (!at) return "";
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), days = Math.round((day(new Date()) - day(new Date(at))) / 86_400_000);
  return days <= 0 ? clock(at, lang) : days === 1 ? x.yesterday : new Date(at).toLocaleDateString(lang === "de" ? "de-CH" : lang, { day: "numeric", month: "short" });
}
export const weekday = (n: number, lang: string) => new Date(2023, 0, 1 + n).toLocaleDateString(lang === "de" ? "de-CH" : lang, { weekday: "long" });
export const countFiles = (n: number, x: Texts) => (n === 1 ? x.file1 : fill(x.files, { n }));
