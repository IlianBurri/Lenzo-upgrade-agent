// Übung im Lernmodus: die Vorlage mit Lücken zum Ausfüllen, dazu Prüfen, Tipp und Lösung (Regeln in learn.ts).
import { useMemo, useState } from "react";
import { CircleCheck, GraduationCap, LoaderCircle } from "lucide-react";
import { isFilled, pieces, type Exercise } from "./learn";
import { t } from "./i18n";

export type ExerciseAction = "pruefen" | "tipp" | "loesung";

export function ExerciseCard({ exercise: e, busy, current, onSave, onAct }: {
  exercise: Exercise;
  /** Der Agent arbeitet gerade */
  busy: boolean;
  /** Nur die neueste Übung lässt sich bearbeiten */
  current: boolean;
  onSave: (answers: string[]) => void;
  onAct: (what: ExerciseAction, answers: string[]) => void;
}) {
  const parts = useMemo(() => pieces(e.code), [e.code]);
  const [answers, setAnswers] = useState<string[]>(() => parts.flatMap((p) => (p.gap ? [e.answers[p.n] ?? ""] : [])));
  const [doing, setDoing] = useState<ExerciseAction | null>(null);
  const open = e.state === "offen" && current, many = answers.length > 1;
  const set = (n: number, v: string) => setAnswers((a) => a.map((x, i) => (i === n ? v : x)));
  const act = (what: ExerciseAction) => { setDoing(what); onAct(what, answers); };
  const label = (n: number) => (many ? t("Lücke {n}", { n: n + 1 }) : t("Dein Code"));
  const spin = (what: ExerciseAction) => busy && doing === what && <LoaderCircle size={14} className="spin" aria-hidden="true" />;
  return (
    <section className={`exercise is-${e.state}`} aria-label={t("Übung: {title}", { title: e.title })}>
      <header>
        {e.state === "richtig" ? <CircleCheck size={16} aria-hidden="true" /> : <GraduationCap size={16} aria-hidden="true" />}
        <b>{e.title}</b>{e.file && <span className="muted">{e.file}</span>}
        {e.state !== "offen" && <span className="exercise-state">{e.state === "richtig" ? t("Gelöst") : t("Lösung angesehen")}</span>}
      </header>
      <p>{e.task}</p>
      <div className="exercise-code">
        {parts.map((p, i) => !p.gap ? <span key={i}>{p.text}</span> : p.block ? (
          <textarea key={i} className="exercise-gap" style={{ marginLeft: `${p.indent.replace(/\t/g, "  ").length}ch` }} rows={Math.max(2, answers[p.n].split("\n").length)} value={answers[p.n]} readOnly={!open} spellCheck={false}
            placeholder={label(p.n)} aria-label={label(p.n)} onChange={(ev) => set(p.n, ev.target.value)} onBlur={() => onSave(answers)}
            onKeyDown={(ev) => {
              // Tab rückt ein wie im Editor. Mit Umschalt+Tab kommt man aus dem Feld.
              if (ev.key !== "Tab" || ev.shiftKey || !open) return;
              ev.preventDefault();
              ev.currentTarget.setRangeText("  ", ev.currentTarget.selectionStart, ev.currentTarget.selectionEnd, "end");
              set(p.n, ev.currentTarget.value);
            }} />
        ) : (
          <input key={i} className="exercise-gap" style={{ width: `${Math.max(12, answers[p.n].length + 2)}ch` }} value={answers[p.n]} readOnly={!open} spellCheck={false} autoComplete="off"
            placeholder={label(p.n)} aria-label={label(p.n)} onChange={(ev) => set(p.n, ev.target.value)} onBlur={() => onSave(answers)}
            onKeyDown={(ev) => { if (ev.key === "Enter" && !busy && open && isFilled(e, answers)) { ev.preventDefault(); act("pruefen"); } }} />
        ))}
      </div>
      {open && (
        <div className="exercise-actions">
          <button type="button" className="primary-btn with-icon" disabled={busy || !isFilled(e, answers)} onClick={() => act("pruefen")}>{spin("pruefen")}{e.tries ? t("Nochmals prüfen") : t("Prüfen")}</button>
          <button type="button" className="with-icon" disabled={busy} onClick={() => act("tipp")}>{spin("tipp")}Tipp</button>
          <button type="button" className="with-icon" disabled={busy} onClick={() => act("loesung")}>{spin("loesung")}{t("Lösung zeigen")}</button>
          {e.tries > 0 && <span className="muted">{e.tries} {e.tries === 1 ? "Versuch" : "Versuche"}</span>}
        </div>
      )}
    </section>
  );
}
