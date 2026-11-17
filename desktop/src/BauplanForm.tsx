// Planung vor dem Code: Pflichtfelder zuerst, optionale Felder dürfen offen bleiben.
import { useState } from "react";
import { OPTIONAL, REQUIRED, emptyBauplan, isComplete, type Bauplan, type FieldKey } from "./bauplan";

export function BauplanForm({ initial, onSave }: { initial: Bauplan; onSave: (bp: Bauplan) => Promise<void> }) {
  const [bp, setBp] = useState<Bauplan>(() => ({ ...emptyBauplan(), ...initial }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (key: FieldKey, value: string) => setBp((p) => ({ ...p, [key]: value }));
  const ready = isComplete(bp);

  const save = async () => {
    setSaving(true);
    setError("");
    try { await onSave(bp); }
    catch (err) { setError(String(err)); }
    finally { setSaving(false); }
  };

  return (
    <div className="plan">
      <h2>Bevor Code entsteht: Plane dein Projekt</h2>
      <p className="muted">Stack, Zielgruppe und Plattform entscheiden, wie die Anwendung aufgebaut wird. Der Agent liest diesen Plan bei jedem Auftrag.</p>
      {REQUIRED.map((f) => (
        <label key={f.key} className="plan-field">
          <span>{f.label} <em>(Pflicht)</em></span>
          <small className="muted">{f.hint}</small>
          <textarea rows={2} value={bp[f.key]} onChange={(e) => set(f.key, e.target.value)} />
        </label>
      ))}
      <details>
        <summary>Weitere Angaben (können offen bleiben)</summary>
        {OPTIONAL.map((f) => (
          <label key={f.key} className="plan-field">
            <span>{f.label}</span>
            <small className="muted">{f.hint}</small>
            <textarea rows={2} value={bp[f.key]} onChange={(e) => set(f.key, e.target.value)} />
          </label>
        ))}
      </details>
      <div className="plan-actions">
        <button onClick={() => void save()} disabled={!ready || saving}>{saving ? "Speichere…" : "Plan speichern und starten"}</button>
        {!ready && <span className="muted">Idee, Kunden, Plattform und Stack ausfüllen.</span>}
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}
