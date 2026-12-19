// Diktieren im Eingabefeld: Klick startet die Aufnahme, nochmals Klick fügt den Text ein, Esc bricht ab.
// Erkannt wird lokal mit Whisper (dictate.rs). Fehlt das Sprachmodell, fragt Lenzo einmal, ob es geladen werden soll.
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Loader2, Mic, Square } from "lucide-react";
import { t } from "./i18n";

type Phase = "idle" | "ask" | "loading" | "recording" | "working";
interface Status { ready: boolean; recording: boolean; downloading: boolean; sizeMb: number }

export function Dictate({ disabled, active = true, onText }: { disabled?: boolean; /** Nur der sichtbare Chat darf aufnehmen */ active?: boolean; onText: (text: string) => void }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [size, setSize] = useState(148);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const started = useRef(0);

  // Wird der Chat unsichtbar oder geschlossen, hört das Mikrofon sofort auf: nie unbemerkt aufnehmen
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  useEffect(() => {
    if (active) return;
    if (phaseRef.current === "recording") void invoke("dictate_cancel");
    if (phaseRef.current === "recording" || phaseRef.current === "ask") setPhase("idle");
  }, [active]);
  useEffect(() => () => { if (phaseRef.current === "recording") void invoke("dictate_cancel"); }, []);

  // Laufzeit der Aufnahme anzeigen
  useEffect(() => {
    if (phase !== "recording") return;
    started.current = Date.now();
    setSeconds(0);
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - started.current) / 1000)), 500);
    return () => clearInterval(id);
  }, [phase]);

  // Esc bricht die Aufnahme ab, ohne etwas einzufügen
  useEffect(() => {
    if (phase !== "recording" && phase !== "ask") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (phase === "recording") void invoke("dictate_cancel");
      setPhase("idle");
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [phase]);

  const start = async () => {
    setError("");
    try {
      const s = await invoke<Status>("dictate_status");
      setSize(s.sizeMb);
      if (!s.ready) { setPhase(s.downloading ? "loading" : "ask"); return; }
      await invoke("dictate_start");
      setPhase("recording");
    } catch (e) { setError(String(e)); setPhase("idle"); }
  };

  const stop = async () => {
    setPhase("working");
    try {
      // Sprache automatisch: fest vorgegeben würde Whisper eine andere gesprochene Sprache verstümmeln oder übersetzen
      const text = await invoke<string>("dictate_stop", { lang: "auto" });
      if (text.trim()) onText(text.trim());
      else setError(t("Nichts verstanden. Sprich etwas näher am Mikrofon."));
    } catch (e) { setError(String(e)); }
    setPhase("idle");
  };

  const download = async () => {
    setPhase("loading");
    setProgress(0);
    const off = await listen<{ done: number; total: number }>("dictate-progress", (e) => setProgress(e.payload.done / e.payload.total));
    try {
      await invoke("dictate_download");
      await invoke("dictate_start");
      setPhase("recording");
    } catch (e) { setError(String(e)); setPhase("idle"); }
    off();
  };

  const busy = phase === "loading" || phase === "working";
  const label = phase === "recording" ? t("Diktat beenden und einfügen") : t("Diktieren");
  return (
    <span className="dictate">
      <button type="button" className={`composer-plus dictate-btn${phase === "recording" ? " on" : ""}`} title={phase === "recording" ? `${label} (${t("Esc bricht ab")})` : label}
        aria-label={label} aria-pressed={phase === "recording"} disabled={disabled || busy}
        onClick={() => void (phase === "recording" ? stop() : start())}>
        {busy ? <Loader2 size={16} className="spin" aria-hidden="true" /> : phase === "recording" ? <Square size={12} fill="currentColor" aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
      </button>
      {phase === "recording" && <span className="dictate-time" aria-live="polite"><i aria-hidden="true" />{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>}
      {phase === "working" && <span className="dictate-time muted">{t("Schreibt auf…")}</span>}
      {(phase === "ask" || phase === "loading" || error) && (
        <div className="dictate-pop" role="dialog" aria-label={t("Diktieren")}>
          {error && phase !== "loading" ? (
            <><p>{error}</p><div className="dictate-actions"><button onClick={() => setError("")}>{t("OK")}</button></div></>
          ) : phase === "ask" ? (
            <>
              <b>{t("Diktieren einrichten")}</b>
              <p className="muted">{t("Lenzo erkennt deine Sprache lokal auf diesem Rechner. Dafür lädt es einmal ein Sprachmodell ({mb} MB) von Hugging Face. Danach geht Diktieren auch offline.", { mb: size })}</p>
              <div className="dictate-actions">
                <button onClick={() => setPhase("idle")}>{t("Abbrechen")}</button>
                <button className="primary-btn" onClick={() => void download()}>{t("Laden und starten")}</button>
              </div>
            </>
          ) : (
            <>
              <b>{t("Sprachmodell wird geladen")}</b>
              <div className="dictate-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}><i style={{ width: `${progress * 100}%` }} /></div>
              <p className="muted">{t("{p} % von {mb} MB", { p: Math.round(progress * 100), mb: size })}</p>
            </>
          )}
        </div>
      )}
    </span>
  );
}
