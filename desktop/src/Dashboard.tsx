// Übersicht «Alle Projekte»: eine Karte pro offenem Projekt mit Manager, Agenten, offenen Fragen, Kosten heute und
// der letzten Aktivität. Projekte, die etwas von dir brauchen, stehen oben. Klick auf eine Karte öffnet das Projekt.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CircleHelp, FolderOpen, Github, Plus, Sparkles } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import { STATUS_LABEL, type ChatStatus } from "./Chat";
import { activityOf, since, sortCards, stateOf, type ProjectActivity, type ProjectState } from "./projectOverview";
import { KIND_LABEL, LOG_PATH, parseLog } from "./log";

export interface DashboardProject {
  id: string;
  root: string;
  name: string;
  draft?: boolean;
  manager: { id: string; name: string } | null;
  /** Offene Chats mit Zustand ("" = allgemeiner Chat) */
  agents: { id: string; name: string; status: ChatStatus }[];
  questions: number;
}

const STATE_LABEL: Record<ProjectState, string> = { frage: "Braucht dich", problem: "Problem", arbeitet: "Arbeitet", fertig: "Fertig", ruhig: "Ruhig" };
const BUSY: ChatStatus[] = ["denkt", "schreibt", "arbeitet"];
const usd = (n: number) => (n === 0 ? "$0" : n < 0.01 ? "< $0.01" : `$${n.toFixed(2)}`);

export function Dashboard({ projects, visible, onOpen, onOpenAgent, onInbox, onManager, onNew, onFolder, onClone }: {
  projects: DashboardProject[];
  visible: boolean;
  onOpen: (id: string) => void;
  onOpenAgent: (id: string, agentId: string) => void;
  onInbox: () => void;
  /** Projekt öffnen und das Team zeigen, um einen Manager zu wählen */
  onManager: (id: string) => void;
  onNew: () => void;
  onFolder: () => void;
  onClone: () => void;
}) {
  // Protokoll jedes Projekts: beim Öffnen der Übersicht und danach alle 15 Sekunden, solange sie sichtbar ist
  const [activity, setActivity] = useState<Record<string, ProjectActivity>>({});
  const roots = projects.map((p) => p.root).join("\n");
  useEffect(() => {
    if (!visible) return;
    let gone = false;
    const load = async () => {
      const next: Record<string, ProjectActivity> = {};
      await Promise.all(projects.map(async (p) => {
        try { next[p.root] = activityOf(parseLog(await invoke<string>("read_file", { path: `${p.root}/${LOG_PATH}` }))); }
        catch { next[p.root] = { costToday: 0, last: null }; }
      }));
      if (!gone) setActivity(next);
    };
    void load();
    const t = setInterval(() => void load(), 15000);
    return () => { gone = true; clearInterval(t); };
  }, [visible, roots]);

  const cards = sortCards(projects.map((p) => ({ ...p, state: stateOf(p.agents.map((a) => a.status), p.questions) })));
  const totalCost = Object.values(activity).reduce((n, a) => n + a.costToday, 0);
  const working = projects.reduce((n, p) => n + p.agents.filter((a) => BUSY.includes(a.status)).length, 0);
  const questions = projects.reduce((n, p) => n + p.questions, 0);

  return (
    <div className="dash">
      <header className="dash-head">
        <h2>Alle Projekte</h2>
        <div className="dash-sum">
          <span><b>{projects.length}</b> offen</span>
          <span><b>{working}</b> {working === 1 ? "Agent arbeitet" : "Agenten arbeiten"}</span>
          {questions > 0
            ? <button className="dash-sum-q" onClick={onInbox}><CircleHelp size={13} aria-hidden="true" /><b>{questions}</b> {questions === 1 ? "Frage" : "Fragen"} offen</button>
            : <span><b>0</b> Fragen offen</span>}
          <span><b>{usd(totalCost)}</b> heute</span>
        </div>
      </header>

      {projects.length === 0 ? (
        <div className="dash-empty">
          <p>Noch kein Projekt offen.</p>
          <div className="dash-new">
            <button onClick={onNew}><Sparkles size={15} aria-hidden="true" />Neues Projekt</button>
            <button onClick={onFolder}><FolderOpen size={15} aria-hidden="true" />Lokaler Ordner</button>
            <button onClick={onClone}><Github size={15} aria-hidden="true" />Von GitHub</button>
          </div>
        </div>
      ) : (
        <div className="dash-grid">
          {cards.map((p) => {
            const a = activity[p.root];
            const team = p.agents.filter((x) => x.id);
            return (
              <article key={p.id} className={`dash-card st-${p.state}`} role="button" tabIndex={0} title={p.root}
                onClick={() => onOpen(p.id)} onKeyDown={(e) => { if (e.key === "Enter") onOpen(p.id); }}>
                <div className="dash-card-head">
                  <span className={`dash-dot st-${p.state}`} aria-hidden="true" />
                  <b className="dash-name">{p.name}</b>
                  {p.draft && <span className="dash-tag">Entwurf</span>}
                  <span className="dash-state">{STATE_LABEL[p.state]}</span>
                </div>

                <div className="dash-row">
                  <span className="dash-label">Manager</span>
                  {p.manager
                    ? <span className="dash-person"><AgentAvatar name={p.manager.name} size={18} />{p.manager.name}</span>
                    : <button className="dash-link" onClick={(e) => { e.stopPropagation(); onManager(p.id); }}>Manager wählen</button>}
                </div>

                <div className="dash-row">
                  <span className="dash-label">Agenten</span>
                  {team.length === 0 ? <span className="muted">keine offen</span> : (
                    <span className="dash-agents">
                      {team.map((x) => (
                        <button key={x.id} className={`dash-agent st-${x.status}`} title={`${x.name}: ${STATUS_LABEL[x.status]}`}
                          onClick={(e) => { e.stopPropagation(); onOpenAgent(p.id, x.id); }}>
                          <AgentAvatar name={x.name} size={20} />
                        </button>
                      ))}
                    </span>
                  )}
                </div>

                <div className="dash-row">
                  <span className="dash-label">Fragen</span>
                  {p.questions > 0
                    ? <button className="dash-link warn" onClick={(e) => { e.stopPropagation(); onInbox(); }}>{p.questions} offen</button>
                    : <span className="muted">keine</span>}
                  <span className="dash-cost" title="Kosten heute (bei Abo-Login ein geschätzter API-Gegenwert)">{a ? usd(a.costToday) : "…"}</span>
                </div>

                <p className="dash-last">
                  {a?.last
                    ? <><b>{a.last.name}</b> · {KIND_LABEL[a.last.kind]} · {since(a.last.t)}<span>{a.last.text}</span></>
                    : <span className="muted">Noch keine Aktivität</span>}
                </p>
              </article>
            );
          })}
          <button className="dash-card dash-add" onClick={onNew}><Plus size={18} aria-hidden="true" />Projekt hinzufügen</button>
        </div>
      )}
    </div>
  );
}
