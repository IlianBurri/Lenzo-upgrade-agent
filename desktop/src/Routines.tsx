// Routinen im Browser-Reiter: aufzeichnen, Schritte prüfen und Felder setzen, speichern, abspielen.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Braces, Circle, Play, Square, Trash2, X } from "lucide-react";
import { describeStep, fieldsOf, makeField, newRoutine, tidy, type Routine, type Step } from "./routine";
import { ask as askUser } from "./Ask";
import { t } from "./i18n";

export function Routines({ browserOpen }: { browserOpen: boolean }) {
  const [list, setList] = useState<Routine[]>([]);
  const [recording, setRecording] = useState(false);
  const [count, setCount] = useState(0);
  const [draft, setDraft] = useState<{ name: string; note: string; steps: Step[] } | null>(null);
  const [fieldAt, setFieldAt] = useState<{ index: number; name: string } | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [ask, setAsk] = useState<Routine | null>(null);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = () => invoke<Routine[]>("routines_list").then(setList, () => setList([]));
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    const un = listen<{ count: number }>("browser-record", ({ payload }) => setCount(payload.count));
    return () => { un.then((f) => f()); };
  }, []);
  const run = (f: () => Promise<unknown>) => { setError(""); setMsg(""); f().catch((e) => setError(String(e instanceof Error ? e.message : e))); };

  const start = () => run(async () => { await invoke("browser_record_start"); setRecording(true); setCount(1); setDraft(null); });
  const stop = () => run(async () => {
    const steps = tidy(await invoke<Step[]>("browser_record_stop"));
    setRecording(false);
    setDraft({ name: "", note: "", steps });
  });
  const save = () => run(async () => {
    if (!draft) return;
    if (!draft.name.trim()) throw new Error(t("Gib der Routine einen Namen."));
    if (list.some((r) => r.name.toLowerCase() === draft.name.trim().toLowerCase())) throw new Error("Diesen Namen gibt es schon.");
    await invoke("routines_save", { list: [...list, newRoutine(draft.name, draft.steps, draft.note)] });
    setDraft(null);
    await load();
    setMsg(t("Routine «{name}» gespeichert. Agenten können sie jetzt auch abspielen.", { name: draft.name.trim() }));
  });
  const remove = (name: string) => run(async () => {
    if (!(await askUser(t("Routine «{name}» löschen?", { name }), { danger: true, ok: t("Löschen") }))) return;
    await invoke("routines_save", { list: list.filter((r) => r.name !== name) });
    await load();
  });
  const play = (r: Routine, vals: Record<string, string>) => run(async () => {
    setAsk(null);
    setPlaying(r.name);
    try { setMsg(await invoke<string>("browser_routine_run", { name: r.name, steps: r.steps, values: vals })); }
    finally { setPlaying(null); }
  });

  return (
    <section className="routines" aria-label="Routinen">
      <div className="routines-head">
        <h3 className="browser-h">Routinen</h3>
        <span className="spacer" />
        {recording
          ? <button className="danger with-icon" onClick={stop}><Square size={13} fill="currentColor" aria-hidden="true" />Aufnahme beenden ({count})</button>
          : <button className="with-icon" disabled={!browserOpen || !!playing} title={browserOpen ? t("Klick dich im Browser durch, Lenzo merkt sich die Schritte") : t("Öffne zuerst die Seite, auf der die Routine beginnt")} onClick={start}>
              <Circle size={12} fill="#ff3b30" color="#ff3b30" aria-hidden="true" />Aufzeichnen
            </button>}
      </div>
      {recording && <p className="muted routines-note">{t("Lenzo zeichnet auf. Passwörter und Zahlungsdaten werden nie gespeichert, die gibst du beim Abspielen selbst ein.")}</p>}
      {msg && <p className="ok-msg">{msg}</p>}
      {error && <p className="error">{error}</p>}

      {draft && (
        <div className="routine-draft">
          <div className="routine-draft-fields">
            <input autoFocus value={draft.name} placeholder={t("Name, z. B. Monatsbericht holen")} aria-label={t("Name der Routine")} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <input value={draft.note} placeholder={t("Wofür? (optional, hilft den Agenten)")} aria-label={t("Beschreibung")} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
          </div>
          <ol className="routine-steps">
            {draft.steps.map((s, i) => (
              <li key={i}>
                <span>{describeStep(s)}</span>
                {fieldAt?.index === i ? (
                  <form className="routine-field" onSubmit={(e) => { e.preventDefault(); setDraft({ ...draft, steps: makeField(draft.steps, i, fieldAt.name) }); setFieldAt(null); }}>
                    <input autoFocus value={fieldAt.name} placeholder={t("Feldname, z. B. monat")} aria-label={t("Feldname")} onChange={(e) => setFieldAt({ index: i, name: e.target.value })} />
                    <button disabled={!fieldAt.name.trim()}>OK</button>
                  </form>
                ) : ((s.a === "type" && !s.secret) || s.a === "select") && (
                  <button className="icon-btn" title={t("Wert beim Abspielen jedes Mal abfragen (Feld)")} aria-label={t("Als Feld")} onClick={() => setFieldAt({ index: i, name: "" })}><Braces size={14} /></button>
                )}
                <button className="icon-btn" title={t("Schritt entfernen")} aria-label={t("Schritt entfernen")} onClick={() => setDraft({ ...draft, steps: draft.steps.filter((_, j) => j !== i) })}><X size={14} /></button>
              </li>
            ))}
          </ol>
          {fieldsOf(draft.steps).length > 0 && <p className="muted">Felder: {fieldsOf(draft.steps).join(", ")}</p>}
          <div className="routine-actions">
            <button onClick={() => setDraft(null)}>Verwerfen</button>
            <button className="primary-btn" disabled={!draft.steps.length} onClick={save}>Speichern</button>
          </div>
        </div>
      )}

      {list.length === 0 && !draft && !recording && <p className="muted">{t("Noch keine Routinen. Öffne eine Seite und klick auf «Aufzeichnen».")}</p>}
      <ul className="routine-list">
        {list.map((r) => (
          <li key={r.name}>
            <div className="routine-info"><b>{r.name}</b><small className="muted">{r.note ? `${r.note} · ` : ""}{r.steps.length} Schritte{r.fields.length ? ` · Felder: ${r.fields.join(", ")}` : ""}</small></div>
            {playing === r.name
              ? <button className="danger with-icon" onClick={() => void invoke("browser_routine_stop")}><Square size={12} fill="currentColor" aria-hidden="true" />Stoppen</button>
              : <button className="primary-btn with-icon" disabled={!!playing || recording} onClick={() => (r.fields.length ? (setValues({}), setAsk(r)) : play(r, {}))}><Play size={13} aria-hidden="true" />Abspielen</button>}
            <button className="icon-btn" title={t("Löschen")} aria-label={t("{name} löschen", { name: r.name })} disabled={!!playing} onClick={() => remove(r.name)}><Trash2 size={14} /></button>
            {ask?.name === r.name && (
              <form className="routine-ask" onSubmit={(e) => { e.preventDefault(); play(r, values); }}>
                {r.fields.map((f, i) => <label key={f} className="field">{f}<input autoFocus={i === 0} value={values[f] ?? ""} onChange={(e) => setValues({ ...values, [f]: e.target.value })} /></label>)}
                <div className="routine-actions"><button type="button" onClick={() => setAsk(null)}>Abbrechen</button><button className="primary-btn" disabled={r.fields.some((f) => !values[f]?.trim())}>Los</button></div>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
