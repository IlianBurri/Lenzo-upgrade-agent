// «Mit KI planen»: du sagst, was du bauen willst und was dir wichtig ist. Die KI stellt in bis zu drei Runden
// Rückfragen mit Antworten zum Anklicken und schreibt danach den ganzen Plan. Kleines Fenster über Lenzo.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowRight, Check, LoaderCircle, Sparkles, X } from "lucide-react";
import type { Bauplan, FieldKey } from "./bauplan";
import { PixelButton } from "./PixelButton";
import { EXPERIENCE, MAX_ROUNDS, PRIORITY, STACK_GROUPS, interviewPrompt, parseInterview, type InterviewQuestion, type InterviewTurn, type Preferences } from "./planCatalog";

const LANG_PICKS = STACK_GROUPS.find((g) => g.id === "sprachen")!.options.slice(0, 12);

export function PlanInterview({ idea: initialIdea, onDone, onClose }: { idea: string; onDone: (plan: Partial<Bauplan>, reasons: Partial<Record<FieldKey, string>>) => void; onClose: () => void }) {
  const [idea, setIdea] = useState(initialIdea);
  const [prefs, setPrefs] = useState<Preferences>({ experience: "anfaenger", languages: [], priority: "schnell", notes: "" });
  const [turns, setTurns] = useState<InterviewTurn[]>([]);
  const [questions, setQuestions] = useState<InterviewQuestion[] | null>(null);
  const [answers, setAnswers] = useState<Record<number, string[]>>({});
  const [free, setFree] = useState<Record<number, string>>({});
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [busy, onClose]);

  const ask = async (allTurns: InterviewTurn[], nextRound: number) => {
    setBusy(true);
    setError("");
    try {
      const result = parseInterview(await invoke<string>("ai_suggest", { prompt: interviewPrompt(idea, prefs, allTurns, nextRound) }));
      if (result.kind === "plan") { onDone(result.plan, result.reasons); return; }
      setQuestions(result.questions);
      setAnswers({});
      setFree({});
      setRound(nextRound);
    } catch (e) { setError(String(e)); }
    setBusy(false);
  };

  const submitAnswers = () => {
    if (!questions) return;
    const added = questions.map((q, i) => ({ question: q.question, answer: [...(answers[i] ?? []), free[i]?.trim()].filter(Boolean).join(", ") || "egal, entscheide du" }));
    const all = [...turns, ...added];
    setTurns(all);
    void ask(all, round + 1);
  };
  const pick = (i: number, q: InterviewQuestion, o: string) => setAnswers((a) => {
    const cur = a[i] ?? [];
    return { ...a, [i]: q.multi ? (cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o]) : cur[0] === o ? [] : [o] };
  });

  return (
    <div className="agent-layer open wizard-layer">
      <div className="agent-backdrop" onClick={() => !busy && onClose()} />
      <section className="agent-window wizard" role="dialog" aria-modal="true" aria-label="Mit KI planen">
        <header className="wizard-head">
          <span className="personal-plus"><Sparkles size={20} aria-hidden="true" /></span>
          <div className="wizard-title"><b>Mit KI planen</b><small className="muted">{questions ? `Rückfragen, Runde ${round} von ${MAX_ROUNDS}` : "Erzähl kurz, was du vorhast"}</small></div>
          <button className="icon-btn" aria-label="Schliessen" disabled={busy} onClick={onClose}><X size={16} /></button>
        </header>

        <div className="wizard-body" key={round}>
          {!questions ? (
            <>
              <label className="field">Was willst du bauen?
                <textarea autoFocus rows={3} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="z. B. Eine App, mit der Gäste in meinem Café einen Tisch reservieren und vorbestellen." />
              </label>
              <div className="pref-row"><span>Erfahrung</span>
                <div className="segmented">{EXPERIENCE.map(([v, l]) => <button key={v} className={prefs.experience === v ? "on" : ""} onClick={() => setPrefs({ ...prefs, experience: v })}>{l}</button>)}</div>
              </div>
              <div className="pref-row"><span>Wichtig</span>
                <div className="segmented">{PRIORITY.map(([v, l]) => <button key={v} className={prefs.priority === v ? "on" : ""} onClick={() => setPrefs({ ...prefs, priority: v })}>{l}</button>)}</div>
              </div>
              <span className="field-label">Sprachen, die du magst oder kennst <small className="muted">(optional)</small></span>
              <div className="choice-row">
                {LANG_PICKS.map((l) => {
                  const on = prefs.languages.includes(l);
                  return <button key={l} className={`choice ${on ? "on" : ""}`} aria-pressed={on} onClick={() => setPrefs({ ...prefs, languages: on ? prefs.languages.filter((x) => x !== l) : [...prefs.languages, l] })}>{l}</button>;
                })}
              </div>
              <label className="field">Sonst noch etwas? <small className="muted">(optional)</small>
                <input value={prefs.notes} onChange={(e) => setPrefs({ ...prefs, notes: e.target.value })} placeholder="z. B. Soll auf meinem Handy laufen, ich habe schon eine Domain" />
              </label>
            </>
          ) : (
            questions.map((q, i) => (
              <div key={i} className="interview-q">
                <b>{q.question}</b>{q.multi && <small className="muted"> · mehrere möglich</small>}
                <div className="choice-row">
                  {q.options.map((o) => {
                    const on = (answers[i] ?? []).includes(o);
                    return <button key={o} className={`choice ${on ? "on" : ""}`} aria-pressed={on} onClick={() => pick(i, q, o)}>{o}</button>;
                  })}
                </div>
                <input value={free[i] ?? ""} onChange={(e) => setFree({ ...free, [i]: e.target.value })} placeholder="Oder eigene Antwort" />
              </div>
            ))
          )}
          {busy && <div className="interview-busy"><LoaderCircle size={18} className="spin" aria-hidden="true" /><span className="thinking-text">{questions ? "Die KI denkt über deine Antworten nach" : "Die KI liest deine Idee"}</span><span className="dots" aria-hidden="true"><i /><i /><i /></span></div>}
          {error && <p className="error">{error}</p>}
        </div>

        <footer className="wizard-foot">
          {questions && <button className="link-btn" disabled={busy} onClick={() => void ask(turns, MAX_ROUNDS)}>Keine Fragen mehr, Plan schreiben</button>}
          <span className="spacer" />
          <PixelButton busy={busy} disabled={!questions && !idea.trim()} onClick={() => (questions ? submitAnswers() : void ask([], 1))}>
            {!questions ? <>Los geht's<ArrowRight size={15} aria-hidden="true" /></>
              : round >= MAX_ROUNDS - 1 ? <><Check size={15} aria-hidden="true" />Plan schreiben</>
              : <>Weiter<ArrowRight size={15} aria-hidden="true" /></>}
          </PixelButton>
        </footer>
      </section>
    </div>
  );
}
