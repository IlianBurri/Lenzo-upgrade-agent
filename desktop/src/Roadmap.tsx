// Roadmap im «Wissen»: oben eine Zeitleiste mit den Meilensteinen je Projekt, darunter jeder Meilenstein mit Fortschritt
// (erledigte Tickets) und Zieldatum. Meilensteine sind Seiten, ihre Tickets zeigen mit «meilenstein: Name» darauf.
import { useMemo, useState } from "react";
import { Flag, Plus } from "lucide-react";
import { daysUntil, monthsSpan, positionIn, stateOf, type Milestone, type MilestoneState } from "./tickets";
import { t, locale } from "./i18n";

interface Props {
  milestones: Milestone[];
  projects: string[];
  project: string;
  onProject: (p: string) => void;
  onOpen: (m: Milestone) => void;
  onShowTickets: (m: Milestone) => void;
  onCreate: (name: string, date: string) => void;
}

const STATE_LABEL: Record<MilestoneState, string> = { erreicht: "Erreicht", verspaetet: "Überfällig", bald: "Bald", geplant: "Geplant", "ohne-datum": "Ohne Datum" };
const MONTH = new Intl.DateTimeFormat(locale(), { month: "short" });
const DAY = new Intl.DateTimeFormat(locale(), { day: "numeric", month: "long", year: "numeric" });
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function when(m: Milestone, today: string): string {
  if (!m.date) return "Kein Zieldatum";
  const d = daysUntil(m.date, today);
  const date = DAY.format(new Date(`${m.date}T12:00:00`));
  if (d === 0) return `${date} · heute`;
  return d > 0 ? `${date} · ${d === 1 ? t("in 1 Tag") : t("in {n} Tagen", { n: d })}` : `${date} · ${d === -1 ? t("vor 1 Tag") : t("vor {n} Tagen", { n: -d })}`;
}

export function Roadmap({ milestones, projects, project, onProject, onOpen, onShowTickets, onCreate }: Props) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const today = localToday();
  const shown = milestones.filter((m) => !project || m.project === project);
  const dated = shown.filter((m) => m.date);
  const months = useMemo(() => monthsSpan(dated.map((m) => m.date), today), [dated.map((m) => m.date).join(), today]);
  const rows = [...new Set(dated.map((m) => m.project))];

  const submit = () => {
    if (name.trim()) onCreate(name.trim(), date);
    setName(""); setDate(""); setAdding(false);
  };

  return (
    <div className="roadmap">
      <div className="tickets-head">
        <h2>Roadmap</h2>
        <select value={project} aria-label="Projekt" onChange={(e) => onProject(e.target.value)}>
          <option value="">{t("Alle Projekte")}</option>
          {projects.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <span className="spacer" />
        <button className="primary-btn with-icon" onClick={() => setAdding(true)}><Plus size={14} aria-hidden="true" /> Meilenstein</button>
      </div>

      {adding && (
        <form className="roadmap-new" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <input autoFocus value={name} placeholder={`${t("Name, z. B. «Beta»")}${project ? ` (${project})` : ""}`} aria-label={t("Name des Meilensteins")} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setAdding(false); }} />
          <input type="date" value={date} aria-label="Zieldatum" onChange={(e) => setDate(e.target.value)} />
          <button className="primary-btn" type="submit" disabled={!name.trim()}>Anlegen</button>
          <button type="button" onClick={() => setAdding(false)}>Abbrechen</button>
        </form>
      )}

      {dated.length > 0 && (
        <div className="timeline" role="img" aria-label={t("Zeitleiste der Meilensteine")}>
          <div className="timeline-months">
            {months.map((mo) => <span key={mo}>{MONTH.format(new Date(`${mo}-15T12:00:00`))}{mo.endsWith("-01") ? ` ${mo.slice(0, 4)}` : ""}</span>)}
          </div>
          {rows.map((p) => (
            <div key={p || "-"} className="timeline-row">
              {!project && <small className="muted">{p || t("Ohne Projekt")}</small>}
              <div className="timeline-track">
                {dated.filter((m) => m.project === p).map((m) => {
                  const pos = positionIn(months, m.date);
                  // Rechts aussen steht der Name links vom Punkt, sonst ragt er aus der Zeitleiste
                  return (
                  <button key={`${m.project}/${m.name}`} className={`timeline-dot state-${stateOf(m, today)}${pos > 0.75 ? " end" : ""}`} style={{ left: `${pos * 100}%` }}
                    title={`${m.name} · ${when(m, today)}`} onClick={() => onOpen(m)}><span>{m.name}</span></button>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="timeline-today" style={{ left: `${positionIn(months, today) * 100}%` }} title="Heute" />
        </div>
      )}

      {shown.length === 0 ? (
        <div className="empty muted">{t("Noch keine Meilensteine. Leg einen an, oder trag bei einem Ticket einen Meilenstein ein.")}</div>
      ) : (
        <ul className="milestones">
          {shown.map((m) => {
            const st = stateOf(m, today);
            const pct = m.tickets.length ? Math.round((m.done / m.tickets.length) * 100) : 0;
            return (
              <li key={`${m.project}/${m.name}`} className="milestone">
                <div className="milestone-head">
                  <Flag size={14} aria-hidden="true" className={`flag state-${st}`} />
                  <button className="link milestone-name" onClick={() => onOpen(m)}>{m.name}</button>
                  {!project && m.project && <span className="tag">{m.project}</span>}
                  <span className={`state state-${st}`}>{STATE_LABEL[st]}</span>
                  <span className="spacer" />
                  <small className="muted">{when(m, today)}</small>
                </div>
                <div className="progress" aria-label={t("{done} von {total} Tickets erledigt", { done: m.done, total: m.tickets.length })}><span style={{ width: `${pct}%` }} /></div>
                <div className="milestone-foot">
                  <small className="muted">{m.tickets.length ? t("{done} von {total} Tickets erledigt", { done: m.done, total: m.tickets.length }) : t("Noch keine Tickets")}</small>
                  {m.tickets.length > 0 && <button className="link" onClick={() => onShowTickets(m)}>{t("Tickets anzeigen")}</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
