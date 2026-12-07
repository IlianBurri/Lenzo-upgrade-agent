// Planung vor dem Code: zu jedem Schritt Knöpfe zum Anklicken, eigener Text bleibt möglich.
// «KI-Vorschlag» fragt das lokale Claude Code und füllt nur Felder, die noch leer sind.
// «Mit KI planen» führt ein kurzes Interview mit Rückfragen und schreibt den ganzen Plan.
// Stack und Hosting haben einen Katalog nach Gruppen mit Suche (planCatalog.ts).
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, CloudDownload, MessagesSquare, Search, Sparkles } from "lucide-react";
import { GROUPED, filterGroups } from "./planCatalog";
import { PixelButton } from "./PixelButton";
import { PlanInterview } from "./PlanInterview";
import {
  CHOICES, OPTIONAL, REQUIRED, emptyBauplan, fromWeb, isChosen, isComplete, mergeSuggestion, parseSuggestion, suggestionPrompt, toggleChoice,
  type Bauplan, type FieldKey,
} from "./bauplan";

type Field = { key: FieldKey; label: string; hint: string };

export function BauplanForm({ initial, onSave }: { initial: Bauplan; onSave: (bp: Bauplan) => Promise<void> }) {
  const [bp, setBp] = useState<Bauplan>(() => ({ ...emptyBauplan(), ...initial }));
  const [saving, setSaving] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [interview, setInterview] = useState(false);
  // Kurz ein Haken im Knopf, wenn die KI den Plan geschrieben hat
  const [planned, setPlanned] = useState(false);
  useEffect(() => {
    if (!planned) return;
    const t = setTimeout(() => setPlanned(false), 2500);
    return () => clearTimeout(t);
  }, [planned]);
  // Begründungen der KI pro Feld (aus dem Interview)
  const [reasons, setReasons] = useState<Partial<Record<FieldKey, string>>>({});
  const [search, setSearch] = useState<Partial<Record<FieldKey, string>>>({});
  const [openGroup, setOpenGroup] = useState<Record<string, boolean>>({});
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

  // Bauplan aus dem Web: füllt nur leere Felder, wie der KI-Vorschlag
  const importWeb = async () => {
    setError(""); setNote("");
    try {
      const next = mergeSuggestion(bp, fromWeb(await invoke("lenzo_blueprint")));
      const filled = [...REQUIRED, ...OPTIONAL].filter((f) => !bp[f.key].trim() && next[f.key].trim()).length;
      setBp(next);
      setNote(filled ? `${filled} Feld(er) aus deinem Bauplan auf lenzo.fun übernommen. Prüf sie, bevor du speicherst.` : "Nichts übernommen: Entweder ist dein Bauplan im Web leer, oder die Felder hier sind schon ausgefüllt.");
    } catch (err) { setError(String(err)); }
  };

  const renderField = (f: Field, required: boolean) => {
    const choice = CHOICES[f.key];
    const groups = GROUPED[f.key];
    const q = search[f.key] ?? "";
    return (
      <div key={f.key} className="plan-field">
        <span>{f.label} {required && <em>(Pflicht)</em>}{choice.multi && <small className="muted"> · mehrere möglich</small>}</span>
        <small className="muted">{f.hint}</small>
        {reasons[f.key] && <p className="plan-reason"><Sparkles size={12} aria-hidden="true" />{reasons[f.key]}</p>}
        <div className="choice-row">
          {choice.options.map((o) => {
            const on = isChosen(bp[f.key], o, choice.multi);
            return (
              <button key={o} type="button" aria-pressed={on} className={`choice ${on ? "on" : ""}`} onClick={() => set(f.key, toggleChoice(bp[f.key], o, choice.multi))}>{o}</button>
            );
          })}
        </div>
        {groups && (
          <div className="catalog">
            <label className="catalog-search"><Search size={13} aria-hidden="true" /><input value={q} onChange={(e) => setSearch({ ...search, [f.key]: e.target.value })} placeholder={`Alle ${groups.reduce((n, g) => n + g.options.length, 0)} Möglichkeiten durchsuchen`} /></label>
            {filterGroups(groups, q).map((g) => {
              const key = `${f.key}:${g.id}`;
              const chosen = g.options.filter((o) => isChosen(bp[f.key], o, true)).length;
              const open = q.trim() !== "" || !!openGroup[key];
              return (
                <div key={g.id} className="catalog-group">
                  <button type="button" className="catalog-head" aria-expanded={open} onClick={() => setOpenGroup({ ...openGroup, [key]: !openGroup[key] })}>
                    {g.label}<small className="muted">{g.options.length}</small>{chosen > 0 && <span className="badge">{chosen}</span>}
                  </button>
                  {open && (
                    <div className="choice-row">
                      {g.options.map((o) => {
                        const on = isChosen(bp[f.key], o, true);
                        return <button key={o} type="button" aria-pressed={on} className={`choice small ${on ? "on" : ""}`} onClick={() => set(f.key, toggleChoice(bp[f.key], o, true))}>{o}</button>;
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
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
        <div className="plan-ai-btns">
        <PixelButton onClick={() => setInterview(true)} title="Die KI stellt Rückfragen und schreibt den ganzen Plan">
          {planned ? <Check size={15} aria-hidden="true" /> : <MessagesSquare size={15} aria-hidden="true" />}Mit KI planen
        </PixelButton>
        <button type="button" className="ai-btn" onClick={() => void suggest()} disabled={thinking || !bp.idee.trim()} title={bp.idee.trim() ? "Die KI schlägt die leeren Felder vor" : "Erst die Idee angeben"}>
          <Sparkles size={15} /> {thinking ? "Denkt nach…" : "Leere Felder vorschlagen"}
        </button>
        <button type="button" className="ai-btn" onClick={() => void importWeb()} title="Deinen Bauplan von lenzo.fun in die leeren Felder holen (Lenzo-Konto nötig)">
          <CloudDownload size={15} /> Vom Web übernehmen
        </button>
        </div>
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
      {interview && (
        <PlanInterview idea={bp.idee} onClose={() => setInterview(false)} onDone={(plan, why) => {
          setBp((p) => ({ ...p, ...plan }));
          setReasons(why);
          setInterview(false);
          setPlanned(true);
          setNote("Die KI hat den Plan geschrieben. Prüf ihn, ändere, was nicht passt, und speichere dann.");
        }} />
      )}
    </div>
  );
}
