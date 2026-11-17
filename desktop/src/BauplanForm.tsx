// Planung vor dem Code: zu jedem Schritt Knöpfe zum Anklicken, eigener Text bleibt möglich.
// «KI-Vorschlag» fragt das lokale Claude Code und füllt nur Felder, die noch leer sind.
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Sparkles } from "lucide-react";
import {
  CHOICES, OPTIONAL, REQUIRED, emptyBauplan, isChosen, isComplete, mergeSuggestion, parseSuggestion, suggestionPrompt, toggleChoice,
  type Bauplan, type FieldKey,
} from "./bauplan";

type Field = { key: FieldKey; label: string; hint: string };

export function BauplanForm({ initial, onSave }: { initial: Bauplan; onSave: (bp: Bauplan) => Promise<void> }) {
  const [bp, setBp] = useState<Bauplan>(() => ({ ...emptyBauplan(), ...initial }));
  const [saving, setSaving] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const set = (key: FieldKey, value: string) => setBp((p) => ({ ...p, [key]: value }));
  const ready = isComplete(bp);

  const save = async () => {
    setSaving(true);
    setError("");
    try { await onSave(bp); }
    catch (err) { setError(String(err)); }
    finally { setSaving(false); }
  };

  const suggest = async () => {
    setThinking(true);
    setError("");
    setNote("");
    try {
      const answer = await invoke<string>("ai_suggest", { prompt: suggestionPrompt(bp) });
      const before = bp;
      const next = mergeSuggestion(bp, parseSuggestion(answer));
      const filled = [...REQUIRED, ...OPTIONAL].filter((f) => !before[f.key].trim() && next[f.key].trim()).length;
      setBp(next);
      setNote(filled ? `Die KI hat ${filled} Feld(er) vorgeschlagen. Prüf sie, bevor du speicherst.` : "Alle Felder waren schon ausgefüllt.");
    } catch (err) { setError(String(err)); }
    finally { setThinking(false); }
  };

  const renderField = (f: Field, required: boolean) => {
    const choice = CHOICES[f.key];
    return (
      <div key={f.key} className="plan-field">
        <span>{f.label} {required && <em>(Pflicht)</em>}{choice.multi && <small className="muted"> · mehrere möglich</small>}</span>
        <small className="muted">{f.hint}</small>
        <div className="choice-row">
          {choice.options.map((o) => {
            const on = isChosen(bp[f.key], o, choice.multi);
            return (
              <button key={o} type="button" aria-pressed={on} className={`choice ${on ? "on" : ""}`} onClick={() => set(f.key, toggleChoice(bp[f.key], o, choice.multi))}>{o}</button>
            );
          })}
        </div>
        <textarea rows={2} value={bp[f.key]} placeholder="Oder eigene Antwort schreiben" onChange={(e) => set(f.key, e.target.value)} aria-label={f.label} />
      </div>
    );
  };

  return (
    <div className="plan">
      <div className="plan-top">
        <div>
          <h2>Plane dein Projekt</h2>
          <p className="muted">Klick an, was passt, oder schreib es selbst. Der Agent liest diesen Plan bei jedem Auftrag.</p>
        </div>
        <button type="button" className="ai-btn" onClick={() => void suggest()} disabled={thinking || !bp.idee.trim()} title={bp.idee.trim() ? "Die KI schlägt die leeren Felder vor" : "Erst die Idee angeben"}>
          <Sparkles size={15} /> {thinking ? "Denkt nach…" : "KI-Vorschlag"}
        </button>
      </div>
      {note && <p className="ok-msg">{note}</p>}
      {REQUIRED.map((f) => renderField(f, true))}
      <details>
        <summary>Weitere Angaben (können offen bleiben)</summary>
        {OPTIONAL.map((f) => renderField(f, false))}
      </details>
      <div className="plan-actions">
        <button className="primary-btn with-icon" onClick={() => void save()} disabled={!ready || saving}><Check size={15} aria-hidden="true" />{saving ? "Speichere…" : "Plan speichern und starten"}</button>
        {!ready && <span className="muted">Idee, Kunden, Plattform und Stack ausfüllen.</span>}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
