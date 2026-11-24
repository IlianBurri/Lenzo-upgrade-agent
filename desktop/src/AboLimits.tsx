// Abo-Verbrauch anzeigen (limits.ts): 5-Stunden-Fenster und Wochenlimit des Claude-Abos.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { loadLimits, onLimits, parseLimits, rememberLimits, resetText, usedNow, type Limits, type Window } from "./limits";

function useLimits() {
  const [l, setL] = useState<Limits | null>(loadLimits);
  // Minütlich neu zeichnen, damit Reset-Zeiten und abgelaufene Fenster stimmen
  const [, tick] = useState(0);
  useEffect(() => {
    const off = onLimits(setL);
    const id = setInterval(() => tick((n) => n + 1), 60_000);
    return () => { off(); clearInterval(id); };
  }, []);
  return l;
}

const tone = (used: number) => (used >= 0.9 ? "bad" : used >= 0.7 ? "warn" : "ok");

function Bar({ label, w }: { label: string; w?: Window }) {
  const used = usedNow(w);
  return (
    <div className="limit-row">
      <div className="limit-head"><b>{label}</b><span className="muted">{used === undefined ? "noch kein Wert" : `${Math.round(used * 100)} % verbraucht`}</span></div>
      <div className="limit-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={used === undefined ? undefined : Math.round(used * 100)}>
        <div className={`limit-fill ${tone(used ?? 0)}`} style={{ width: `${(used ?? 0) * 100}%` }} />
      </div>
      {w && w.resetsAt > Date.now() && <small className="muted">Wird zurückgesetzt {resetText(w.resetsAt)}</small>}
    </div>
  );
}

/** Einstellungen → Abo & Limits */
export function AboLimits() {
  const l = useLimits();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const check = async () => {
    setBusy(true); setError("");
    try {
      const parsed = parseLimits(JSON.parse(await invoke<string>("claude_limits")));
      if (parsed) rememberLimits(parsed);
    } catch (e) { setError(String(e)); }
    setBusy(false);
  };
  return (
    <div className="settings-stack">
      <p className="muted">So viel von deinem Claude-Abo ist verbraucht. Claude Code meldet den Stand nach jeder Antwort, Lenzo zeigt den letzten an.</p>
      <Bar label="Aktuelles 5-Stunden-Fenster" w={l?.fiveHour} />
      <Bar label="Diese Woche" w={l?.week} />
      <div className="settings-row-end">
        {l && <span className="muted small">Stand: {new Date(l.seenAt).toLocaleString("de-CH", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>}
        <button className="with-icon" disabled={busy} onClick={() => void check()} title="Schickt eine winzige Anfrage an Haiku">
          {busy ? <LoaderCircle size={14} className="spin" aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}Jetzt prüfen
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** Klein in der Seitenleiste: Wochenlimit, sobald ein Wert da ist */
export function LimitsMini({ onOpen, compact }: { onOpen: () => void; compact?: boolean }) {
  const l = useLimits();
  const week = usedNow(l?.week);
  if (week === undefined) return null;
  // Statusleiste: «Abo 62 %» mit kleinem Balken
  if (compact) return (
    <button className="sb-item sb-limits" onClick={onOpen} title="Abo & Limits: Verbrauch diese Woche">
      Abo {Math.round(week * 100)} %
      <span className="limit-bar"><span className={`limit-fill ${tone(week)}`} style={{ width: `${week * 100}%` }} /></span>
    </button>
  );
  return (
    <button className="limits-mini" onClick={onOpen} title="Abo & Limits">
      <span>Woche {Math.round(week * 100)} %</span>
      <span className="limit-bar"><span className={`limit-fill ${tone(week)}`} style={{ width: `${week * 100}%` }} /></span>
    </button>
  );
}
