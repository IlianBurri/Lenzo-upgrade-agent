// Loslegen: der Startbildschirm eines Projekts. Ein Feld für jeden Auftrag, Lenzo wählt, wer ihn macht (Regeln in start.ts).
// Grosses teilt Lenzo auf und zeigt den Plan. Er startet erst mit deinem Klick, und was aufeinander aufbaut, wartet aufs Übernehmen.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { ArrowUp, Check, ChevronDown, Circle, CircleCheck, CircleX, Eye, FileText, Folder, LoaderCircle, MessageSquare, Paperclip, PauseCircle, Plus, SquareKanban, X, type LucideIcon } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import type { AgentProfile } from "./agentProfiles";
import { withAttachments, type Attached } from "./attachments";
import { boardTickets, type Files } from "./board";
import { cardPrompt } from "./boardAgent";
import type { ChatStatus } from "./chatStatus";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { Dictate } from "./Dictate";
import { checkPrompt, checkShown, logExcerpt, sortChecks, type GhCheck, type GhChecks } from "./ghTasks";
import { invoke } from "./invoke";
import { pickPaths } from "./pick";
import { guess, jobOf, newPlan, parseRoute, planDone, routePrompt, routerFor, setStep, type Plan, type PlanStep } from "./start";
import { byPriority, type Ticket } from "./tickets";
import { useReady } from "./useReady";
import { t } from "./i18n";

/** Wer gewählt hat: Lenzo mit dem Modell, Lenzo nach Stichworten oder du */
export type By = "lenzo" | "stichwort" | "du";
export interface Given { text: string; shown?: string; files: Attached[]; by: By }
interface Job { text: string; shown?: string; files: Attached[]; /** Was Lenzo zum Wählen liest */ route: string; /** Karte vom Board statt eines Textes */ card?: string }

const COUNT = ["", t("Das ist eine Aufgabe"), t("Das sind zwei Aufgaben"), t("Das sind drei Aufgaben"), t("Das sind vier Aufgaben"), t("Das sind fünf Aufgaben")];
const WORKS: ChatStatus[] = ["denkt", "schreibt", "arbeitet", "wartet"];
const STEP_ICON: Record<PlanStep["state"], LucideIcon> = { offen: Circle, laeuft: LoaderCircle, bereit: Eye, fertig: CircleCheck, stopp: PauseCircle };
const under = (e: { currentTarget: Element }) => { const r = e.currentTarget.getBoundingClientRect(); return { x: r.left, y: r.bottom + 4 }; };

/** Knopf mit Menü darunter */
export function MenuButton({ items, children, label, className = "" }: { items: MenuItem[]; children: ReactNode; label?: string; className?: string }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return <>
    <button type="button" className={`start-pick ${className}`} aria-haspopup="menu" aria-expanded={!!at} aria-label={label} onClick={(e) => setAt(under(e))}>{children}<ChevronDown size={14} aria-hidden="true" /></button>
    {at && <ContextMenu x={at.x} y={at.y} items={items} onClose={() => setAt(null)} />}
  </>;
}
const withJob = (p: AgentProfile) => { const job = jobOf(p); return job ? `${p.name} · ${job}` : p.name; };

/** Unter dem Kopf im Chat: wer den Auftrag bekommen hat und warum, mit dem Weg zu jemand anderem */
export function GivenNote({ me, people, by, behind, onSwitch }: { me: AgentProfile; people: AgentProfile[]; by: By; /** Er war beim Zuteilen schon an etwas anderem */ behind: boolean; onSwitch: (id: string) => void }) {
  const job = jobOf(me);
  return (
    <div className="given-note" role="status">
      <span><b>{t("{name} übernimmt", { name: me.name })}</b>{job && <span className="muted"> · {job}</span>}
        {by === "stichwort" && <small className="muted">{t("Lenzo konnte kein Modell fragen und hat nach Stichworten gewählt.")}</small>}
        {behind && <small className="muted">{t("{name} macht zuerst die laufende Arbeit fertig.", { name: me.name })}</small>}</span>
      {people.length > 1 && <MenuButton items={[
        ...people.map((p): MenuItem => ({ label: withJob(p), checked: p.id === me.id, onClick: () => { if (p.id !== me.id) onSwitch(p.id); } })),
        "sep", { heading: behind ? t("Der Auftrag geht dann an jemand anderen.") : t("{name} stoppt dann. Was schon gebaut ist, bleibt erhalten.", { name: me.name }) },
      ]}>{t("Jemand anderes")}</MenuButton>}
    </div>
  );
}

export function Start({ root, projectName, people, others, statuses, visible, version, plan, asks, hasRemote, tools, notice, lastTask, onGive, onCard, onPlan, onEditPlan, onEndPlan, onOpen, onGeneral }: {
  root: string; projectName: string;
  /** Wer einen Auftrag bekommen kann (Buddy und Team) */
  people: AgentProfile[];
  /** Offene Chats von Agenten ausserhalb des Teams: auch dort kann Arbeit bereitliegen */
  others: AgentProfile[];
  statuses: Record<string, ChatStatus>; visible: boolean;
  /** Zählt hoch, wenn sich Board oder Arbeitskopien geändert haben */
  version: number;
  plan: Plan | null; /** Wer auf dich wartet ("" = allgemeiner Chat) */ asks: string[]; hasRemote: boolean; tools: ReactNode; notice: ReactNode;
  lastTask: (id: string) => string;
  onGive: (agent: string, g: Given) => void; onCard: (card: string, agentName: string) => void;
  onPlan: (p: Plan | null) => void; onEditPlan: (fn: (p: Plan) => Plan) => void; onEndPlan: () => void;
  onOpen: (id: string) => void; onGeneral: () => void;
}) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Attached[]>([]);
  const [who, setWho] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [choose, setChoose] = useState<Job | null>(null);
  const [plus, setPlus] = useState<{ x: number; y: number } | null>(null);
  const [drag, setDrag] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const turn = useRef(0);
  // Die Antwort des Modells kommt Sekunden später: dann zählt, was die Projektansicht inzwischen weiss
  const latest = useRef({ onGive, onCard, onPlan });
  latest.current = { onGive, onCard, onPlan };
  useEffect(() => () => { turn.current++; }, []);
  const draft = plan && !plan.started ? plan : null;
  const active = plan?.started && !planDone(plan) ? plan : null;
  const nameOf = (id: string) => [...people, ...others].find((p) => p.id === id)?.name ?? t("Agent");
  const chosen = who === "" || people.some((p) => p.id === who) ? who : null;

  useEffect(() => { if (visible) field.current?.focus(); }, [visible, !!draft]);

  // ---- Auftrag vergeben ----
  const clear = () => { setWho(null); setText(""); setFiles([]); setChoose(null); setErr(""); };
  const deliver = (job: Job, agent: string, by: By) => {
    if (job.card) latest.current.onCard(job.card, nameOf(agent)); else { latest.current.onGive(agent, { text: job.text, shown: job.shown, files: job.files, by }); if (!job.shown) clear(); }
    setChoose(null);
  };
  const askModel = async (prompt: string): Promise<string | null> => {
    const provider = routerFor(people);
    if (!provider) return null;
    return invoke<string>("ai_route", { prompt, provider }).catch(() => null);
  };
  const begin = async (job: Job, to: string | null) => {
    setErr(""); setChoose(null);
    if (to !== null) { deliver(job, to, "du"); return; }
    if (people.length < 2) { deliver(job, people[0]?.id ?? "", "du"); return; }
    const n = ++turn.current;
    setBusy(t("Lenzo schaut, wer das am besten macht …"));
    // Nur ein Plan aufs Mal, und eine Karte oder Prüfung ist immer eine einzelne Aufgabe
    const single = !!active || !!job.shown || !!job.card;
    const out = await askModel(routePrompt(job.route, people, { single }));
    if (n !== turn.current) return;
    setBusy("");
    const r = out === null ? null : parseRoute(out, people);
    if (r && "agent" in r) { deliver(job, r.agent, "lenzo"); return; }
    if (r && !single) { latest.current.onPlan(newPlan(job.text, r.steps, job.files)); clear(); return; }
    const g = guess(job.route, people);
    if (g) deliver(job, g, "stichwort"); else setChoose(job);
  };
  const change = async (p: Plan, wish: string) => {
    setErr("");
    const n = ++turn.current;
    setBusy(t("Lenzo ändert den Plan …"));
    const out = await askModel(routePrompt(p.text, people, { change: { steps: p.steps, wish } }));
    if (n !== turn.current) return;
    setBusy("");
    const r = out === null ? null : parseRoute(out, people);
    if (!r) { setErr(t("Lenzo konnte den Plan nicht ändern. Versuch es nochmals oder starte ihn so.")); return; }
    // Bleibt nur einer übrig, ist es ein Plan mit einer Aufgabe: gestartet wird trotzdem erst mit deinem Klick
    latest.current.onPlan(newPlan(p.text, "steps" in r ? r.steps : [{ agent: r.agent, title: p.text.split("\n")[0].slice(0, 80), task: `${p.text}\n\n${wish}`, after: [] }], p.files));
    setText("");
  };
  const send = () => {
    const typed = text.trim();
    if (busy || (!typed && !files.length)) return;
    if (draft) { if (typed) void change(draft, typed); return; }
    void begin({ text: typed, files, route: withAttachments(typed, files) }, chosen);
  };
  const cancel = () => { turn.current++; setBusy(""); };

  // ---- Anhänge ----
  const attach = async (paths: string[]) => {
    for (const path of paths) {
      try { const a = await invoke<Attached>("attach_file", { path }); setFiles((f) => (f.some((x) => x.path === a.path) ? f : [...f, a])); }
      catch (e) { setErr(`${path.split(/[\\/]/).pop()}: ${e}`); }
    }
  };
  const pick = async (directory: boolean) => { const p = await pickPaths({ multiple: true, directory }); if (p) await attach(p); };
  const canDrop = useRef(false);
  canDrop.current = visible && !draft && !busy;
  useEffect(() => {
    const un = getCurrentWebview().onDragDropEvent(({ payload: p }) => {
      if (!canDrop.current) return;
      if (p.type === "drop") { setDrag(false); void attach(p.paths); } else setDrag(p.type !== "leave");
    });
    return () => { un.then((f) => f()); };
  }, []);

  // ---- Hier weitermachen ----
  const stand = (id: string) => statuses[id] ?? "bereit";
  const needs = (id: string) => stand(id) === "freigabe" || asks.includes(id);
  const ready = useReady([{ id: root, root, name: projectName, people: [...people, ...others].map((p) => ({ id: p.id, name: p.name, status: stand(p.id) })) }], visible ? version + 1 : 0);
  const [card, setCard] = useState<{ t: Ticket; md: string } | null>(null);
  useEffect(() => {
    if (!visible) return;
    let gone = false;
    invoke<Files>("board_read", { dir: root }).then((f) => {
      const first = boardTickets(f).filter((x) => x.status === "offen" && !x.who && x.kind === "ticket").sort(byPriority)[0];
      if (!gone) setCard(first ? { t: first, md: f[first.path] } : null);
    }, () => {});
    return () => { gone = true; };
  }, [visible, version, root]);
  // Prüfungen auf GitHub: still und höchstens alle fünf Minuten. Ohne Anmeldung oder Netz steht hier einfach nichts.
  const [red, setRed] = useState<{ c: GhCheck; g: GhChecks } | null>(null);
  const looked = useRef(0);
  useEffect(() => {
    if (!visible || !hasRemote || Date.now() - looked.current < 300_000) return;
    looked.current = Date.now();
    invoke<GhChecks>("gh_checks", { dir: root }).then((g) => { const c = sortChecks(g.checks ?? []).find((x) => x.state === "rot"); setRed(c ? { c, g } : null); }, () => setRed(null));
  }, [visible, hasRemote, root]);
  const fix = async ({ c, g }: { c: GhCheck; g: GhChecks }) => {
    setBusy(t("Lenzo liest, was fehlgeschlagen ist …"));
    const n = ++turn.current;
    const log = c.log ? logExcerpt(await invoke<string>("gh_check_log", { dir: root, id: c.id }).catch(() => "")) : "";
    if (n !== turn.current) return;
    setBusy("");
    setRed(null);
    await begin({ text: checkPrompt(c, g, log), shown: checkShown(c), files: [], route: `Eine fehlgeschlagene Prüfung auf GitHub beheben: ${c.name}\n${c.summary}\n${log.slice(-1500)}` }, chosen);
  };

  const general = stand("");
  const inPlan = new Set(active?.steps.filter((s) => s.state !== "offen" && s.state !== "fertig").map((s) => s.agent));
  const rows: { key: string; Icon: LucideIcon; hot?: boolean; title: string; sub: string; button: string; run: () => void }[] = [];
  if (general === "freigabe" || asks.includes("")) rows.push({ key: "chat", Icon: MessageSquare, hot: true, title: t("Der allgemeine Chat braucht dich"), sub: general === "freigabe" ? t("Eine Freigabe ist offen") : t("Eine Frage ist offen"), button: t("Ansehen"), run: onGeneral });
  else if (WORKS.includes(general)) rows.push({ key: "chat", Icon: MessageSquare, title: t("Der allgemeine Chat arbeitet noch"), sub: t("Du kannst zuschauen oder hier weitermachen"), button: t("Ansehen"), run: onGeneral });
  else if (general === "fertig" || general === "fehler") rows.push({ key: "chat", Icon: MessageSquare, hot: general === "fehler", title: general === "fertig" ? t("Der allgemeine Chat hat geantwortet") : t("Im allgemeinen Chat gab es einen Fehler"), sub: lastTask(""), button: t("Ansehen"), run: onGeneral });
  for (const r of ready.filter((x) => !inPlan.has(x.id)).slice(0, 2)) {
    const last = lastTask(r.id), title = needs(r.id) ? t("{name} braucht dich", { name: r.name }) : stand(r.id) === "fertig" ? t("{name} ist fertig", { name: r.name }) : t("Arbeit von {name}", { name: r.name });
    rows.push({ key: r.id, Icon: Eye, hot: true, title: last ? `${title}: ${last}` : title, sub: r.files === 1 ? t("1 Datei, noch nicht übernommen") : t("{n} Dateien, noch nicht übernommen", { n: r.files }), button: t("Ansehen"), run: () => onOpen(r.id) });
  }
  if (red) rows.push({ key: "check", Icon: CircleX, title: t("Prüfung fehlgeschlagen: {name}", { name: red.c.name }), sub: t("Auf GitHub, Branch {branch}", { branch: red.g.branch }), button: t("Beheben"), run: () => void fix(red) });
  if (card && people.length) rows.push({ key: "card", Icon: SquareKanban, title: t("Karte «{title}»", { title: card.t.title }), sub: t("Offen auf dem Board, noch niemand dran"), button: t("Starten"), run: () => void begin({ text: "", files: [], route: cardPrompt(card.md), card: card.t.path }, chosen || null) });

  const agentMenu = (now: string | null, pickAgent: (id: string) => void): MenuItem[] => people.map((p) => ({ label: withJob(p), checked: p.id === now, onClick: () => pickAgent(p.id) }));
  const composer = (placeholder: string) => (
    <div className={`composer start-field${drag ? " drag" : ""}`} onClick={(e) => { if (e.target === e.currentTarget) field.current?.focus(); }}>
      {drag && <div className="drop-hint"><Paperclip size={18} aria-hidden="true" />{t("Dateien oder Ordner loslassen zum Anhängen")}</div>}
      {files.length > 0 && !draft && <div className="attach-list">{files.map(({ path, dir }) => (
        <span key={path} className="attach-chip" title={path}>{dir ? <Folder size={14} aria-hidden="true" /> : <FileText size={14} aria-hidden="true" />}<span className="attach-name">{path.split(/[\\/]/).pop()}</span>
          <button aria-label={t("{name} entfernen", { name: path })} onClick={() => setFiles((x) => x.filter((y) => y.path !== path))}><X size={12} aria-hidden="true" /></button></span>))}</div>}
      <textarea ref={field} rows={draft ? 1 : 3} value={text} disabled={!!busy} aria-label={placeholder} placeholder={placeholder} onChange={(e) => { setText(e.target.value); setErr(""); }}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!e.repeat) send(); } }} />
      <div className="composer-bar">
        {!draft && <button type="button" className="composer-plus" disabled={!!busy} title={t("Dateien oder Ordner anhängen (oder ins Fenster ziehen)")} aria-label={t("Dateien oder Ordner anhängen")} aria-haspopup="menu" aria-expanded={!!plus} onClick={(e) => setPlus(under(e))}><Plus size={18} aria-hidden="true" /></button>}
        <Dictate disabled={!!busy} active={visible} onText={(x) => { setText((v) => (!v ? x : /\s$/.test(v) ? v + x : `${v} ${x}`)); field.current?.focus(); }} />
        {!draft && people.length > 0 && <MenuButton className="start-who" label={t("Wer soll es machen?")} items={[
          { label: t("Lenzo wählt, wer es macht"), checked: chosen === null, onClick: () => setWho(null) }, "sep", ...agentMenu(chosen, setWho), "sep",
          { label: t("Allgemeiner Chat"), checked: chosen === "", onClick: () => setWho("") },
        ]}>{chosen === null ? (people.length > 1 ? t("Lenzo wählt, wer es macht") : people[0].name) : chosen ? nameOf(chosen) : t("Allgemeiner Chat")}</MenuButton>}
        <span className="spacer" />
        <button type="button" className="start-send" disabled={!!busy || (!text.trim() && (!!draft || !files.length))} title={t("Losschicken (Enter)")} aria-label={t("Losschicken")} onClick={send}><ArrowUp size={17} aria-hidden="true" /></button>
      </div>
      {plus && <ContextMenu x={plus.x} y={plus.y} onClose={() => setPlus(null)} items={[{ label: t("Dateien…"), icon: FileText, onClick: () => void pick(false) }, { label: t("Ordner…"), icon: Folder, onClick: () => void pick(true) }]} />}
    </div>
  );
  const state = (
    <div className="start-state" role="status">
      {busy && <p><LoaderCircle size={15} className="spin" aria-hidden="true" />{busy}<button type="button" className="link-btn" onClick={cancel}>{t("Abbrechen")}</button></p>}
      {err && <p className="error">{err}</p>}
      {choose && <div className="start-choose"><b>{t("Lenzo konnte nicht wählen. Wer soll es machen?")}</b>
        <div>{people.map((p) => <button type="button" key={p.id} onClick={() => deliver(choose, p.id, "du")}><AgentAvatar name={p.name} size={18} />{p.name}</button>)}</div></div>}
    </div>
  );

  const waits = (p: Plan, s: PlanStep) => {
    const open = s.after.filter((a) => p.steps[a].state !== "fertig");
    if (open.length) return t("Beginnt, sobald du die Arbeit von {names} übernommen hast", { names: [...new Set(open.map((a) => nameOf(p.steps[a].agent)))].join(", ") });
    return p.started ? t("Kommt dran, sobald {name} frei ist", { name: nameOf(s.agent) }) : "";
  };
  const stepText = (p: Plan, s: PlanStep) => {
    return s.state === "offen" ? waits(p, s) : s.state === "laeuft" ? (needs(s.agent) ? t("{name} braucht dich", { name: nameOf(s.agent) }) : t("{name} ist dran", { name: nameOf(s.agent) }))
      : s.state === "bereit" ? (s.red ? t("Prüfung rot, noch nicht übernommen") : t("Fertig, noch nicht übernommen")) : s.state === "fertig" ? t("Erledigt") : t("Angehalten: gestoppt, fehlgeschlagen oder verworfen");
  };
  const steps = (p: Plan) => (
    <ol className="start-plan">
      {p.steps.map((s, i) => {
        const Icon = STEP_ICON[s.state], free = s.state === "offen" || s.state === "stopp", sub = stepText(p, s);
        return (
          <li key={i} className={`is-${s.state}`}>
            {p.started ? <Icon size={16} className={s.state === "laeuft" ? "spin" : ""} aria-hidden="true" /> : <span className="start-nr">{i + 1}</span>}
            <div className="start-what"><b>{s.title}</b>{!p.started && <span title={s.task}>{s.task}</span>}{sub && <small>{sub}</small>}</div>
            {s.state === "stopp" && <>
              <button type="button" onClick={() => onEditPlan((x) => setStep(x, i, { state: "offen" }))}>{t("Nochmals")}</button>
              <button type="button" onClick={() => onEditPlan((x) => setStep(x, i, { state: "fertig" }))} title={t("Als erledigt markieren, damit es weitergeht")}>{t("Erledigt")}</button>
            </>}
            {p.started && s.state !== "offen" && s.state !== "fertig" && <button type="button" onClick={() => onOpen(s.agent)}>{t("Ansehen")}</button>}
            {free ? <MenuButton label={t("Wer macht «{title}»?", { title: s.title })} items={agentMenu(s.agent, (id) => onEditPlan((x) => setStep(x, i, { agent: id })))}><AgentAvatar name={nameOf(s.agent)} size={18} />{nameOf(s.agent)}</MenuButton>
              : <span className="start-by"><AgentAvatar name={nameOf(s.agent)} size={18} />{nameOf(s.agent)}</span>}
          </li>
        );
      })}
    </ol>
  );

  if (draft) return (
    <div className="start-view is-plan">
      <header className="chat-head start-head"><span className="spacer" /><div className="chat-tools">{tools}</div></header>
      <div className="start-scroll">
        <div className="start-col">
          <p className="start-said">{draft.text}</p>
          <h2>{COUNT[draft.steps.length]}</h2>
          <p className="muted">{t("Es startet erst, wenn du auf «Loslegen» klickst.")}</p>
          {steps(draft)}
          <div className="start-actions">
            <button type="button" className="primary-btn" disabled={!!busy} onClick={() => onEditPlan((p) => ({ ...p, started: true }))}>{t("Loslegen")}</button>
            <button type="button" disabled={!!busy} onClick={() => field.current?.focus()}>{t("Plan ändern")}</button>
            <MenuButton items={agentMenu(null, (id) => { cancel(); onPlan(null); setText(""); onGive(id, { text: draft.text, files: draft.files ?? [], by: "du" }); })}>{t("Ein Agent macht alles")}</MenuButton>
            <button type="button" className="link-btn" onClick={() => { cancel(); setText(draft.text); setFiles(draft.files ?? []); setErr(""); onPlan(null); }}>{t("Zurück zum Auftrag")}</button>
          </div>
        </div>
      </div>
      <div className="start-foot start-col">{state}{composer(t("Was soll am Plan anders sein?"))}</div>
    </div>
  );
  return (
    <div className="start-view">
      <header className="chat-head start-head"><button type="button" className="link-btn start-history" onClick={onGeneral}>{t("Allgemeiner Chat")}</button><span className="spacer" /><div className="chat-tools">{tools}</div></header>
      {notice}
      <div className="start-scroll">
        <div className="start-col start-top">
          <h1>{t("Was möchtest du erledigen?")}</h1>
          {composer(t("Zum Beispiel: Kunden sollen online einen Tisch reservieren können"))}
          {state}
          {plan && !draft && (
            <section className="start-block" aria-label={t("Dein Plan")}>
              <h2>{active ? t("Dein Plan") : <><Check size={16} aria-hidden="true" />{t("Alles erledigt")}</>}
                <button type="button" className="link-btn" onClick={active ? onEndPlan : () => onPlan(null)}>{active ? t("Plan beenden") : t("Schliessen")}</button></h2>
              <p className="muted start-short" title={plan.text}>{plan.text}</p>
              {steps(plan)}
            </section>
          )}
          {rows.length > 0 && (
            <section className="start-block">
              <h2>{t("Oder hier weitermachen")}</h2>
              <ul className="start-rows">{rows.slice(0, 3).map((r) => (
                <li key={r.key} className={r.hot ? "hot" : ""}><r.Icon size={16} aria-hidden="true" /><div className="start-what"><b title={r.title}>{r.title}</b><small>{r.sub}</small></div>
                  <button type="button" disabled={!!busy} onClick={r.run}>{r.button}</button></li>))}</ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
