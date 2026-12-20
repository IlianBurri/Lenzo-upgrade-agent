// Ausschnitte der Lenzo-App, gebaut statt fotografiert: Aufbau und Wörter wie in der Desktop-App, Texte aus copy.ts.
// So sehen sie in jeder Sprache und in hell wie dunkel scharf aus, und neue Sprachen brauchen keine neuen Bilder.
// Projekt, Agenten und Auftrag sind ein Beispiel. Die Ausschnitte in den Karten spielen kleine Szenen ab (useScene).
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Copy, MockKind } from "./copy";
import { Icon } from "./mock";

type Ui = Copy["ui"];

const AGENTS: Record<string, string> = { Noah: "#e0a65a", Mila: "#5aa6e0", Tom: "#9a7ee0", Rita: "#5ec48f" };

const Avatar = ({ name, size = 18 }: { name: string; size?: number }) => (
  <span className="mk-avatar" style={{ width: size, height: size, background: AGENTS[name] ?? "#888", fontSize: size * 0.55 }} aria-hidden="true">{name[0]}</span>
);

/** Fenster wie auf dem Mac: Titelleiste mit den drei Punkten */
export function Window({ title, children, label }: { title: string; children: ReactNode; label: string }) {
  return (
    <div className="lz-window" role="img" aria-label={label}>
      <div className="lz-window__bar" aria-hidden="true"><i /><i /><i /><span>{title}</span></div>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

/** Zustand als Punkt mit Wort, wie in der App: gelb braucht dich, blau arbeitet, grün fertig */
type MarkKind = "frage" | "arbeitet" | "fertig";
const Mark = ({ kind, text }: { kind?: MarkKind; text?: string }) =>
  kind && text ? <em className={`mk-mark mk-mark--${kind}`}><i />{text}</em> : null;

/** Zeile in der Seitenleiste: Agent mit Rolle oder Zustand */
const Person = ({ name, note, mark, kind, on }: { name: string; note?: string; mark?: string; kind?: MarkKind; on?: boolean }) => (
  <div className={`mk-side__row mk-side__person${on ? " is-on" : ""}`}>
    <Avatar name={name} /><span>{name}{note && <small>{note}</small>}</span><Mark kind={kind} text={mark} />
  </div>
);

/** Karte mit geänderten Dateien, wie nach der Arbeit eines Agenten in eigener Kopie */
/** `step` für die Szene in der Karte: 0 leer, 1 Dateien, 2 Zeilen, 3 übernommen. Ohne `step` alles fertig. */
function ChangeCard({ ui, diff = false, step = 2 }: { ui: Ui; diff?: boolean; step?: number }) {
  const shown = (from: number) => (step >= from ? " is-in" : " is-out");
  return (
    <div className={`mk-change${step >= 3 ? " is-taken" : ""}`}>
      <div className="mk-change__head"><Icon name="branch" size={14} /><b>{ui.changed}</b><small>{step >= 3 ? ui.takenOver : ui.notYet}</small></div>
      <ul>
        <li className={`mk-step${shown(1)}`}><Icon name="chevron" size={12} /><code>src/api/checkout.ts</code><span><ins>+3</ins><del>−0</del></span></li>
        <li className={`mk-step mk-step--2${shown(1)}`}><Icon name="chevron" size={12} /><code>src/lib/rate-limit.ts</code><span><small>{ui.isNew}</small><ins>+24</ins><del>−0</del></span></li>
        <li className={`mk-step mk-step--3${shown(1)}`}><Icon name="chevron" size={12} /><code>README.md</code><span><ins>+4</ins><del>−1</del></span></li>
      </ul>
      {diff && (
        <pre className="mk-diff">
          <span>{"  checkout.post(\"/\", async (req, res) => {"}</span>
          <ins className={`mk-step${shown(2)}`}>{"+   const wait = limit.hit(req.ip);"}</ins>
          <ins className={`mk-step mk-step--2${shown(2)}`}>{"+   if (wait) return res.set(\"Retry-After\", wait).status(429).end();"}</ins>
          <span>{"    const order = await createOrder(req.body);"}</span>
        </pre>
      )}
      <div className="mk-change__actions">
        <span className={`mk-btn mk-btn--primary${step === 2 ? " is-cue" : ""}${step >= 3 ? " is-pressed" : ""}`}><Icon name="check" size={13} />{ui.takeOver}</span>
        <span className="mk-btn">{ui.discard}</span>
      </div>
    </div>
  );
}

/** Das ganze App-Fenster für den Titel: Seitenleiste mit «Braucht dich», Projektleiste, Chat mit Mila, Eingabe */
export function AppWindow({ ui, label }: { ui: Ui; label: string }) {
  return (
    <Window title="Lenzo" label={label}>
      <div className="mk-app">
        <aside className="mk-side">
          <span className="mk-side__new"><Icon name="edit" size={14} />{ui.newSession}</span>
          <div className="mk-side__row"><Icon name="spark" size={14} />{ui.skills}</div>
          <div className="mk-side__row"><Icon name="clock" size={14} />{ui.automations}</div>
          <p className="mk-side__title">{ui.inboxTitle}<span className="mk-count">1</span></p>
          <div className="mk-need">
            <span className="mk-need__who"><i /><b>Rita</b><span>app</span><small>{ui.question}</small></span>
            <span className="mk-need__text">{ui.q1}</span>
          </div>
          <p className="mk-side__title">{ui.projects}<Icon name="plus" size={13} /></p>
          <div className="mk-side__row mk-side__project is-closed"><Icon name="chevron" size={11} />app</div>
          <div className="mk-side__row mk-side__project"><Icon name="chevron" size={11} />shop</div>
          <div className="mk-side__row mk-side__person"><Icon name="chat" size={14} /><span>{ui.general}</span></div>
          <Person name="Noah" note={ui.manager} />
          <Person name="Mila" kind="fertig" mark={ui.done} on />
          <Person name="Tom" kind="arbeitet" mark={ui.working} />
          <div className="mk-side__foot">
            <div className="mk-side__row"><Icon name="search" size={14} /><span>{ui.search}</span><kbd>{ui.searchKey}</kbd></div>
            <div className="mk-side__row"><Icon name="user" size={14} /><span>{ui.you}</span><Icon name="gear" size={14} /></div>
          </div>
        </aside>
        <div className="mk-chat">
          <div className="mk-pbar">
            <span className="mk-pbar__project"><i className="mk-pbar__dot mk-mark--arbeitet" /><b>shop</b><Icon name="down" size={13} /></span>
            <span className="mk-pbar__branch"><Icon name="branch" size={12} />{ui.branch}<small>3</small></span>
            <span className="mk-pbar__sep" />
            <span className="mk-pbar__agent mk-pbar__agent--calm"><Avatar name="Noah" size={16} />Noah</span>
            <span className="mk-pbar__agent is-on"><Avatar name="Mila" size={16} />Mila<Mark kind="fertig" text={ui.done} /></span>
            <span className="mk-pbar__agent"><Avatar name="Tom" size={16} />Tom<Mark kind="arbeitet" text={ui.working} /></span>
          </div>
          <div className="mk-chat__head"><Avatar name="Mila" size={22} /><div><b>Mila</b><small className="mk-mark mk-mark--fertig"><i />{ui.statusDone}</small></div><span className="mk-chat__panel"><Icon name="panel" size={15} /></span></div>
          <div className="mk-chat__log">
            <div className="mk-msg mk-msg--you"><small>{ui.taskFrom}</small><p>{ui.task}</p></div>
            <div className="mk-msg">
              <span className="mk-steps"><Icon name="check" size={12} />{ui.worked}<Icon name="chevron" size={11} /></span>
              <p>{ui.reply}</p>
              <ChangeCard ui={ui} />
            </div>
          </div>
          <div className="mk-composer"><p>{ui.composer}</p><div><Icon name="plus" size={16} /><span className="mk-learn"><Icon name="cap" size={13} />{ui.learn}</span><span className="mk-send"><Icon name="up" size={14} /></span></div></div>
        </div>
      </div>
    </Window>
  );
}

/** Kleine Ausschnitte für die Karten */
/**
 * Kleine Szene in einer Karte: zählt Schritte hoch, solange die Karte im Bild ist, und fängt dann von vorne an.
 * Vor dem Start, ohne Skript und bei reduzierter Bewegung bleibt das fertige Bild (`rest`) stehen.
 */
function useScene(count: number, rest: number, ms = 1500) {
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(rest);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    let timer = 0;
    const io = new IntersectionObserver(([e]) => {
      clearInterval(timer);
      if (!e.isIntersecting) return;
      setStep(0);
      timer = window.setInterval(() => setStep((s) => (s + 1) % count), ms);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); clearInterval(timer); };
  }, [count, ms]);
  return [ref, step] as const;
}

const show = (on: boolean) => (on ? " is-in" : " is-out");

/** Manager verteilt: Auftrag an Mila geht raus, Auftrag an Tom wartet, du gibst ihn frei */
function Handover({ ui }: { ui: Ui }) {
  const [ref, step] = useScene(6, 3);
  return (
    <div className="mk-part" aria-hidden="true" ref={ref}>
      <div className="mk-msg"><span className="mk-who"><Avatar name="Noah" />Noah</span><p>{ui.handoverAsk}</p></div>
      <div className={`mk-handover mk-step${show(step >= 1)}${step >= 2 ? " is-done" : ""}`}>
        <Avatar name="Mila" /><span>{ui.sent}</span>{step >= 2 ? <Icon name="check" size={14} /> : <i className="mk-dots" />}
      </div>
      <div className={`mk-handover mk-step${show(step >= 3)}${step >= 5 ? " is-done" : " is-wait"}`}>
        <Avatar name="Tom" /><span>{step >= 5 ? ui.sent2 : ui.waits}</span>
        {step >= 5 ? <Icon name="check" size={14} /> : <span className={`mk-btn mk-btn--primary${step === 3 ? " is-cue" : ""}${step === 4 ? " is-pressed" : ""}`}>{ui.approve}</span>}
      </div>
    </div>
  );
}

/** Wichtiger Befehl: wird eingetippt, wartet auf dich, du erlaubst */
function Approval({ ui }: { ui: Ui }) {
  const [ref, step] = useScene(5, 2);
  return (
    <div className="mk-part" aria-hidden="true" ref={ref}>
      <div className={`mk-approval${step >= 4 ? " is-allowed" : ""}`}>
        <div className="mk-approval__head"><Icon name="shield" size={15} /><b>{ui.approvalTitle}</b><em>{ui.always}</em></div>
        <code><span key={step >= 1 ? "a" : "b"} className={step === 1 ? "mk-type" : step === 0 ? "mk-type is-empty" : ""}>git push origin main</span></code>
        <div className="mk-change__actions">
          {step >= 4
            ? <span className="mk-allowed"><Icon name="check" size={13} />{ui.allowed}</span>
            : <><span className={`mk-btn mk-btn--primary${step === 2 ? " is-cue" : ""}${step === 3 ? " is-pressed" : ""}`}>{ui.allow}</span><span className="mk-btn">{ui.deny}</span></>}
        </div>
      </div>
    </div>
  );
}

/** Eigene Kopie: Dateien und Zeilen erscheinen, du übernimmst */
function Copy({ ui }: { ui: Ui }) {
  const [ref, step] = useScene(5, 2);
  return <div className="mk-part" aria-hidden="true" ref={ref}><ChangeCard ui={ui} diff step={Math.min(step, 3)} /></div>;
}

/** Fragen kommen an, du antwortest Rita, ihre Frage ist erledigt */
function Inbox({ ui }: { ui: Ui }) {
  const [ref, step] = useScene(6, 2);
  const open = step === 0 ? 0 : step === 1 ? 1 : step >= 5 ? 1 : 2;
  return (
    <div className="mk-part" aria-hidden="true" ref={ref}>
      <p className="mk-inbox__title"><Icon name="inbox" size={14} />{ui.inboxTitle}<span key={open} className="mk-count">{open}</span></p>
      {([["Rita", "app", ui.q1, 1], ["Tom", "shop", ui.q2, 2]] as const).map(([who, project, q, at]) => (
        <div key={who} className={`mk-inbox mk-step${show(step >= at && !(who === "Rita" && step >= 5))}`}>
          <span className="mk-who"><Avatar name={who} />{who}<small>{project}</small><em className="mk-inbox__kind">{ui.question}</em></span>
          <p>{q}</p>
          <div className="mk-inbox__answer">
            {who === "Rita" && step >= 3
              ? <span key="r" className="mk-reply"><span className={step === 3 ? "mk-type" : ""}>{ui.reply1}</span></span>
              : <span>{ui.answer}</span>}
            <span className={`mk-btn${who === "Rita" && step === 4 ? " mk-btn--primary is-pressed" : ""}`}>{ui.send}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

export function MockPart({ kind, ui }: { kind: MockKind; ui: Ui }) {
  if (kind === "handover") return <Handover ui={ui} />;
  if (kind === "approval") return <Approval ui={ui} />;
  if (kind === "copy") return <Copy ui={ui} />;
  return <Inbox ui={ui} />;
}
