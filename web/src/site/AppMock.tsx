// Ausschnitte der Lenzo-App, gebaut statt fotografiert: Aufbau und Wörter wie in der Desktop-App, Texte aus copy.ts.
// So sehen sie in jeder Sprache und in hell wie dunkel scharf aus, und neue Sprachen brauchen keine neuen Bilder.
// Projekt, Agenten und Auftrag sind ein Beispiel.
import type { ReactNode } from "react";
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

/** Zeile in der Seitenleiste: Agent mit Rolle oder Zustand */
const Person = ({ name, note, mark, on }: { name: string; note?: string; mark?: string; on?: boolean }) => (
  <div className={`mk-side__row mk-side__person${on ? " is-on" : ""}`}>
    <Avatar name={name} /><span>{name}{note && <small>{note}</small>}</span>{mark && <em>{mark}</em>}
  </div>
);

/** Karte mit geänderten Dateien, wie nach der Arbeit eines Agenten in eigener Kopie */
function ChangeCard({ ui, diff = false }: { ui: Ui; diff?: boolean }) {
  return (
    <div className="mk-change">
      <div className="mk-change__head"><Icon name="branch" size={14} /><b>{ui.changed}</b><small>{ui.notYet}</small></div>
      <ul>
        <li><Icon name="chevron" size={12} /><code>src/api/checkout.ts</code><span><ins>+3</ins><del>−0</del></span></li>
        <li><Icon name="chevron" size={12} /><code>src/lib/rate-limit.ts</code><span><small>{ui.isNew}</small><ins>+24</ins><del>−0</del></span></li>
        <li><Icon name="chevron" size={12} /><code>README.md</code><span><ins>+4</ins><del>−1</del></span></li>
      </ul>
      {diff && (
        <pre className="mk-diff">
          <span>{"  checkout.post(\"/\", async (req, res) => {"}</span>
          <ins>{"+   const wait = limit.hit(req.ip);"}</ins>
          <ins>{"+   if (wait) return res.set(\"Retry-After\", wait).status(429).end();"}</ins>
          <span>{"    const order = await createOrder(req.body);"}</span>
        </pre>
      )}
      <div className="mk-change__actions"><span className="mk-btn mk-btn--primary"><Icon name="check" size={13} />{ui.takeOver}</span><span className="mk-btn">{ui.discard}</span></div>
    </div>
  );
}

/** Das ganze App-Fenster für den Titel: Seitenleiste, Chat mit Mila, Karte mit Änderungen, Eingabe */
export function AppWindow({ ui, label }: { ui: Ui; label: string }) {
  return (
    <Window title="Lenzo" label={label}>
      <div className="mk-app">
        <aside className="mk-side">
          <span className="mk-side__new"><Icon name="edit" size={14} />{ui.newSession}</span>
          <div className="mk-side__row"><Icon name="spark" size={14} />{ui.skills}</div>
          <div className="mk-side__row"><Icon name="clock" size={14} />{ui.automations}</div>
          <p className="mk-side__title">{ui.projects}</p>
          <div className="mk-side__row mk-side__project"><Icon name="chevron" size={11} />app</div>
          <Person name="Rita" mark={ui.needsYou} />
          <div className="mk-side__row mk-side__project"><Icon name="chevron" size={11} />shop</div>
          <div className="mk-side__row mk-side__person"><Icon name="chat" size={14} /><span>{ui.general}</span></div>
          <Person name="Noah" note={ui.manager} />
          <Person name="Mila" on />
          <Person name="Tom" mark={ui.working} />
          <div className="mk-side__foot"><Icon name="user" size={14} />{ui.you}</div>
        </aside>
        <div className="mk-chat">
          <div className="mk-chat__head"><Avatar name="Mila" size={22} /><div><b>Mila</b><small>{ui.status}</small></div><span className="mk-chat__panel"><Icon name="panel" size={15} /></span></div>
          <div className="mk-chat__log">
            <div className="mk-msg mk-msg--you"><small>{ui.taskFrom}</small><p>{ui.task}</p></div>
            <div className="mk-msg">
              <span className="mk-steps"><Icon name="check" size={12} />{ui.worked}<Icon name="chevron" size={11} /></span>
              <p>{ui.reply}</p>
              <ChangeCard ui={ui} />
            </div>
          </div>
          <div className="mk-composer"><p>{ui.composer}</p><div><Icon name="plus" size={16} /><span className="mk-pill">Opus</span><span className="mk-send"><Icon name="up" size={14} /></span></div></div>
        </div>
      </div>
    </Window>
  );
}

/** Kleine Ausschnitte für die Karten */
export function MockPart({ kind, ui }: { kind: MockKind; ui: Ui }) {
  if (kind === "handover") return (
    <div className="mk-part" aria-hidden="true">
      <div className="mk-msg"><span className="mk-who"><Avatar name="Noah" />Noah</span><p>{ui.handoverAsk}</p></div>
      <div className="mk-handover is-done"><Avatar name="Mila" /><span>{ui.sent}</span><Icon name="check" size={14} /></div>
      <div className="mk-handover is-wait"><Avatar name="Tom" /><span>{ui.waits}</span><span className="mk-btn mk-btn--primary">{ui.approve}</span></div>
    </div>
  );
  if (kind === "approval") return (
    <div className="mk-part" aria-hidden="true">
      <div className="mk-approval">
        <div className="mk-approval__head"><Icon name="shield" size={15} /><b>{ui.approvalTitle}</b><em>{ui.always}</em></div>
        <code>git push origin main</code>
        <div className="mk-change__actions"><span className="mk-btn mk-btn--primary">{ui.allow}</span><span className="mk-btn">{ui.deny}</span></div>
      </div>
    </div>
  );
  if (kind === "copy") return <div className="mk-part" aria-hidden="true"><ChangeCard ui={ui} diff /></div>;
  return (
    <div className="mk-part" aria-hidden="true">
      <p className="mk-inbox__title"><Icon name="inbox" size={14} />{ui.inboxTitle}<span>2</span></p>
      {([["Rita", "app", ui.q1], ["Tom", "shop", ui.q2]] as const).map(([who, project, q]) => (
        <div key={who} className="mk-inbox">
          <span className="mk-who"><Avatar name={who} />{who}<small>{project}</small></span>
          <p>{q}</p>
          <div className="mk-inbox__answer"><span>{ui.answer}</span><span className="mk-btn">{ui.send}</span></div>
        </div>
      ))}
    </div>
  );
}
