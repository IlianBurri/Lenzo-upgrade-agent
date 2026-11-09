import { locale, t } from "./i18n";
// Kleine, wiederverwendbare UI-Bausteine.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { Mascot } from "./landing/art";
import { STATUS_TEXT, type LogLine, type Run } from "./api";

// ------------------------------------------------------------ Text

/** Entfernt Emojis aus Texten von Agent und älteren Logs (sachliche Darstellung) */
export const plain = (s: string) =>
  s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]+ ?/gu, "").trim();

// ------------------------------------------------------------ Icons (Lucide-Stil, inline)
const PATHS: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  runs: "M4 6h16M4 12h16M4 18h10",
  jobs: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  repos: "M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h6",
  agents: "M12 8V4M8 4h8M5 8h14v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM9 13h.01M15 13h.01M2 13h3M19 13h3",
  plus: "M12 5v14M5 12h14",
  play: "M7 4v16l13-8z",
  stop: "M6 6h12v12H6z",
  edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  refresh: "M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7",
  arrow: "M5 12h14M13 6l6 6-6 6",
  up: "M12 19V5M6 11l6-6 6 6",
  left: "M19 12H5M11 6l-6 6 6 6",
  sun: "M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  copy: "M8 8h12v12H8zM4 16V4h12",
  branch: "M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9",
  x: "M6 6l12 12M18 6 6 18",
  usage: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  settings: "M4 6h9M17 6h3M14 4v4M4 12h3M11 12h9M8 10v4M4 18h11M19 18h1M16 16v4",
  check: "m5 12.5 4.5 4.5L19 7.5",
  spark: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7z",
};

export function Icon({ name, size = 16 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}

// ------------------------------------------------------------ Status
const STATUS_CLASS: Record<Run["status"], string> = {
  queued: "", running: "blue", green: "green", red: "red", noop: "violet", error: "red", cancelled: "amber",
};

export function StatusBadge({ status, unchecked }: { status: Run["status"]; unchecked?: boolean }) {
  // Grün ohne einen einzigen Check soll nicht wie ein bestandener Test aussehen
  if (status === "green" && unchecked) {
    return <span className="badge amber" title={t("Es gab keine Checks, nichts wurde automatisch geprüft.")}>{t("Ungeprüft")}</span>;
  }
  return <span className={`badge ${STATUS_CLASS[status]} ${status === "running" ? "badge--live" : ""}`}>{t(STATUS_TEXT[status])}</span>;
}

export function Versions({ run }: { run: Run }) {
  if (!run.from) return <span className="ver">{run.version}</span>;
  return <span className="ver nowrap">{run.from} → {run.to}</span>;
}

/** Platzhalter, solange Daten laden */
export const Skeleton = ({ width, height = 14 }: { width?: number | string; height?: number | string }) =>
  <span className="skeleton" style={{ width: width ?? "100%", height }} aria-hidden="true" />;

// ------------------------------------------------------------ Dialog
export function Dialog({ title, onClose, children, footer, wide }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  useEffect(() => {
    const fn = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="card dialog" role="dialog" aria-modal="true" aria-label={title} style={wide ? { maxWidth: 720 } : undefined}>
        <div className="card-head">
          <h2>{title}</h2>
          <div className="actions"><button className="btn ghost sm" onClick={onClose} aria-label={t("Schliessen")}><Icon name="x" /></button></div>
        </div>
        <div className="card-body">{children}</div>
        {footer && <div className="dialog-foot">{footer}</div>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ Toast
const ToastContext = createContext<(text: string, error?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const timer = useRef<number>();
  const show = (text: string, error = false) => {
    setToast({ text, error });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), error ? 6000 : 3000);
  };
  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && <div className={`toast ${toast.error ? "err" : ""}`} role="status">{toast.text}</div>}
    </ToastContext.Provider>
  );
}

/** Führt eine Server-Aktion aus und zeigt Fehler als Toast */
// Der zuletzt gedrückte Knopf: Dort erscheint die Ladeanimation (Stile in tokens.css)
let pressed: { el: HTMLElement; at: number } | null = null;
document.addEventListener("click", (e) => {
  const el = (e.target as Element).closest?.<HTMLElement>("button");
  pressed = el ? { el, at: Date.now() } : null;
}, true);

function loadingTarget() {
  if (pressed && Date.now() - pressed.at < 400) return pressed.el;
  // Enter in einem Feld: der Senden-Knopf des Formulars
  return document.activeElement?.closest("form")?.querySelector<HTMLElement>("button:not([type=button])") ?? null;
}

/** Zeigt die Ladeanimation auf dem Knopf, bis die Arbeit fertig ist */
export async function showLoading<T>(el: HTMLElement | null, work: Promise<T>): Promise<T> {
  el?.setAttribute("data-loading", "");
  el?.setAttribute("aria-busy", "true");
  try { return await work; } finally { el?.removeAttribute("data-loading"); el?.removeAttribute("aria-busy"); }
}

export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, success?: string): Promise<T | undefined> => {
    setBusy(true);
    const target = loadingTarget();
    try {
      const r = await showLoading(target, fn());
      if (success) toast(success);
      return r;
    } catch (err) {
      toast((err as Error).message, true);
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

// ------------------------------------------------------------ Markdown (Reports kommen vom Agent → bereinigen)
export function Markdown({ text }: { text: string }) {
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(plain(text), { async: false }) as string), [text]);
  return <div className="markdown" dangerouslySetInnerHTML={{ __html: html }} />;
}

// ------------------------------------------------------------ Diff
export function DiffView({ diff }: { diff: string }) {
  const lines = diff.split("\n");
  return (
    <div className="diff">
      {lines.map((l, i) => {
        const cls = l.startsWith("diff --git") ? "file"
          : l.startsWith("@@") ? "hunk"
          : l.startsWith("+") && !l.startsWith("+++") ? "add"
          : l.startsWith("-") && !l.startsWith("---") ? "del" : "";
        if (l.startsWith("index ") || l.startsWith("--- ") || l.startsWith("+++ ")) return null;
        return <div key={i} className={cls}>{cls === "file" ? l.replace(/^diff --git a\/(.*) b\/.*$/, "$1") : l || " "}</div>;
      })}
    </div>
  );
}

// ------------------------------------------------------------ Log
export function LogView({ lines, live }: { lines: LogLine[]; live?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lines.length]);
  return (
    <div className="log" ref={ref}
      onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; }}>
      {lines.length === 0 && !live && <div className="log-live">{t("Kein Log vorhanden.")}</div>}
      {lines.map((l, i) => (
        <div key={i} className={`log-line ${l.kind} ${l.kind === "check" ? (l.ok ? "ok" : "fail") : ""}`}>
          <span className="log-time">{new Date(l.t).toLocaleTimeString(locale())}</span>
          <span className="log-text">
            {l.kind === "check" && <span className="log-tag">{l.ok ? "bestanden" : "fehlgeschlagen"}</span>}
            {l.kind === "tool" && <span className="log-tag">{t("Tool")}</span>}
            {l.kind === "agent" && <span className="log-tag">{t("Agent")}</span>}
            {plain(l.text).replace(/^• /, "")}
          </span>
        </div>
      ))}
      {live && <div className="log-live"><span className="spinner" />{" "}{t("läuft …")}</div>}
    </div>
  );
}

// ------------------------------------------------------------ Diverses
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="switch" title={label}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span />
    </label>
  );
}

export function Empty({ title, children, action, lens }: { title: string; children?: ReactNode; action?: ReactNode; lens?: boolean }) {
  return <div className="empty">{lens && <span className="empty__lens" aria-hidden="true"><Mascot /></span>}<h3>{title}</h3><div>{children}</div>{action}</div>;
}

/** Platzhalter in der Form des Inhalts, solange die Daten unterwegs sind */
export function Skeletons({ rows = 4, head, label }: { rows?: number; head?: boolean; label?: string }) {
  return (
    <div className="skel" role="status" aria-label={label ?? t("Lenzo lädt …")}>
      {head && <span className="skeleton" style={{ width: "30%", height: 26 }} />}
      <div className="card skel__rows">
        {Array.from({ length: rows }, (_, i) => (
          <div className="skel__row" key={i}>
            <span className="skeleton" style={{ width: `${44 - i * 5}%` }} /><span className="skeleton" style={{ width: "12%" }} /><span className="skeleton" style={{ width: "9%" }} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Aufklappliste für seltene Aktionen. Schliesst bei Klick daneben, bei Escape und nach der Auswahl. */
export function Menu({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const outside = e.type === "keydown" ? (e as KeyboardEvent).key === "Escape" : !ref.current?.contains(e.target as Node);
      if (outside) ref.current?.removeAttribute("open");
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, []);
  return (
    <details className="menu" ref={ref}>
      <summary className="btn sm ghost">{label}</summary>
      <div className="menu__list card" onClick={() => ref.current?.removeAttribute("open")}>{children}</div>
    </details>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  // <label> um alles herum, damit ein Klick auf die Beschriftung das Feld fokussiert
  return <label className="field"><span className="label">{label}</span>{children}{hint && <span className="hint">{hint}</span>}</label>;
}

export function Segmented<T extends string>({ value, options, onChange }: {
  value: T; options: [T, string][]; onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup">
      {options.map(([v, label]) => (
        <button type="button" key={v} role="radio" aria-checked={v === value} className={v === value ? "on" : ""} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}
