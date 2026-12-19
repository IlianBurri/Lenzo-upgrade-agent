// «Heute», das Dashboard von Lenzo. Links, was dich braucht, was bereitliegt und wer arbeitet, mit einem Feld für neue Aufträge.
// Rechts die letzten 7 Tage, die Projekte und was zuletzt geschah. Alles kommt aus den Chats, Arbeitskopien und Protokollen der Projekte.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Circle, CircleCheck, CircleX } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import { STATUS_LABEL, type ChatStatus } from "./Chat";
import { InboxList } from "./InboxList";
import type { InboxItem } from "./inbox";
import { activityOf, feedOf, greeting, since, sortCards, stateOf, summaryLine, weekOf } from "./projectOverview";
import { KIND_LABEL, LOG_PATH, parseLog, type LogEntry } from "./log";
import { loadKept, proofText, type Proof } from "./proof";
import { QuickTask } from "./QuickTask";
import { markOf } from "./sideModel";
import { loadUser } from "./teammate";
import { WeekChart } from "./WeekChart";
import { copyChanges, filesLabel } from "./workCopy";
import type { Visit, WorldAsk, WorldPerson } from "./world/model";
import { getLang, t } from "./i18n";

export interface TodayProject {
  id: string;
  root: string;
  name: string;
  draft?: boolean;
  /** Neues Projekt ohne fertigen Plan: noch keine Aufträge möglich */
  locked?: boolean;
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
const BUSY: ChatStatus[] = ["denkt", "schreibt", "arbeitet", "wartet", "freigabe"];
const STATE_LABEL = { frage: t("braucht dich"), problem: t("Fehler"), arbeitet: t("arbeitet"), fertig: t("fertig"), ruhig: "" };

interface Ready { project: string; root: string; projectName: string; id: string; name: string; tree: string; files: number; added: number; removed: number }
/** Erst beim Anzeigen gelesen: die Prüfung wird oft später fertig als der Agent */
const proofOf = (r: Ready): Proof | null => { const { proof } = loadKept(r.root, r.id); return proof?.tree === r.tree ? proof : null; };

/** Fertige Arbeit, die noch nicht im Projekt ist. Wer gerade arbeitet, zählt nicht. Neu gelesen, wenn sich bei den Agenten etwas tut. */
function useReady(projects: TodayProject[]): Ready[] {
  const [list, setList] = useState<Ready[]>([]);
  const sig = JSON.stringify(projects.map((p) => [p.id, p.root, p.name, p.people.filter((x) => x.id && !BUSY.includes(x.status)).map((x) => [x.id, x.name, x.status])]));
  useEffect(() => {
    let gone = false;
    void (async () => {
      const out: Ready[] = [];
      for (const [project, root, projectName, people] of JSON.parse(sig) as [string, string, string, [string, string, string][]][]) for (const [id, name] of people) {
        const c = await copyChanges(root, id).catch(() => null);
        if (gone) return;
        if (!c?.files.length) continue;
        const total = (k: "added" | "removed") => c.files.reduce((n, f) => n + (f[k] ?? 0), 0);
        out.push({ project, root, projectName, id, name, tree: c.tree, files: c.files.length, added: total("added"), removed: total("removed") });
      }
      setList(out);
    })();
    return () => { gone = true; };
  }, [sig]);
  return list;
}

export function Today({ projects, inbox, managerName, start, onAnswer, onDecide, onOpenItem, onOpen, onOpenAgent, onManager, onTask }: {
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
  /** Schnell-Auftrag */
  onTask: (project: string, agent: string, text: string) => void;
}) {
  // Protokoll jedes Projekts: beim Öffnen der Seite und danach alle 15 Sekunden
  const [logs, setLogs] = useState<Record<string, LogEntry[]>>({});
  const roots = projects.map((p) => p.root).join("\n");
  useEffect(() => {
    let gone = false;
    const load = async () => {
      const next: Record<string, LogEntry[]> = {};
      await Promise.all(roots.split("\n").filter(Boolean).map(async (root) => { next[root] = await invoke<string>("read_file", { path: `${root}/${LOG_PATH}` }).then(parseLog, () => []); }));
      if (!gone) setLogs(next);
    };
    void load();
    const t = setInterval(() => void load(), 15000);
    return () => { gone = true; clearInterval(t); };
  }, [roots]);

  const ready = useReady(projects);
  const week = useMemo(() => weekOf(Object.values(logs)), [logs]);
  const feed = useMemo(() => feedOf(projects.map((p) => ({ project: { id: p.id, name: p.name }, entries: logs[p.root] ?? [] }))), [logs, roots]);
  const activity = useMemo(() => Object.fromEntries(Object.entries(logs).map(([r, l]) => [r, activityOf(l)])), [logs]);

  const agents = projects.flatMap((p) => p.agents.map((a) => ({ ...a, project: p, mark: markOf(a.status) })));
  // Offene Freigaben und Fragen stehen schon oben, Arbeit zum Übernehmen hat ihre eigene Liste
  const done = agents.filter((a) => (a.mark === "fertig" || a.mark === "fehler") && !ready.some((r) => r.project === a.project.id && r.id === a.id));
  const working = agents.filter((a) => a.mark === "arbeitet" || a.mark === "wartet");
  const cards = sortCards(projects.map((p) => ({ ...p, state: stateOf(p.agents.map((a) => a.status), p.questions) })));
  const name = loadUser().name?.trim();

  const part = (title: string, n: number, body: ReactNode) => <section className="today-part"><h2>{title}{n > 0 && <small>{n}</small>}</h2>{body}</section>;
  const people = (title: string, list: typeof agents) => list.length > 0 && part(title, list.length, (
    <ul className="today-list">
      {list.map((a) => (
        <li key={`${a.project.id}:${a.id}`}>
          <button className="today-row" onClick={() => onOpenAgent(a.project.id, a.id)}>
            <AgentAvatar name={a.name} size={20} /><b>{a.name}</b><span className="muted today-text">{a.project.name}</span>
            <span className={`side-mark mk-${a.mark}`}><i className="mk-dot" aria-hidden="true" />{STATUS_LABEL[a.status]}</span>
          </button>
        </li>
      ))}
    </ul>
  ));

  return (
    <div className="today">
      <header className="today-head">
        <h1>{greeting()}{name && `, ${name}`}</h1>
        <span className="muted">{new Date().toLocaleDateString(getLang() === "de" ? "de-CH" : getLang() === "zh" ? "zh-CN" : "en-US", { weekday: "long", day: "numeric", month: "long" })}</span>
        {projects.length > 0 && <p className="muted">{summaryLine({ asks: inbox.length, open: ready.length, working: working.length })}</p>}
      </header>

      {projects.length === 0 ? start : (
        <div className="today-cols">
          <div className="today-main">
            <QuickTask projects={projects} onSend={onTask} />
            {inbox.length > 0 && part(t("Braucht dich"), inbox.length, <InboxList items={inbox} managerName={managerName} onAnswer={onAnswer} onDecide={onDecide} onOpen={onOpenItem} />)}
            {ready.length > 0 && part(t("Bereit zum Übernehmen"), ready.length, (
              <ul className="today-list">
                {ready.map((r) => {
                  const proof = proofOf(r);
                  const Icon = proof?.state === "gut" ? CircleCheck : proof?.state === "rot" ? CircleX : Circle;
                  return (
                    <li key={`${r.project}:${r.id}`}>
                      <button className="today-row" onClick={() => onOpenAgent(r.project, r.id)}>
                        <AgentAvatar name={r.name} size={20} /><b>{r.name}</b>
                        <span className="muted today-text">{r.projectName} · {filesLabel(r.files)} <span className="today-plus">+{r.added}</span> <span className="today-minus">−{r.removed}</span></span>
                        <span className={`today-proof is-${proof?.state ?? "offen"}`}><Icon size={14} aria-hidden="true" />{proof && proof.state !== "fragen" ? proofText(proof).title : t("Noch nicht geprüft")}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ))}
            {people(t("Arbeitet gerade"), working)}
            {people(t("Fertig"), done)}
            {part(t("Letzte Aktivität"), 0, feed.length === 0 ? <p className="muted today-quiet">{t("Sobald deine Agenten etwas tun, steht es hier.")}</p> : (
              <ul className="today-list today-feed">
                {feed.map((e, i) => (
                  <li key={`${e.t}:${i}`}>
                    <button className="today-row" title={e.text} onClick={() => (projects.some((p) => p.id === e.project.id && p.people.some((x) => x.id === e.agent)) ? onOpenAgent(e.project.id, e.agent) : onOpen(e.project.id))}>
                      <AgentAvatar name={e.name || t("Allgemein")} size={20} /><b>{e.name || t("Allgemein")}</b>
                      <span className={`today-kind is-${e.kind}`}>{KIND_LABEL[e.kind]}</span><span className="muted today-text">{e.text}</span>
                      <span className="muted today-time">{e.project.name} · {since(e.t)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ))}
          </div>

          <aside className="today-side">
            <section className="today-part">
              <h2>{t("Letzte 7 Tage")}</h2>
              <div className="today-weeks">
                <WeekChart title={t("Erledigte Aufträge")} days={week} value={(d) => d.done} format={(n) => String(n)} />
                <div title={t("Bei Abo-Login ein geschätzter API-Gegenwert")}><WeekChart title={t("Kosten")} days={week} value={(d) => d.cost} format={usd} /></div>
              </div>
            </section>
            {part(t("Projekte"), projects.length, (
              <ul className="today-list">
                {cards.map((p) => {
                  const a = activity[p.root];
                  return (
                    <li key={p.id} className="today-project">
                      <button className="today-row" title={p.root} onClick={() => onOpen(p.id)}>
                        <i className={`today-dot is-${p.state}`} aria-hidden="true" /><b className="today-text">{p.name}</b>{p.draft && <span className="draft-badge small">{t("Entwurf")}</span>}
                        <span className={`today-time ${p.state === "frage" || p.state === "problem" ? `is-${p.state}` : "muted"}`}>{STATE_LABEL[p.state] || (a?.last ? since(a.last.t) : t("ruhig"))}{a?.costToday ? ` · ${usd(a.costToday)}` : ""}</span>
                      </button>
                      {!p.manager && <button className="today-manager" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onManager(p.id, r.left, r.bottom + 4); }}>{t("Manager wählen")}</button>}
                    </li>
                  );
                })}
              </ul>
            ))}
          </aside>
        </div>
      )}
    </div>
  );
}
