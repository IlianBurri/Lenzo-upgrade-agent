// «Heute»: die Startseite von Lenzo. Zuerst, was dich braucht, dann was fertig ist und wer arbeitet, darunter alle offenen
// Projekte mit der letzten Aktivität und den Kosten von heute. Ist nichts los, steht genau das da.
import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AgentAvatar } from "./AgentAvatar";
import { STATUS_LABEL, type ChatStatus } from "./Chat";
import { InboxList } from "./InboxList";
import type { InboxItem } from "./inbox";
import { activityOf, since, sortCards, stateOf, type ProjectActivity } from "./projectOverview";
import { KIND_LABEL, LOG_PATH, parseLog } from "./log";
import { markOf } from "./sideModel";
import type { Visit, WorldAsk, WorldPerson } from "./world/model";

export interface TodayProject {
  id: string;
  root: string;
  name: string;
  draft?: boolean;
  manager: { id: string; name: string } | null;
  /** Offene Chats mit Zustand ("" = allgemeiner Chat) */
  agents: { id: string; name: string; status: ChatStatus }[];
  questions: number;
  /** Für die Welt: alle im Projekt (offene Chats, Manager, Team) und was sie von dir brauchen */
  people: WorldPerson[];
  asks: WorldAsk[];
  visits: Visit[];
}

const usd = (n: number) => (n === 0 ? "$0" : n < 0.01 ? "< $0.01" : `$${n.toFixed(2)}`);

export function Today({ projects, inbox, managerName, start, onAnswer, onDecide, onOpenItem, onOpen, onOpenAgent, onManager }: {
  projects: TodayProject[];
  inbox: InboxItem[];
  managerName: (root: string) => string | null;
  /** Ohne offenes Projekt: die Karten zum Loslegen */
  start: ReactNode;
  onAnswer: (item: InboxItem, text: string) => void;
  onDecide: (item: InboxItem, allow: boolean) => void;
  onOpenItem: (item: InboxItem) => void;
  onOpen: (id: string) => void;
  onOpenAgent: (id: string, agentId: string) => void;
  /** Menü des Projekts öffnen, um einen Manager zu wählen */
  onManager: (id: string, x: number, y: number) => void;
}) {
  // Protokoll jedes Projekts: beim Öffnen der Seite und danach alle 15 Sekunden
  const [activity, setActivity] = useState<Record<string, ProjectActivity>>({});
  const roots = projects.map((p) => p.root).join("\n");
  useEffect(() => {
    let gone = false;
    const load = async () => {
      const next: Record<string, ProjectActivity> = {};
      await Promise.all(roots.split("\n").filter(Boolean).map(async (root) => {
        try { next[root] = activityOf(parseLog(await invoke<string>("read_file", { path: `${root}/${LOG_PATH}` }))); }
        catch { next[root] = { costToday: 0, last: null }; }
      }));
      if (!gone) setActivity(next);
    };
    void load();
    const t = setInterval(() => void load(), 15000);
    return () => { gone = true; clearInterval(t); };
  }, [roots]);

  const agents = projects.flatMap((p) => p.agents.map((a) => ({ ...a, project: p, mark: markOf(a.status) })));
  // Offene Freigaben und Fragen stehen schon oben
  const done = agents.filter((a) => a.mark === "fertig" || a.mark === "fehler");
  const working = agents.filter((a) => a.mark === "arbeitet" || a.mark === "wartet");
  const cards = sortCards(projects.map((p) => ({ ...p, state: stateOf(p.agents.map((a) => a.status), p.questions) })));
  const cost = Object.values(activity).reduce((n, a) => n + a.costToday, 0);

  const people = (title: string, list: typeof agents) => list.length > 0 && (
    <section className="today-part">
      <h2>{title}</h2>
      <ul className="today-list">
        {list.map((a) => (
          <li key={`${a.project.id}:${a.id}`}>
            <button className="today-row" onClick={() => onOpenAgent(a.project.id, a.id)}>
              <AgentAvatar name={a.name} size={24} />
              <span className="today-main"><b>{a.name}</b><span className="muted">{a.project.name}</span></span>
              <span className={`side-mark mk-${a.mark}`}>{STATUS_LABEL[a.status]}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="today">
      <header className="today-head">
        <h1>Heute</h1>
        <span className="muted">{new Date().toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" })}</span>
      </header>

      {projects.length === 0 ? start : (
        <>
          {inbox.length > 0 && (
            <section className="today-part">
              <h2>Braucht dich</h2>
              <InboxList items={inbox} managerName={managerName} onAnswer={onAnswer} onDecide={onDecide} onOpen={onOpenItem} />
            </section>
          )}
          {people("Fertig", done)}
          {people("Arbeitet gerade", working)}
          {inbox.length + done.length + working.length === 0 && <p className="today-quiet muted">Nichts offen. Wenn ein Agent dich braucht oder fertig ist, steht es hier.</p>}

          <section className="today-part">
            <h2>Projekte{cost > 0 && <span className="muted" title="Bei Abo-Login ein geschätzter API-Gegenwert">{usd(cost)} heute</span>}</h2>
            <ul className="today-list">
              {cards.map((p) => {
                const a = activity[p.root];
                return (
                  <li key={p.id} className="today-project">
                    <button className="today-row" title={p.root} onClick={() => onOpen(p.id)}>
                      <span className="today-main">
                        <b>{p.name}{p.draft && <span className="draft-badge small">Entwurf</span>}</b>
                        <span className="muted">{a?.last ? `${a.last.name}, ${KIND_LABEL[a.last.kind]}: ${a.last.text}` : "Noch keine Aktivität"}</span>
                      </span>
                      {a?.last && <span className="today-time muted">{since(a.last.t)}</span>}
                    </button>
                    {!p.manager && <button className="today-manager" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onManager(p.id, r.left, r.bottom + 4); }}>Manager wählen</button>}
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
