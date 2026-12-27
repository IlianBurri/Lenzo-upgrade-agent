// Schritte zum Mitverfolgen im Chat (Regeln in steps.ts): eine Zeile pro Schritt, ein Klick zeigt Dateien, Befehl und Ausgabe.
import { useState, type ReactNode } from "react";
import { Check, ChevronRight, CircleAlert, CircleSlash, LoaderCircle, ShieldAlert, ShieldCheck, ShieldX, TriangleAlert } from "lucide-react";
import { Markdown } from "./Markdown";
import { proofText, type Proof } from "./proof";
import { rowMeta, rowPeek, rowState, rowTitle, type Row, type StepData, type StepRow } from "./steps";
import { t } from "./i18n";

/** So viele Zeilen sind offen sichtbar, ältere stehen hinter einem Knopf */
const SHOWN = 8;

const ICON = { laeuft: LoaderCircle, ok: Check, fehler: CircleAlert, unterbrochen: CircleSlash, abgelehnt: ShieldX, gesperrt: ShieldX, wartet: ShieldAlert } as const;

function Line({ state, icon: Icon, title, peek, meta, said, children }: { state: string; icon: typeof Check; title: string; peek?: string; meta: string; said?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={`step-row is-${state}`}>
      <button type="button" className="step-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon size={15} className={state === "laeuft" ? "spin" : undefined} aria-hidden="true" />
        <span className="step-main">
          <span className="step-title"><b>{title}</b>{peek && <code>{peek}</code>}</span>
          {said && !open && <span className="step-said">{said}</span>}
        </span>
        {meta && <span className="step-meta">{meta}</span>}
        <ChevronRight size={14} className="step-caret" aria-hidden="true" />
      </button>
      {open && <div className="step-body">{children}</div>}
    </li>
  );
}

function Detail({ step: s, one, inCopy, onShow }: { step: StepData; /** Einziger Schritt der Zeile: sein Zustand steht schon oben */ one: boolean; inCopy: (path: string) => boolean; onShow: (path: string) => void }) {
  return (
    <div className="step-detail">
      {s.about && <p>{s.about}</p>}
      {s.files && (
        <ul className="step-files">
          {s.files.map((f) => (
            <li key={f.path}><code>{f.path}</code>{f.neu && <small>{t("neu")}</small>}{f.weg && <small>{t("gelöscht")}</small>}
              {s.tool !== "Read" && inCopy(f.path) && <button type="button" onClick={() => onShow(f.path)}>{t("Ganze Änderung ansehen")}</button>}
            </li>
          ))}
        </ul>
      )}
      {s.command && <pre>{s.command}</pre>}
      {s.target && <p className="step-target">{s.target}</p>}
      {s.lines && <pre className="step-diff">{s.lines.split("\n").map((l, i) => <span key={i} className={l.startsWith("+") ? "plus" : l.startsWith("-") ? "minus" : undefined}>{l || " "}</span>)}</pre>}
      {s.out && <pre className="step-out">{s.out}</pre>}
      {!one && s.state === "fehler" && !s.code && <small>{t("hat nicht geklappt")}</small>}
      {!one && s.state === "unterbrochen" && <small>{t("unterbrochen")}</small>}
      {!!s.code && <small>{t("Beendet mit Code {n}", { n: s.code })}</small>}
      {s.cut && <small>{t("Gekürzt, das ist nur ein Auszug.")}</small>}
    </div>
  );
}

function Step({ row, inCopy, onShow }: { row: StepRow; inCopy: (path: string) => boolean; onShow: (path: string) => void }) {
  const state = rowState(row);
  // Erlaubt heisst nur, dass du Ja gesagt hast. Das Schild steht erst da, wenn der Schritt auch geklappt hat.
  const icon = state === "ok" && row.how ? ShieldCheck : ICON[state];
  return (
    <Line state={state} icon={icon} title={rowTitle(row)} peek={rowPeek(row)} meta={rowMeta(row)} said={row.why.replace(/[*_`#]/g, "").split("\n").find((l) => l.trim())}>
      {row.why && <Markdown className="step-why md" text={row.why} />}
      {row.steps.map((s) => <Detail key={s.id} step={s} one={row.steps.length === 1} inCopy={inCopy} onShow={onShow} />)}
    </Line>
  );
}

export function StepList({ rows, textOf, render, inCopy, onShow }: {
  rows: Row[];
  textOf: (index: number) => string;
  /** Einträge, die kein Schritt sind, zeigt der Chat wie bisher */
  render: (index: number) => ReactNode;
  /** Liegt die Datei noch auf der Karte zum Übernehmen? */
  inCopy: (path: string) => boolean;
  onShow: (path: string) => void;
}) {
  const [all, setAll] = useState(false);
  const hidden = all || rows.length <= SHOWN + 1 ? 0 : rows.length - SHOWN;
  return (
    <ul className="step-list">
      {hidden > 0 && <li><button type="button" className="step-more" onClick={() => setAll(true)}>{t("{n} frühere Schritte zeigen", { n: hidden })}</button></li>}
      {rows.slice(hidden).map((r) => r.type === "step" ? <Step key={r.key} row={r} inCopy={inCopy} onShow={onShow} />
        : <li key={r.key} className="step-note">{r.type === "text" ? <Markdown className="step-why md" text={textOf(r.key)} /> : render(r.key)}</li>)}
    </ul>
  );
}

/** Prüfung, die Lenzo selbst ausgeführt hat, nicht der Agent */
export function CheckRow({ proof: p }: { proof: Proof }) {
  const state = p.state === "gut" ? "ok" : p.state === "rot" ? "rot" : "vorher";
  return (
    <ul className="step-list step-check">
      <Line state={state} icon={state === "ok" ? Check : TriangleAlert} title={t("Von Lenzo geprüft")} meta={proofText(p).title}>
        <div className="step-detail">
          {p.check && <pre>{p.check.command}</pre>}
          {p.output && <pre className="step-out">{p.output}</pre>}
        </div>
      </Line>
    </ul>
  );
}
