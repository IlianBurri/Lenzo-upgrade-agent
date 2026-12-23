// Rückfragen in Lenzo selbst statt confirm()/prompt() des Systems. Diese öffnen unter Linux ein eigenes Fenster, und
// Fenster-Manager wie Hyprland holen Lenzo dafür aus dem Vollbild. ask() und askText() liefern ein Promise.
import { useEffect, useRef, useState } from "react";
import { t } from "./i18n";

interface Request { text: string; ok?: string; danger?: boolean; input?: { placeholder?: string }; done: (v: string | boolean | null) => void }
let show: ((r: Request) => void) | null = null;

/** Ja/Nein-Frage. Ohne geladene Oberfläche (Tests) gilt Nein. */
export const ask = (text: string, opts: { ok?: string; danger?: boolean } = {}) =>
  new Promise<boolean>((done) => (show ? show({ text, ...opts, done: (v) => done(v === true) }) : done(false)));

/** Frage nach einem Text. Abbrechen gibt null. */
export const askText = (text: string, placeholder?: string) =>
  new Promise<string | null>((done) => (show ? show({ text, input: { placeholder }, done: (v) => done(typeof v === "string" ? v : null) }) : done(null)));

/** Einmal in der App einhängen */
export function AskHost() {
  const [req, setReq] = useState<Request | null>(null);
  const reqRef = useRef(req);
  reqRef.current = req;
  const [value, setValue] = useState("");
  const okRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    show = (r) => { setValue(""); setReq((old) => { old?.done(null); return r; }); };
    // Fällt die Rückfrage aus, gilt sie als abgebrochen: sonst wartete der Auftrag für immer
    return () => { show = null; reqRef.current?.done(null); };
  }, []);
  useEffect(() => {
    if (!req) return;
    (req.input ? inputRef.current : okRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(null); } };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  });
  if (!req) return null;
  const close = (v: string | boolean | null) => { req.done(v); setReq(null); };
  const confirmIt = () => close(req.input ? (value.trim() || null) : true);
  return (
    <div className="ask-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(null); }}>
      <form className="ask" role="alertdialog" aria-modal="true" aria-label={req.text} onSubmit={(e) => { e.preventDefault(); confirmIt(); }}>
        <p>{req.text}</p>
        {req.input && <input ref={inputRef} value={value} placeholder={req.input.placeholder} onChange={(e) => setValue(e.target.value)} />}
        <div className="ask-actions">
          <button type="button" onClick={() => close(null)}>{t("Abbrechen")}</button>
          <button ref={okRef} type="submit" className={req.danger ? "danger-btn" : "primary-btn"} disabled={!!req.input && !value.trim()}>{req.ok ?? t("OK")}</button>
        </div>
      </form>
    </div>
  );
}
