// Board der Tickets im «Wissen»: Spalten nach Status, Karten mit der Maus verschieben, oder als Liste.
// Gezogen wird mit Pointer-Ereignissen statt HTML-Drag-and-drop: das fängt Tauri für Dateien vom Rechner ab.
import { useMemo, useRef, useState, type ReactNode } from "react";
import { LayoutGrid, List, Plus, Search, X } from "lucide-react";
import { PRIORITIES, STATUSES, byPriority, type Priority, type Status, type Ticket } from "./tickets";
import { t } from "./i18n";
import { colorFor } from "./coDoc";

// In Schleifen heisst das Ticket «t»: dort übersetzt tr()
const tr = t;

interface Props {
  tickets: Ticket[];
  projects: string[];
  project: string;
  onProject: (p: string) => void;
  milestone: string;
  onMilestone: (m: string) => void;
  onOpen: (path: string) => void;
  onCreate: (title: string, status: Status) => void;
  onSet: (path: string, key: "status" | "prioritaet" | "wer", value: string) => void;
  /** Überschrift (Standard «Tickets») */
  heading?: string;
  /** Auswahl und Kennzeichen der Projekte zeigen (im Board eines Projekts nicht nötig) */
  showProject?: boolean;
  /** Wer im Team mitarbeitet: dann zeigt jede Karte «Wer», und oben lässt sich danach filtern */
  people?: { name: string; agent?: boolean }[];
  /** Eigener Name (für den Filter «Ich») */
  me?: string;
  /** Rechts im Kopf, vor der Ansicht (z. B. Teilen) */
  extra?: ReactNode;
  /** Zusatz unten in der Karte (nur Anzeige, z. B. Stand eines Agenten) */
  badge?: (t: Ticket) => ReactNode;
  /** Unter der Karte, ausserhalb des Knopfs (z. B. «An Agent geben») */
  after?: (t: Ticket) => ReactNode;
}

/** Wer an einem Ticket arbeitet: Punkt mit Anfangsbuchstabe und Name */
export function WhoChip({ name }: { name: string }) {
  if (!name) return <span className="who-chip none">{t("niemand")}</span>;
  return <span className="who-chip"><i style={{ background: colorFor(name) }} aria-hidden="true">{name.slice(0, 1).toUpperCase()}</i>{name}</span>;
}

const prioLabel = (p: Priority) => PRIORITIES.find((x) => x.id === p)?.label ?? p;

export function TicketsBoard({ tickets, projects, project, onProject, milestone, onMilestone, onOpen, onCreate, onSet, heading, showProject = true, people, me = "", extra, badge, after }: Props) {
  const [view, setView] = useState<"board" | "liste">(() => { try { return localStorage.getItem("lenzo.ticketView") === "liste" ? "liste" : "board"; } catch { return "board"; } });
  const [query, setQuery] = useState("");
  // Filter nach Person: "" alle, "\u0000ich", "\u0000agenten" oder ein Name
  const [who, setWho] = useState("");
  const agentNames = useMemo(() => new Set((people ?? []).filter((p) => p.agent).map((p) => p.name)), [people]);
  const others = useMemo(() => (people ?? []).filter((p) => !p.agent && p.name !== me).map((p) => p.name), [people, me]);
  const [adding, setAdding] = useState<Status | null>(null);
  const [draft, setDraft] = useState("");
  const [drag, setDrag] = useState<{ path: string; x0: number; y0: number; dx: number; dy: number; moved: boolean; over: Status | null } | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets
      .filter((t) => !project || t.project === project)
      .filter((t) => !milestone || t.milestone.toLowerCase() === milestone.toLowerCase())
      .filter((t) => !who || (who === "\u0000ich" ? t.who === me : who === "\u0000agenten" ? agentNames.has(t.who) : t.who === who))
      .filter((t) => !q || [t.id, t.title, t.milestone, t.who, ...t.labels].some((s) => s.toLowerCase().includes(q)))
      .sort(byPriority);
  }, [tickets, project, milestone, query, who, me, agentNames]);

  const switchView = (v: "board" | "liste") => { setView(v); try { localStorage.setItem("lenzo.ticketView", v); } catch { /* egal */ } };
  const submit = (status: Status) => {
    if (draft.trim()) onCreate(draft.trim(), status);
    setDraft("");
    setAdding(null);
  };

  const down = (e: React.PointerEvent, path: string) => {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ path, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, moved: false, over: null });
  };
  const move = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    const moved = d.moved || Math.hypot(dx, dy) > 5;
    const col = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-status]");
    setDrag({ ...d, dx, dy, moved, over: (col?.dataset.status as Status | undefined) ?? null });
  };
  const up = () => {
    const d = dragRef.current;
    setDrag(null);
    if (!d) return;
    const t = tickets.find((x) => x.path === d.path);
    if (!d.moved) onOpen(d.path);
    else if (t && d.over && d.over !== t.status) onSet(d.path, "status", d.over);
  };

  const card = (t: Ticket) => {
    const dragging = drag?.path === t.path && drag.moved;
    return (
      <li key={t.path}>
        <button className={`ticket-card${dragging ? " dragging" : ""}`} style={dragging ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}
          onPointerDown={(e) => down(e, t.path)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}
          onKeyDown={(e) => { if (e.key === "Enter") onOpen(t.path); }}>
          <span className="ticket-top"><small className="muted">{t.id}</small>{t.priority !== "mittel" && <span className={`prio prio-${t.priority}`}>{prioLabel(t.priority)}</span>}</span>
          <span className="ticket-title">{t.title}</span>
          {(t.milestone || t.labels.length > 0 || (showProject && !project && t.project) || people) && (
            <span className="ticket-meta">
              {showProject && !project && t.project && <span className="tag">{t.project}</span>}
              {t.milestone && <span className="tag milestone">{t.milestone}</span>}
              {t.labels.map((l) => <span key={l} className="tag">{l}</span>)}
              {people && <WhoChip name={t.who} />}
            </span>
          )}
          {badge?.(t)}
        </button>
        {after?.(t)}
      </li>
    );
  };

  return (
    <div className="tickets">
      <div className="tickets-head">
        <h2>{heading ?? "Tickets"}</h2>
        {showProject && (
          <select value={project} aria-label="Projekt" onChange={(e) => onProject(e.target.value)}>
            <option value="">{t("Alle Projekte")}</option>
            {projects.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        )}
        {people && (
          <div className="segmented who-filter" role="group" aria-label={t("Nach Person filtern")}>
            {([["", t("Alle")], ...(me ? [["\u0000ich", t("Ich")]] : []), ...others.map((n) => [n, n]), ...(agentNames.size ? [["\u0000agenten", t("Agenten")]] : [])] as [string, string][]).map(([id, label]) => (
              <button key={id || "alle"} className={who === id ? "on" : ""} aria-pressed={who === id} onClick={() => setWho(id)}>{label}</button>
            ))}
          </div>
        )}
        {milestone && <button className="filter-chip" title={t("Filter entfernen")} onClick={() => onMilestone("")}>{t("Meilenstein:")} {milestone} <X size={12} aria-hidden="true" /></button>}
        <label className="wissen-search tickets-search">
          <Search size={13} aria-hidden="true" />
          <input value={query} placeholder={t("Filtern")} aria-label={t("Tickets filtern")} onChange={(e) => setQuery(e.target.value)} />
          {query && <button className="icon-btn" aria-label={t("Filter leeren")} onClick={() => setQuery("")}><X size={12} /></button>}
        </label>
        <span className="spacer" />
        {extra}
        <div className="segmented" role="tablist" aria-label="Ansicht">
          <button className={view === "board" ? "on" : ""} aria-label="Board" title="Board" onClick={() => switchView("board")}><LayoutGrid size={14} /></button>
          <button className={view === "liste" ? "on" : ""} aria-label="Liste" title="Liste" onClick={() => switchView("liste")}><List size={14} /></button>
        </div>
      </div>

      {view === "board" ? (
        <div className="board">
          {STATUSES.map((s) => {
            const col = shown.filter((t) => t.status === s.id);
            return (
              <section key={s.id} className={`board-col${drag?.moved && drag.over === s.id ? " over" : ""}`} data-status={s.id}>
                <header>
                  <b>{s.label}</b><small className="muted">{col.length}</small>
                  <span className="spacer" />
                  <button className="icon-btn" aria-label={t("Ticket in «{column}» anlegen", { column: s.label })} title={t("Neues Ticket")} onClick={() => { setAdding(s.id); setDraft(""); }}><Plus size={14} /></button>
                </header>
                <ul>
                  {adding === s.id && (
                    <li>
                      <input className="ticket-new" autoFocus value={draft} placeholder={`${t("Was ist zu tun?")}${showProject && project ? ` (${project})` : ""}`}
                        onChange={(e) => setDraft(e.target.value)} onBlur={() => submit(s.id)}
                        onKeyDown={(e) => { if (e.key === "Enter") submit(s.id); if (e.key === "Escape") { setDraft(""); setAdding(null); } }} />
                    </li>
                  )}
                  {col.map(card)}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="ticket-list">
          {shown.length === 0 ? <p className="muted">{t("Noch keine Tickets. Wechsle zum Board und leg mit + eins an.")}</p> : (
            <table>
              <thead><tr><th>Nr.</th><th>Titel</th><th>Status</th><th>Priorität</th><th>Meilenstein</th><th>Labels</th>{people && <th>{t("Wer")}</th>}{showProject && !project && <th>Projekt</th>}</tr></thead>
              <tbody>
                {[...shown].sort((a, b) => STATUSES.findIndex((s) => s.id === a.status) - STATUSES.findIndex((s) => s.id === b.status) || byPriority(a, b)).map((t) => (
                  <tr key={t.path}>
                    <td className="muted">{t.id}</td>
                    <td><button className="link" onClick={() => onOpen(t.path)}>{t.title}</button></td>
                    <td><select value={t.status} aria-label="Status" onChange={(e) => onSet(t.path, "status", e.target.value)}>{STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></td>
                    <td><select value={t.priority} aria-label="Priorität" onChange={(e) => onSet(t.path, "prioritaet", e.target.value)}>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></td>
                    <td>{t.milestone}</td>
                    <td>{t.labels.join(", ")}</td>
                    {people && (
                      <td><select value={t.who} aria-label={tr("Wer")} onChange={(e) => onSet(t.path, "wer", e.target.value)}>
                        <option value="">{tr("niemand")}</option>
                        {[...new Set([...people.map((p) => p.name), ...(t.who ? [t.who] : [])])].map((n) => <option key={n} value={n}>{n}</option>)}
                      </select></td>
                    )}
                    {showProject && !project && <td className="muted">{t.project}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
