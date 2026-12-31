// Ein offenes Projekt: in der Mitte das Gespräch (allgemeiner Chat oder ein Agent), rechts bei Bedarf Plan, Code, Browser und der Rest.
// Mehrere Projekte können gleichzeitig offen sein. Nicht sichtbare bleiben geladen, ihre Agenten arbeiten weiter.
// Die Seitenleiste (App) bekommt den Zustand über `onSnapshot` und steuert über die Methoden des Handles.
import { Boundary } from "./Boundary";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useReducer, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Editor, { DiffEditor } from "@monaco-editor/react";
import { invoke } from "./invoke";
import { pickSave } from "./pick";
import { Brain, Building2, ClipboardList, Ellipsis, GitBranch, Code2, FileCode2, FolderTree, Globe, ListChecks, Maximize2, Minimize2, PackageCheck, MessageSquare, PanelRightOpen, Rocket, ScrollText, Sparkles, RefreshCw, Save, SquareTerminal, SquareKanban, X, Users, type LucideIcon, Columns2, GitCompare } from "lucide-react";
import { AgentReader } from "./AgentReader";
import { LogView } from "./LogView";
import { MemoryView } from "./MemoryView";
import { GitView } from "./GitView";
import { BauplanForm } from "./BauplanForm";
import { Browser } from "./Browser";
import { Chat, type ChatStatus, type RunRequest } from "./Chat";
import { Jobs } from "./Jobs";
import { Manage } from "./Manage";
import { PlanDoc } from "./PlanDoc";
import { Terminal } from "./Terminal";
import { terminalPrompt, terminalShown } from "./terminalTask";
import { Tree, type Entry } from "./Tree";
import { deployFor } from "./deploy";
import { BAUPLAN_PATH, emptyBauplan, isComplete, parse, serialize, type Bauplan } from "./bauplan";
import { resultMessage, taskMessage } from "./delegation";
import { fileIcon } from "./fileIcons";
import { loadProfiles, type AgentProfile } from "./agentProfiles";
import { loadUser } from "./teammate";
import { ProjectBoard } from "./ProjectBoard";
import { acceptLive, boardProject, boardTickets, newBoardTicket, type BoardMsg, type Files } from "./board";
import { BusinessPlan, pointLabel } from "./BusinessTab";
import { BUSINESS_PATH, TOTAL, applyPatch, assumptionCards, done, emptyPlan, isEmpty, parsePlan, patched, serialize as serializePlan, talkNote, talkPrompt, type AskFor, type Plan, type PlanPatch } from "./businessplan";
import { GivenNote, Start, modelFor, type Given } from "./StartView";
import type { Ordered, PhoneHandle } from "./phone";
import { withAttachments } from "./attachments";
import { ONE_FROM, PHONE_NAME, START_FROM, START_NAME, candidates, changePlan, chooseFor, fromOf, loadPlan, newPlan, nextSteps, planDone, readFrom, savePlan, setStep, type By, stepDropped, stepEnded, stepPrompt, stepShown, stepTaken, type Plan as StartPlan } from "./start";
import { BOARD_FROM, cardPrompt, cardShown, doneCard, finishCard, resetCard, staleCards, startCard, waitingCards, type CardOffer } from "./boardAgent";
import { withBody } from "./tickets";
import { AGENDA_TOKEN, agenda } from "./calendar";
import { JOBS_PATH, PLAN_FROM, finishJob, isDue, newJob, nextPlanJob, parseJobs, serializeJobs, startJob, type Job } from "./job-store";
import { areas, type Area, type Usage } from "./usage";
import { Resizer, useWidth } from "./Resizer";
import { LiveTeamButton, LiveTeamPanel, useLiveTeam } from "./LiveTeamPanel";
import { isMember } from "./liveTeam";
import { Mirror, Outbox, chatLog, type RemoteAgent, type ShareMsg, type SharedItem } from "./liveShare";
import { RemoteChat } from "./RemoteChat";
import { ChangesView } from "./ChangesView";
import { CoEditor } from "./CoEditor";
import { Markdown } from "./Markdown";
import { CoDoc, colorFor, isCoMsg, type CoMsg } from "./coDoc";
import { loadOpenChats, saveOpenChats } from "./chatStore";
import { releaseCopy } from "./workCopy";
import { MEMORY_PATH, parseMemory } from "./memory";
import { PROJECT_MD, introPrompt, shouldOfferIntro, skipIntro } from "./intro";
import { changesMsg, diffMsg, overlaps, personalBranch, touchedPath, type ChangeMsg, type MemberChanges } from "./liveChanges";
import type { GitStatus } from "./git";
import { AlertTriangle } from "lucide-react";
import { ask } from "./Ask";
import { t, locale } from "./i18n";

interface Tab { path: string; name: string; content: string; dirty: boolean }
/** Was rechts neben dem Gespräch offen ist. «chat» = nichts, das Gespräch hat die ganze Breite. */
export type ProjectTab = "chat" | "plan" | "business" | "board" | "jobs" | "managen" | "code" | "browser" | "protokoll" | "gedaechtnis" | "git";
// Drei Bereiche immer sichtbar, der Rest im Menü «…». Welche drei, hängt von der Nutzungsart ab (usage.ts).
const AREA_META: Record<Area, [string, LucideIcon]> = {
  chat: ["Chat", MessageSquare], plan: ["Plan", ClipboardList], business: [t("Businessplan"), Building2], board: ["Board", SquareKanban], code: ["Code", Code2], browser: ["Browser", Globe], jobs: ["Jobs", ListChecks], managen: ["Managen", PackageCheck],
  git: ["Git", GitBranch], terminal: ["Terminal", SquareTerminal], protokoll: ["Protokoll", ScrollText], gedaechtnis: ["Gedächtnis", Brain],
};
const withMeta = (list: Area[]) => list.map((a) => [a, ...AREA_META[a]] as [Area, string, LucideIcon]);
export const folderName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() || p;
const BUSY: ChatStatus[] = ["denkt", "schreibt", "arbeitet", "freigabe"];

/** Was die Seitenleiste über ein Projekt wissen muss */
export interface ProjectSnapshot {
  name: string;
  draft: boolean;
  /** Ohne fertigen Plan nimmt ein neues Projekt noch keine Aufträge an */
  locked: boolean;
  chats: string[];
  statuses: Record<string, ChatStatus>;
  workingFor: Record<string, string>;
  win: string | null;
  tab: ProjectTab;
  /** Live-Team: die anderen Mitglieder mit ihren Agenten */
  remote: { member: string; name: string; online: boolean; agents: RemoteAgent[]; branch?: string; files: number; conflicts: number; sessions: { doc: string; title: string }[] }[];
  remoteWin: { member: string; agent: string } | null;
  /** Aktueller Git-Branch und Zahl geänderter Dateien */
  branch?: string;
  changed?: number;
}

export interface ProjectHandle extends PhoneHandle {
  openChat(id: string): void;
  closeChat(id: string): void;
  newChat(id: string): void;
  /** Der allgemeine Chat */
  showGeneral(): void;
  /** «Loslegen» */
  showStart(): void;
  /** Fragt nach, wenn noch etwas offen ist. true = darf geschlossen werden */
  confirmClose(): Promise<boolean>;
  /** Live-Team: bei einem gemeinsamen Dokument mitmachen */
  joinCo(doc: string): void;
  /** Live-Team: Änderungen aller im Team zeigen */
  openChanges(): void;
  /** Live-Team: Chat eines Agenten von jemand anderem mitlesen */
  openRemote(member: string, agent: string): void;
  /** Bereich öffnen (Befehlspalette) */
  setTab(area: Area): void;
  /** Projekt kennenlernen lassen: Übersicht und Gedächtnis anlegen (intro.ts) */
  introduce(): void;
}

interface Props {
  root: string;
  active: boolean;
  profiles: AgentProfile[];
  profilesVersion: number;
  team: string[];
  /** Manager dieses Projekts (Agenten-ID) */
  manager?: string | null;
  /** Agenten ins Team dieses Projekts holen */
  onJoinTeam?: (ids: string[]) => void;
  theme: "light" | "dark";
  initialAgent?: string;
  /** Wer hier auf eine Antwort oder Freigabe von dir wartet ("" = allgemeiner Chat) */
  asks?: string[];
  onSnapshot: (s: ProjectSnapshot) => void;
  onMenu: (x: number, y: number, id: string) => void;
  onClose: () => void;
  onNewProject: () => void;
  onMoved: (newRoot: string) => void;
  onError: (msg: string) => void;
  onOpenSettings?: (section: string) => void;
  usage?: Usage;
}

export const ProjectView = forwardRef<ProjectHandle, Props>(function ProjectView(props, ref) {
  const { root, active, profiles, profilesVersion, team, theme, onError } = props;
  const [entries, setEntries] = useState<Entry[]>([]);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  // Zweite Datei rechts daneben (wie «Editor teilen» in VS Code). Neue Dateien landen in der Seite, die zuletzt angeklickt wurde.
  const [rightFile, setRightFile] = useState<string | null>(null);
  const [focusSide, setFocusSide] = useState<"links" | "rechts">("links");
  // Vergleich: «seiten» = links gegen rechts, «git» = die Datei gegen den letzten Commit (was der Agent geändert hat)
  const [compare, setCompare] = useState<null | "seiten" | { git: string; base: string }>(null);
  // Markdown wie in IntelliJ: Text, beides nebeneinander oder nur die Ansicht wie auf GitHub (gemerkt)
  const [mdView, setMdViewRaw] = useState<"code" | "geteilt" | "vorschau">(() => { try { const v = localStorage.getItem("lenzo.mdView"); return v === "code" || v === "vorschau" ? v : "geteilt"; } catch { return "geteilt"; } });
  const setMdView = (v: "code" | "geteilt" | "vorschau") => { setMdViewRaw(v); try { localStorage.setItem("lenzo.mdView", v); } catch { /* egal */ } };
  const mdFrame = (t: Tab, editor: React.ReactNode) => !/\.(md|markdown|mdx)$/i.test(t.path) ? editor : (
    <div className="md-frame">
      <div className="md-bar">
        <div className="segmented" role="tablist" aria-label="Markdown-Ansicht">
          {([["code", "Code"], ["geteilt", "Geteilt"], ["vorschau", "Vorschau"]] as const).map(([v, label]) => (
            <button key={v} role="tab" aria-selected={mdView === v} className={mdView === v ? "on" : ""} onClick={() => setMdView(v)}>{label}</button>
          ))}
        </div>
      </div>
      <div className={`md-body ${mdView}`}>
        {mdView !== "vorschau" && <div className="md-code">{editor}</div>}
        {mdView !== "code" && <div className="md-preview-wrap"><Markdown className="md-preview" text={t.content} breaks={false} /></div>}
      </div>
    </div>
  );
  const show = (path: string) => { if (rightFile !== null && focusSide === "rechts") setRightFile(path); else setActiveFile(path); };
  const [showTerm, setShowTerm] = useState(false);
  // Befehl fürs Terminal beim Veröffentlichen, mit Zähler, damit ein zweiter Klick eine neue Sitzung startet
  const [termCommand, setTermCommand] = useState<{ cmd: string; n: number } | null>(null);
  // Neues Projekt: Planung ist Pflicht, bevor der Agent arbeitet. Bestehende Repos öffnen ohne Sperre.
  const [isNew, setIsNew] = useState(() => localStorage.getItem(`lenzo.new:${root}`) === "1");
  // Entwurf: neues Projekt im Datenordner der App, bis du es mit «Speichern unter» ablegst
  const [draft, setDraft] = useState(false);
  // Bestehendes Projekt ohne Übersicht und Gedächtnis: einmal fragen, ob Lenzo es kennenlernen soll
  const [introOffer, setIntroOffer] = useState(false);
  // Gibt es schon eine Übersicht oder ein Gedächtnis? null = noch nicht gelesen
  const [known, setKnown] = useState<boolean | null>(null);
  // Plan-Reiter: nach dem ersten Ausfüllen das freie Dokument, sonst die Knöpfe. `planFresh` zeigt den Hinweis «Dein Plan steht».
  const [planView, setPlanView] = useState<"doc" | "form">("doc");
  const [planFresh, setPlanFresh] = useState(false);
  const [bauplan, setBauplan] = useState<Bauplan | null>(null);
  // Was rechts offen ist, merkt sich Lenzo pro Projekt. Neue Projekte beginnen nur mit dem Gespräch (dort wird geplant).
  // Die KI startet erst, wenn man ihr schreibt (Chat.tsx).
  const [projectTab, setProjectTabRaw] = useState<ProjectTab>(() => {
    const saved = localStorage.getItem(`lenzo.panel:${props.root}`) as ProjectTab | null;
    return !props.initialAgent && saved && saved in AREA_META ? saved : "chat";
  });
  const setProjectTab = (t: ProjectTab) => { setProjectTabRaw(t); try { localStorage.setItem(`lenzo.panel:${root}`, t); } catch { /* egal */ } };
  const panelOpen = projectTab !== "chat";
  // Die rechte Seite deckt das Gespräch zu: auf Wunsch («Ganze Breite») oder wenn das Fenster für beides zu schmal ist
  const [wide, setWide] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const covered = panelOpen && (wide || narrow);
  const frameRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { if (el.clientWidth) setNarrow(el.clientWidth < 760); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  /** Das Gespräch zeigen, auch wenn es gerade zugedeckt ist */
  const uncover = () => { if (narrow) setProjectTab("chat"); else setWide(false); };
  // Aufträge an Chats ("" = allgemeiner Chat): Jobs, Aufträge vom Buddy, Ergebnisse zurück. Der Chat holt sie ab (onRunTaken).
  // Mehrere kurz nacheinander (zum Beispiel vom Handy) stehen an, damit keiner verloren geht.
  const [tasks, setTasks] = useState<Record<string, RunRequest[]>>({});
  const taskN = useRef(0);
  const giveTask = (id: string, req: Omit<RunRequest, "n">) => { const r = { ...req, n: ++taskN.current }; setTasks((t) => ({ ...t, [id]: [...(t[id] ?? []), r] })); };
  const takeTask = (id: string) => { const n = tasks[id]?.[0]?.n; setTasks((t) => ({ ...t, [id]: (t[id] ?? []).filter((r) => r.n !== n) })); };
  // Wer gerade für wen arbeitet: Agent → Auftraggeber
  const [workingFor, setWorkingFor] = useState<Record<string, string>>({});
  // Ein Agent hat eine Webseite abgerufen: der Browser-Reiter zeigt sie mit, das Agenten-Fenster rechts daneben
  const [follow, setFollow] = useState<{ url: string; by: string; n: number }>({ url: "", by: "", n: 0 });
  const [pages, setPages] = useState<Record<string, string[]>>({});
  const [readerHidden, setReaderHidden] = useState<Record<string, boolean>>({});
  const [statuses, setStatuses] = useState<Record<string, ChatStatus>>({});
  const setStatus = useCallback((id: string, st: ChatStatus) => setStatuses((m) => (m[id] === st ? m : { ...m, [id]: st })), []);
  // Offene Chats: "" ist der allgemeine Chat im Projekt, sonst die ID eines Agenten. `win` ist der Agent, mit dem man gerade spricht (null = allgemeiner Chat).
  const [chats, setChats] = useState<string[]>(() => [...new Set(["", ...loadOpenChats(props.root, loadProfiles().map((p) => p.id)), ...(props.initialAgent ? [props.initialAgent] : [])])]);
  const chatsRef = useRef(chats);
  chatsRef.current = chats;
  useEffect(() => saveOpenChats(root, chats), [root, chats]);
  // «Neuer Chat» beginnt leer, sonst lädt ein Fenster den letzten Chat des Agenten
  const [freshChats, setFreshChats] = useState<Record<string, boolean>>({});
  const [win, setWin] = useState<string | null>(props.initialAgent ?? null);
  // Ohne Agent im Vordergrund steht hier «Loslegen» (StartView.tsx), oder der allgemeine Chat, wenn du ihn öffnest
  const [general, setGeneral] = useState(false);
  const showGeneral = () => { setWin(null); setGeneral(true); uncover(); };
  const showStart = () => { setWin(null); setGeneral(false); uncover(); };
  const [chatGen, setChatGen] = useState<Record<string, number>>({});
  const [stops, setStops] = useState<Record<string, number>>({});
  const tabsRef = useRef<Tab[]>([]);
  tabsRef.current = tabs;
  // Ohne fertigen Plan laufen auch keine Routinen
  const planMissingRef = useRef(false);

  const fail = (e: unknown) => onError(String(e));
  const chatName = (id: string) => (id ? profiles.find((p) => p.id === id)?.name ?? "Agent" : "Allgemein");

  // Live-Team: andere arbeiten am gleichen Projekt mit (LiveTeamPanel.tsx). Eigene Agenten und Chats gehen an sie,
  // ihre kommen hierher (liveShare.ts). «lenzo.liveShare» = "0" schaltet das Teilen der eigenen Chats ab.
  const mirror = useRef(new Mirror());
  const [mirrorV, bumpMirror] = useReducer((x: number) => x + 1, 0);
  const outbox = useRef(new Outbox());
  const itemsRef = useRef<Record<string, SharedItem[]>>({});
  const sharing = () => { try { return localStorage.getItem("lenzo.liveShare") !== "0"; } catch { return true; } };
  const live = useLiveTeam(root, (msg) => {
    const t = liveRef.current.team;
    if (!t) return;
    const me = t.state.me.id, m = msg as ShareMsg;
    // Jemand ist neu verbunden: eigene Agenten gleich schicken, nicht erst beim nächsten Takt
    if ((msg as { k: string }).k === "hello") { void liveRef.current.post(agentsRef.current()); return; }
    if (m.k === "chat-req" && m.to === me) {
      if (sharing()) void liveRef.current.post(chatLog(me, m.from, m.agent, itemsRef.current[m.agent] ?? []));
      return;
    }
    // Board: ein Ticket hat sich bei jemand anderem geändert. Nur übernehmen, wenn es neuer ist als hier.
    if ((msg as { k: string }).k === "board") {
      const b = msg as unknown as BoardMsg;
      if (b.from === me) return;
      void invoke<Files>("board_read", { dir: root })
        .then((local) => (acceptLive(local[b.name], b) ? invoke("board_write", { dir: root, name: b.name, content: b.content }).then(() => setBoardVersion((v) => v + 1)) : undefined))
        .catch(() => {});
      return;
    }
    // Teil 4: gemeinsam bearbeiten (Einladungen merken, Updates ans offene Dokument)
    if (isCoMsg(msg as { k: string })) {
      const co = msg as CoMsg;
      if (co.from === me) return;
      if (co.k === "co-open") { sessionsRef.current.set(co.doc, { title: co.title, host: co.from }); bumpMirror(); }
      else if (co.k === "co-close") { if (sessionsRef.current.get(co.doc)?.host === co.from) { sessionsRef.current.delete(co.doc); bumpMirror(); } }
      else coRef.current?.co.receive(co);
      return;
    }
    // Teil 3: Änderungen der anderen und Diffs auf Anfrage
    const c = msg as ChangeMsg;
    if (c.k === "changes" && c.from !== me && Array.isArray(c.files)) { changesRef.current.set(c.from, { branch: String(c.branch ?? ""), files: c.files.slice(0, 300) }); bumpMirror(); return; }
    if (c.k === "diff-req" && c.to === me) {
      // Nur Dateien, die ich wirklich geändert habe
      if (!gitRef.current?.files.some((f) => f.path === c.path)) return;
      void invoke<string>("git_diff", { dir: root, path: c.path }).then((d) => liveRef.current.post(diffMsg(me, c.from, c.path, d)), () => {});
      return;
    }
    if (c.k === "diff" && c.to === me) { setDiff({ member: c.from, path: c.path, diff: c.diff }); return; }
    if (mirror.current.apply(m, me)) bumpMirror();
  });
  const liveRef = useRef(live);
  liveRef.current = live;
  const meId = live.team?.state.me.id ?? "";
  const member = !!live.team && isMember(live.team.state);
  const shareItems = (id: string, items: SharedItem[]) => {
    itemsRef.current[id] = items;
    // Welcher Agent welche Datei geändert hat (für «Mila ändert src/api.ts»)
    for (const it of items) if (it.kind === "tool") { const p = touchedPath(it.text, root); if (p) touchedBy.current[p] = chatName(id); }
    if (!member || !sharing()) return;
    for (const c of outbox.current.changes(id, items)) void live.post({ k: "chat", from: meId, agent: id, index: c.index, item: c.item });
  };
  // Eigene Agenten mit Status: bei jeder Änderung, nach dem Verbinden und alle 20 Sekunden
  const agentsMsg = (): ShareMsg => ({
    k: "agents", from: meId,
    agents: sharing() ? chats.map((id) => {
      const p = profiles.find((x) => x.id === id);
      return { id, name: chatName(id), title: p?.title, avatar: p?.avatar ? { icon: p.avatar.icon, color: p.avatar.color } : undefined, status: statuses[id] ?? "bereit", workingFor: workingFor[id] ? chatName(workingFor[id]) : undefined };
    }) : [],
  });
  const agentsRef = useRef(agentsMsg);
  agentsRef.current = agentsMsg;
  useEffect(() => { if (member && live.status === "verbunden") void live.post(agentsMsg()); }, [member, live.status, chats, statuses, workingFor]);
  useEffect(() => {
    if (live.status !== "verbunden") return;
    // Neu verbunden: alles noch einmal schicken, damit niemand Lücken hat
    outbox.current.reset();
    for (const [id, items] of Object.entries(itemsRef.current)) shareItems(id, items);
    const beat = setInterval(() => { if (liveRef.current.team && isMember(liveRef.current.team.state)) void liveRef.current.post(agentsRef.current()); }, 20_000);
    return () => clearInterval(beat);
  }, [live.status, member]);
  // Teil 3: eigener Git-Stand (alle 4 Sekunden), die Stände der anderen, Diffs und gleiche Dateien
  const changesRef = useRef(new Map<string, MemberChanges>());
  const touchedBy = useRef<Record<string, string>>({});
  const [gitNow, setGitNow] = useState<GitStatus | null>(null);
  const gitRef = useRef(gitNow);
  gitRef.current = gitNow;
  const [diff, setDiff] = useState<{ member: string; path: string; diff: string } | null>(null);
  const [changesOpen, setChangesOpen] = useState(false);
  useEffect(() => {
    if (!member || live.status !== "verbunden" || draft) return;
    let last = "", lastAt = 0;
    const poll = async () => {
      const s = await invoke<GitStatus>("git_status", { dir: root }).catch(() => null);
      if (!s) return;
      setGitNow(s);
      if (!s.isRepo) return;
      const msg = changesMsg(liveRef.current.team!.state.me.id, s.branch, s.files, touchedBy.current);
      const sig = JSON.stringify(msg);
      // Bei Änderung sofort, sonst alle 20 Sekunden (für alle, die neu dazukommen)
      if (sig !== last || Date.now() - lastAt > 20_000) { last = sig; lastAt = Date.now(); void liveRef.current.post(msg); }
    };
    void poll();
    const t = setInterval(() => void poll(), 4000);
    return () => clearInterval(t);
  }, [member, live.status, root, draft]);
  const myFiles = (gitNow?.files ?? []).map((f) => ({ path: f.path, status: f.status, ...(touchedBy.current[f.path] ? { by: touchedBy.current[f.path] } : {}) }));
  const teamChanges = live.team && member ? live.team.state.members.filter((m) => m.id !== meId).map((m) => ({ member: m.id, name: m.name, online: live.team!.online(m.id), changes: changesRef.current.get(m.id) })) : [];
  const overlap = overlaps(myFiles, teamChanges.filter((t) => t.changes).map((t) => ({ member: t.member, name: t.name, changes: t.changes! })));
  const askDiff = (memberId: string, path: string) => { setDiff(null); void live.post({ k: "diff-req", from: meId, to: memberId, path }); };
  const ownBranch = async () => {
    const name = personalBranch(loadUser().name);
    const branches = await invoke<string[]>("git_branches", { dir: root }).catch(() => [] as string[]);
    await invoke("git_switch", { dir: root, name, create: !branches.includes(name) });
    setGitNow(await invoke<GitStatus>("git_status", { dir: root }));
  };

  // Teil 4: gemeinsam bearbeiten. Höchstens ein offenes Dokument; der Gastgeber speichert automatisch in seine Datei.
  const sessionsRef = useRef(new Map<string, { title: string; host: string }>());
  const coRef = useRef<{ co: CoDoc; path: string; title: string; host: string; isHost: boolean } | null>(null);
  const [coOpen, setCoOpen] = useState<{ path: string; title: string; host: string; isHost: boolean } | null>(null);
  const [coSaved, setCoSaved] = useState("");
  const newCo = (path: string) => new CoDoc(path, meId, (m) => void liveRef.current.post(m), { name: loadUser().name.trim() || "Ich", color: colorFor(meId) });
  const closeCo = () => {
    const c = coRef.current;
    if (!c) return;
    if (c.isHost) void live.post({ k: "co-close", from: meId, doc: c.path });
    c.co.close();
    coRef.current = null;
    setCoOpen(null);
  };
  const shareCo = async (path: string, title: string) => {
    if (!member) { setLiveOpen(true); return; }
    closeCo();
    const content = await invoke<string>("read_file", { path: `${root}/${path}` }).catch(() => "");
    const co = newCo(path);
    co.seed(content);
    let timer: ReturnType<typeof setTimeout> | undefined;
    co.text.observe(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const content = co.text.toString();
        // JSON (z. B. das Gedächtnis) nur speichern, wenn es gültig ist: halb getippt würde es die Datei zerstören
        if (path.endsWith(".json")) { try { JSON.parse(content); } catch { setCoSaved(t("nicht gespeichert, JSON ist gerade unvollständig")); return; } }
        void invoke("write_file", { path: `${root}/${path}`, content })
          .then(() => setCoSaved(t("gespeichert {time}", { time: new Date().toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" }) })), (e) => setCoSaved(String(e)));
      }, 1200);
    });
    coRef.current = { co, path, title, host: loadUser().name.trim() || "Ich", isHost: true };
    setCoOpen({ path, title, host: coRef.current.host, isHost: true });
    void live.post({ k: "co-open", from: meId, doc: path, title, host: coRef.current.host });
  };
  const joinCo = (path: string) => {
    const s = sessionsRef.current.get(path);
    if (!s || !member) return;
    closeCo();
    const co = newCo(path);
    const host = live.team?.state.members.find((m) => m.id === s.host)?.name ?? "Teammitglied";
    coRef.current = { co, path, title: s.title, host, isHost: false };
    setCoOpen({ path, title: s.title, host, isHost: false });
    co.requestSync();
  };
  // Gastgeber: Einladung regelmässig wiederholen, damit auch Neue sie sehen
  useEffect(() => {
    if (!coOpen?.isHost || live.status !== "verbunden") return;
    const t = setInterval(() => void liveRef.current.post({ k: "co-open", from: meId, doc: coOpen.path, title: coOpen.title, host: coOpen.host }), 20_000);
    return () => clearInterval(t);
  }, [coOpen, live.status]);
  useEffect(() => () => closeCo(), []);

  // Mitlese-Fenster
  const [remoteWin, setRemoteWin] = useState<{ member: string; agent: string } | null>(null);
  const openRemote = (memberId: string, agent: string) => {
    setRemoteWin({ member: memberId, agent });
    void live.post({ k: "chat-req", from: meId, to: memberId, agent });
  };
  const remote = live.team && member
    ? live.team.state.members.filter((m) => m.id !== meId).map((m) => {
        const ch = changesRef.current.get(m.id);
        const sessions = [...sessionsRef.current.entries()].filter(([, s]) => s.host === m.id).map(([doc, s]) => ({ doc, title: s.title }));
        return { member: m.id, name: m.name, online: live.team!.online(m.id), agents: mirror.current.members.get(m.id)?.agents ?? [], branch: ch?.branch, files: ch?.files.length ?? 0, conflicts: overlap.filter((o) => o.others.some((x) => x.member === m.id)).length, sessions };
      })
    : [];
  const remoteKey = JSON.stringify(remote.map((r) => [r.member, r.online, r.branch, r.files, r.conflicts, r.sessions, r.agents.map((a) => [a.id, a.status, a.name])]));
  const [liveOpen, setLiveOpen] = useState(false);
  // Neue Beitrittsanfrage: Fenster gleich zeigen, wenn dieses Projekt vorne ist
  const requests = live.team?.requests.size ?? 0;
  useEffect(() => { if (requests > 0 && active) setLiveOpen(true); }, [requests]);


  // Beim Öffnen und nach «Speichern unter»: Dateibaum, Plan und ob es ein Entwurf ist
  useEffect(() => {
    let gone = false;
    (async () => {
      try {
        const [list, plan, isDraft, hasProjectMd, hasMemory] = await Promise.all([
          invoke<Entry[]>("list_dir", { path: root }),
          invoke<string>("read_file", { path: `${root}/${BAUPLAN_PATH}` }).then(parse, () => null),
          invoke<boolean>("is_draft", { path: root }).catch(() => false),
          invoke<string>("read_file", { path: `${root}/${PROJECT_MD}` }).then((t) => !!t.trim(), () => false),
          invoke<string>("read_file", { path: `${root}/${MEMORY_PATH}` }).then((t) => parseMemory(t).length > 0, () => false),
        ]);
        if (gone) return;
        const fresh = localStorage.getItem(`lenzo.new:${root}`) === "1";
        setEntries(list); setBauplan(plan); setDraft(isDraft);
        setIsNew(fresh);
        setKnown(hasProjectMd || hasMemory);
        setIntroOffer(shouldOfferIntro({ draft: isDraft, isNew: fresh, hasProjectMd, hasMemory, root }));
      } catch (e) { fail(e); }
    })();
    return () => { gone = true; };
  }, [root]);

  const saveAs = async () => {
    const name = bauplan?.idee ? bauplan.idee.toLowerCase().replace(/[^a-z0-9äöü]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) : "";
    const dest = await pickSave({ title: t("Projekt speichern unter"), name: name || "mein-projekt" });
    if (!dest) return;
    try {
      const r = await invoke<string>("save_project_as", { dest });
      if (localStorage.getItem(`lenzo.new:${root}`) === "1") { localStorage.removeItem(`lenzo.new:${root}`); localStorage.setItem(`lenzo.new:${r}`, "1"); }
      setTabs([]); setActiveFile(null);
      props.onMoved(r);
    } catch (e) { fail(e); }
  };

  const saveBauplan = async (bp: Bauplan) => {
    await invoke("create_dir", { path: `${root}/.lenzo` });
    await invoke("write_file", { path: `${root}/${BAUPLAN_PATH}`, content: serialize(bp, folderName(root)) });
    setBauplan(bp);
  };

  // Projekt kennenlernen: der Manager (sonst der allgemeine Chat) liest es durch und legt Übersicht und Gedächtnis an
  const introduce = () => {
    // Neues Projekt ohne Plan: der Agent ist gesperrt, der Auftrag würde nur still warten
    if (planMissingRef.current) { setProjectTab("plan"); onError(t("In diesem neuen Projekt gibt es noch nichts kennenzulernen. Füll zuerst den Plan aus oder öffne ein bestehendes Projekt.")); return; }
    setIntroOffer(false);
    setKnown(true);
    skipIntro(root);
    const target = props.manager && profiles.some((p) => p.id === props.manager) ? props.manager : "";
    if (target) { setChats((c) => (c.includes(target) ? c : [...c, target])); setWin(target); }
    else showGeneral();
    uncover();
    giveTask(target, { text: introPrompt(folderName(root)), fromName: "Lenzo" });
  };

  // Businessplan (businessplan.ts): liegt als Datei im Projekt. Agent, Karten und Board ändern ihn über `bizEdit`, eins nach dem andern.
  const [biz, setBiz] = useState<Plan>(emptyPlan);
  const [bizAsks, setBizAsks] = useState<AskFor>("");
  const readBiz = () => invoke<string>("read_file", { path: `${root}/${BUSINESS_PATH}` });
  const loadBiz = () => readBiz().then((md) => setBiz(parsePlan(md)), () => {});
  const bizQueue = useRef<Promise<unknown>>(Promise.resolve());
  const bizEdit = (change: (p: Plan) => Plan): Promise<void> => {
    const run = bizQueue.current.then(async () => {
      await invoke("create_dir", { path: `${root}/.lenzo` });
      // Gibt es die Datei, muss sie lesbar sein: sonst überschriebe ein leerer Plan den richtigen
      const there = (await invoke<Entry[]>("list_dir", { path: `${root}/.lenzo` })).some((e) => e.name === "businessplan.md");
      const next = change(there ? parsePlan(await readBiz()) : emptyPlan());
      await invoke("write_file", { path: `${root}/${BUSINESS_PATH}`, content: serializePlan(next, folderName(root)) });
      setBiz(next);
    });
    bizQueue.current = run.catch(() => {});
    return run;
  };
  // In welchem Chat das Gespräch läuft (null = in keinem). Gemerkt, damit es nach einem Neustart weitergeht.
  const [bizSaved, setBizChatRaw] = useState<string | null>(() => { try { return localStorage.getItem(`lenzo.businessChat:${root}`); } catch { return null; } });
  // Gibt es den Chat nicht mehr (geschlossen, Agent gelöscht), läuft auch kein Gespräch
  const bizChat = bizSaved && !(chats.includes(bizSaved) && profiles.some((p) => p.id === bizSaved)) ? null : bizSaved;
  const setBizChat = (id: string | null) => {
    setBizChatRaw(id);
    if (id === null) setBizAsks("");
    try { if (id === null) localStorage.removeItem(`lenzo.businessChat:${root}`); else localStorage.setItem(`lenzo.businessChat:${root}`, id); } catch { /* egal */ }
  };
  const bizPartner = props.manager && profiles.some((p) => p.id === props.manager) ? props.manager : "";
  const startBizTalk = () => {
    setBizChat(bizPartner);
    if (bizPartner) { setChats((c) => (c.includes(bizPartner) ? c : [...c, bizPartner])); setWin(bizPartner); }
    else showGeneral();
    uncover();
    giveTask(bizPartner, { text: talkPrompt(!isEmpty(biz)), shown: isEmpty(biz) ? t("Hilf mir beim Businessplan.") : t("Machen wir beim Businessplan weiter.") });
  };
  /** Was der Agent im Gespräch erfahren hat, kommt auf die Karten. Gibt zurück, was sich geändert hat (für den Verlauf). */
  const takePatch = async (patch: PlanPatch): Promise<string> => {
    const what = patched(patch);
    let full = false;
    if (what.length) await bizEdit((p) => { const next = applyPatch(p, patch); full = done(next) === TOTAL; return next; });
    setBizAsks(patch.asks);
    // Alles ausgefüllt und keine Frage mehr offen: das Gespräch ist fertig, der Chat ist wieder für Aufträge da
    if (full && !patch.asks) setBizChat(null);
    return what.map(pointLabel).join(", ");
  };
  const talkFor = (id: string) => (bizChat !== id ? undefined : { only: planMissing, note: () => readBiz().then(parsePlan, () => emptyPlan()).then((p) => talkNote(p, folderName(root))), onPatch: takePatch, onEnd: () => setBizChat(null) });

  // Knopf im Kopf: beim zweiten Mal nachfragen, ein Durchlauf dauert ein paar Minuten und kostet
  const introduceFromHead = async () => {
    if (known && !(await ask(t("«{name}» nochmals einlesen? Ein Agent liest das Projekt durch und schreibt die Übersicht neu. Am Code ändert sich nichts.", { name: folderName(root) }), { ok: t("Einlesen") }))) return;
    introduce();
  };

  // Planung fehlt: Der Agent bleibt gesperrt, bis die Pflichtfelder ausgefüllt sind
  const planMissing = isNew && !(bauplan && isComplete(bauplan));
  // Veröffentlichen: Befehl des Anbieters aus dem Bauplan im Terminal starten, sichtbar und mit Rückfrage
  const publish = async () => {
    const d = bauplan ? deployFor(bauplan.hosting) : null;
    if (!d) { onError(t("Für «{hosting}» gibt es noch keinen Knopf. Wähl im Plan unter Hosting Vercel oder Netlify, oder bitte deinen Agent, das Projekt zu veröffentlichen.", { hosting: bauplan?.hosting.trim() || t("offen") })); return; }
    if (!(await ask(`${t("Projekt auf {provider} veröffentlichen?", { provider: d.provider })}\n\n${t("Im Terminal startet: {command}", { command: d.command })}\n${t("Beim ersten Mal meldest du dich dort bei {provider} an und verknüpfst das Projekt.", { provider: d.provider })}`, { ok: t("Veröffentlichen") }))) return;
    setTermCommand((c) => ({ cmd: d.command, n: (c?.n ?? 0) + 1 }));
    setProjectTab("code");
    setShowTerm(true);
  };
  planMissingRef.current = planMissing;

  const openFile = async (e: Entry) => {
    show(e.path);
    if (tabsRef.current.some((t) => t.path === e.path)) return;
    try {
      const content = await invoke<string>("read_file", { path: e.path });
      setTabs((p) => [...p, { path: e.path, name: e.name, content, dirty: false }]);
    } catch (err) { fail(err); if (rightFile !== null && focusSide === "rechts") setRightFile(activeFile); else setActiveFile(null); }
  };
  const toggleSplit = () => {
    setCompare(null);
    if (rightFile !== null) { setRightFile(null); setFocusSide("links"); return; }
    const other = tabs.find((t) => t.path !== activeFile)?.path ?? activeFile;
    if (!other) return;
    setRightFile(other);
    setFocusSide("rechts");
  };
  // Alt gegen neu: Stand im letzten Commit holen und daneben zeigen
  const showChanges = async (path: string) => {
    try {
      const rel = path.slice(root.replace(/[\\/]+$/, "").length + 1);
      const base = await invoke<string>("git_show_head", { dir: root, path: rel });
      setCompare({ git: path, base });
    } catch (e) { fail(e); }
  };
  const save = async (path: string) => {
    const t = tabsRef.current.find((x) => x.path === path);
    if (!t) return;
    try {
      await invoke("write_file", { path, content: t.content });
      setTabs((p) => p.map((x) => (x.path === path ? { ...x, dirty: false } : x)));
    } catch (err) { fail(err); }
  };
  const closeTab = (path: string) => {
    setTabs((p) => p.filter((t) => t.path !== path));
    const other = tabsRef.current.find((t) => t.path !== path)?.path ?? null;
    if (activeFile === path) setActiveFile(other);
    if (rightFile === path) { setRightFile(null); setFocusSide("links"); }
    setCompare(null);
  };

  const loadBizRef = useRef(loadBiz);
  loadBizRef.current = loadBiz;
  // Nach einer Antwort eines Agenten: unveränderte Tabs neu lesen und den Dateibaum auffrischen.
  const refresh = useCallback(async () => {
    for (const t of tabsRef.current.filter((x) => !x.dirty)) {
      try {
        const content = await invoke<string>("read_file", { path: t.path });
        setTabs((p) => p.map((x) => (x.path === t.path && !x.dirty ? { ...x, content } : x)));
      } catch { /* Datei gelöscht oder nicht mehr lesbar, Tab bleibt */ }
    }
    try { setEntries(await invoke<Entry[]>("list_dir", { path: root })); } catch { /* Projekt gerade geschlossen */ }
    void loadBizRef.current();
  }, [root]);

  // Businessplan neu lesen: beim Öffnen des Reiters und wenn das Projekt nach vorne kommt (jemand hat ihn über Git geändert)
  useEffect(() => { void loadBiz(); }, [root, projectTab === "business", active]);

  // ---- Loslegen (start.ts): einzelne Aufträge und Pläne ----
  const startOnRef = useRef(false);
  const startPeople = candidates(profiles, team);
  const [startV, setStartV] = useState(0);
  const [given, setGiven] = useState<Record<string, Given & { from: string; behind: boolean; /** So steht der Auftrag im Chat */ said: string }>>({});
  const [cancels, setCancels] = useState<Record<string, { from: string; n: number; moved: boolean }>>({});
  const dropGiven = (id: string, from?: string) => setGiven((g) => { if (!g[id] || (from && g[id].from !== from)) return g; const { [id]: _, ...rest } = g; return rest; });
  /** Genau diesen Auftrag zurückziehen, ob er läuft, wartet oder noch gar nicht im Chat ist */
  const cancelWork = (id: string, from: string, moved: boolean) => {
    setTasks((x) => (x[id]?.some((r) => r.from === from) ? { ...x, [id]: x[id].filter((r) => r.from !== from) } : x));
    setCancels((c) => ({ ...c, [id]: { from, n: ++taskN.current, moved } }));
  };
  /** `phone`: vom Handy, dann bleibt am Laptop offen, was du dort anschaust */
  const hand = (id: string, g: Given, by: By, phone = false) => {
    const name = phone ? PHONE_NAME : START_NAME;
    const from = ONE_FROM + crypto.randomUUID();
    const files = (copy: boolean) => withAttachments(g.text, g.files, copy ? root : undefined);
    const p = profiles.find((x) => x.id === id);
    if (!p) { giveTask("", { text: files(false), shown: g.shown, fromName: name }); if (!phone) showGeneral(); return; }
    setGiven((all) => ({ ...all, [id]: { ...g, by, from, behind: BUSY.includes(statuses[id]) || statuses[id] === "wartet", said: g.shown ?? files(!p.direct) } }));
    giveTask(id, { text: files(!p.direct), shown: g.shown, fromName: name, from, task: g.shown ?? (g.text || "Anhänge") });
    if (phone) wake(id); else openChat(id);
  };
  // Während Lenzo wählt, kannst du woanders sein: dann startet der Agent, ohne dich dort wegzuholen
  const giveStart = (id: string, g: Given) => { const here = startOnRef.current; const [w, gen] = [win, general]; hand(id, g, g.by); if (!here) { setWin(w); setGeneral(gen); } };
  const switchGiven = (id: string, to: string) => { const g = given[id]; if (!g) return; cancelWork(id, g.from, true); dropGiven(id); hand(to, g, "du"); };
  const [plan, setPlan] = useState<StartPlan | null>(() => loadPlan(root));
  const planNow = useRef(plan);
  const savePlanNow = (p: StartPlan | null) => { planNow.current = p; setPlan(p); savePlan(root, p); };
  /** Den Plan ändern und gleich starten, was jetzt dran ist */
  const editPlan = (fn: (p: StartPlan) => StartPlan) => {
    const old = planNow.current;
    if (!old) return;
    let p = fn(old);
    if (p === old) return;
    const go = nextSteps(p);
    for (const at of go) p = setStep(p, at, { state: profiles.some((x) => x.id === p.steps[at].agent) ? "laeuft" : "stopp" });
    savePlanNow(p);
    for (const at of go) {
      const who = profiles.find((x) => x.id === p.steps[at].agent);
      if (!who) continue;
      const copy = who.direct ? undefined : root;
      setChats((c) => (c.includes(who.id) ? c : [...c, who.id]));
      giveTask(who.id, { text: stepPrompt(p, at, copy), shown: stepShown(p, at, copy), fromName: START_NAME, from: fromOf(p, at), task: p.steps[at].title });
    }
  };
  const abortStart = (id: string) => {
    dropGiven(id);
    editPlan((p) => (p.steps.some((s) => s.agent === id && s.state === "laeuft") ? { ...p, steps: p.steps.map((s) => (s.agent === id && s.state === "laeuft" ? { ...s, state: "stopp" } : s)) } : p));
  };
  const endPlan = async () => {
    const p = planNow.current;
    if (!p) return;
    const runs = p.steps.some((s) => s.state === "laeuft");
    if (runs && !(await ask(t("Der Agent, der gerade daran arbeitet, wird gestoppt. Was schon gebaut ist, bleibt erhalten. Plan beenden?"), { ok: t("Plan beenden") }))) return;
    const now = planNow.current;
    if (now?.id !== p.id) return;
    now.steps.forEach((s, at) => { if (s.state === "laeuft") cancelWork(s.agent, fromOf(now, at), false); });
    savePlanNow(null);
  };
  /** Chat laden, ohne ihn zu zeigen */
  const wake = (id: string) => { if (id) setChats((c) => (c.includes(id) ? c : [...c, id])); };
  // ---- Dasselbe vom Handy (phone.ts) ----
  const phoneGive = (id: string, text: string, by: By, shown?: string): Ordered => {
    const who = profiles.find((p) => p.id === id);
    hand(who?.id ?? "", { text, files: [], by, ...(shown ? { shown } : {}) }, by, true);
    return { kind: "agent", id: who?.id ?? "", name: who?.name ?? t("Der allgemeine Chat"), by, behind: !!who && (BUSY.includes(statuses[who.id]) || statuses[who.id] === "wartet") };
  };
  const phoneOrder = async (text: string, single: boolean, shown?: string): Promise<Ordered> => {
    // Nur ein Plan aufs Mal, auch ein Entwurf am Laptop bleibt stehen
    const taken = () => !!planNow.current && !planDone(planNow.current);
    const alone = single || taken();
    let r = await chooseFor(text, startPeople, alone, modelFor(startPeople));
    if (r && "steps" in r && taken()) r = await chooseFor(text, startPeople, true, modelFor(startPeople));
    if (!r) return { kind: "wahl", people: startPeople.map((p) => ({ id: p.id, name: p.name })) };
    if ("agent" in r) return phoneGive(r.agent, text, r.by, shown);
    const p = newPlan(text, r.steps, []);
    savePlanNow(p);
    return { kind: "plan", plan: p };
  };
  const phoneChange: PhoneHandle["planChange"] = async (id, wish) => {
    const old = planNow.current;
    if (old?.id !== id || old.started) return "alt";
    const next = await changePlan(old, wish, startPeople, modelFor(startPeople));
    if (planNow.current !== old) return "alt";
    if (next) savePlanNow(next);
    return next;
  };
  const phoneAct: PhoneHandle["planAct"] = (id, what) => {
    const p = planNow.current;
    if (p?.id !== id) return false;
    if (typeof what === "object") { if (p.steps[what.again]?.state !== "stopp") return false; editPlan((x) => setStep(x, what.again, { state: "offen" })); return true; }
    if (p.started) return false;
    if (what === "start") editPlan((x) => ({ ...x, started: true })); else savePlanNow(null);
    return true;
  };
  const openChat = (id: string) => { setChats((c) => (c.includes(id) ? c : [...c, id])); setWin(id); setGeneral(false); uncover(); };
  // Arbeitete der Agent an einem Auftrag, erfährt der Auftraggeber, dass er abgebrochen wurde
  const abortWork = (id: string) => {
    abortStart(id);
    const from = workingFor[id];
    if (from) {
      setWorkingFor((w) => { const { [id]: _, ...rest } = w; return rest; });
      // Karte vom Board: zurück nach «Offen», niemand arbeitet mehr daran
      if (from.startsWith(BOARD_FROM)) { const name = from.slice(BOARD_FROM.length); void boardEdit((f) => (f[name] === undefined ? {} : { [name]: resetCard(f[name]) })).catch(() => {}); }
      else if (chats.includes(from)) giveTask(from, { text: `${chatName(id)} wurde beendet, bevor der Auftrag fertig war.`, fromName: chatName(id) });
    }
  };
  // Der Chat ist bei der Anzeige ausgefallen (Boundary.tsx), sein Agent wurde dabei angehalten. «Nochmals versuchen» soll
  // denselben Chat öffnen, darum gilt er nicht mehr als neu.
  const chatCrashed = (id: string) => { abortWork(id); setStatus(id, "fehler"); setFreshChats((f) => ({ ...f, [id]: false })); };
  const newSession = (id: string) => { abortStart(id); if (bizChat === id) setBizChat(null); setFreshChats((f) => ({ ...f, [id]: true })); setChatGen((g) => ({ ...g, [id]: (g[id] ?? 0) + 1 })); };
  const closeChat = (id: string) => {
    abortWork(id);
    if (bizChat === id) setBizChat(null);
    setChats((c) => c.filter((x) => x !== id));
    setFreshChats((f) => ({ ...f, [id]: false }));
    // Arbeitskopie aufräumen, wenn nichts offen ist (der Prozess des Agenten braucht einen Moment, bis er weg ist)
    if (id) setTimeout(() => { if (!chatsRef.current.includes(id)) void releaseCopy(root, id).catch(() => {}); }, 3000);
    setStatuses((m) => { const { [id]: _, ...rest } = m; return rest; });
    setWin((w) => (w === id ? null : w));
  };
  // Der Buddy vergibt einen Auftrag: Chat des Spezialisten öffnen (im Hintergrund) und den Auftrag übergeben
  const delegate = (fromId: string, toName: string, task: string) => {
    const to = loadProfiles().find((p) => p.name === toName);
    if (!to || to.id === fromId) return;
    // Auftrag an jemanden ausserhalb des Teams: er kommt mit dem Losschicken dazu
    if (!to.personal && !team.includes(to.id)) props.onJoinTeam?.([to.id]);
    setChats((c) => (c.includes(to.id) ? c : [...c, to.id]));
    setWorkingFor((w) => ({ ...w, [to.id]: fromId }));
    giveTask(to.id, { text: taskMessage(chatName(fromId), loadUser().name, task), from: fromId, fromName: chatName(fromId), task });
  };
  // Der Manager hat Agenten vorgeschlagen und du hast bestätigt: ins Team, und er erfährt es gleich
  const joinFromManager = (managerId: string, names: string[]) => {
    const ids = loadProfiles().filter((p) => names.includes(p.name)).map((p) => p.id);
    if (!ids.length) return;
    props.onJoinTeam?.(ids);
    giveTask(managerId, { text: `${names.join(", ")} ${names.length === 1 ? "ist" : "sind"} jetzt im Team. Vergib die Aufträge für den Auftrag oben.`, fromName: "Lenzo" });
  };
  // Der Spezialist ist fertig (oder gestoppt): Ergebnis an den Auftraggeber
  const taskDone = (agentId: string, r: { from: string; task: string; result: string; ok: boolean; asked?: boolean; proof?: string; pending?: boolean }) => {
    // Karte vom Board: Stand und Ergebnis auf die Karte. Bei einer Rückfrage arbeitet der Agent danach weiter daran.
    if (r.from.startsWith(BOARD_FROM)) {
      if (!r.asked) setWorkingFor((w) => { const { [agentId]: _, ...rest } = w; return rest; });
      const name = r.from.slice(BOARD_FROM.length);
      void boardEdit((f) => (f[name] === undefined ? {} : { [name]: finishCard(f[name], r, chatName(agentId)) })).catch(fail);
      return;
    }
    if (r.from.startsWith(ONE_FROM)) { if (!r.asked) dropGiven(agentId, r.from); setStartV((v) => v + 1); return; }
    if (r.from.startsWith(START_FROM)) { const f = readFrom(r.from); if (f && planNow.current?.id === f.plan) editPlan((p) => stepEnded(p, f.at, r)); return; }
    setWorkingFor((w) => { const { [agentId]: _, ...rest } = w; return rest; });
    if (r.from.startsWith(PLAN_FROM)) { void planTaskDone(r.from.slice(PLAN_FROM.length), r); return; }
    if (!chats.includes(r.from)) return;
    giveTask(r.from, { text: resultMessage(chatName(agentId), r.task, r.result, r.ok), fromName: chatName(agentId) });
  };
  // Job oder Routine an einen Agenten geben (Chat im Hintergrund öffnen, wenn nötig)
  // {termine} im Auftrag wird beim Start durch die Termine der nächsten 7 Tage ersetzt (Kalender unter Verbindungen)
  const runJob = async (job: Job, auto = false) => {
    const id = job.agent && profiles.some((p) => p.id === job.agent) ? job.agent : "";
    let prompt = job.prompt;
    if (prompt.includes(AGENDA_TOKEN)) {
      const list = await invoke<string>("calendar_fetch").then((t) => agenda(t), (e) => `(Kalender nicht verfügbar: ${e})`);
      prompt = prompt.split(AGENDA_TOKEN).join(`\n${list}\n`);
    }
    if (id) setChats((c) => (c.includes(id) ? c : [...c, id]));
    giveTask(id, { text: auto ? `Routine «${job.title}»:\n\n${prompt}` : prompt, fromName: auto ? "Routine" : undefined });
  };
  // Bauplan-Aufgaben nacheinander: nächste offene starten, nach jeder fertigen die nächste, bei einem Fehler anhalten
  const [planRunning, setPlanRunning] = useState(false);
  const planRunningRef = useRef(false);
  const stopPlan = () => { planRunningRef.current = false; setPlanRunning(false); };
  const readJobs = () => invoke<string>("read_file", { path: `${root}/${JOBS_PATH}` }).then(parseJobs, () => [] as Job[]);
  const writeJobs = async (jobs: Job[]) => { await invoke("write_file", { path: `${root}/${JOBS_PATH}`, content: serializeJobs(jobs) }); setJobsVersion((v) => v + 1); };
  const runPlanNext = async () => {
    const jobs = await readJobs();
    const job = nextPlanJob(jobs);
    if (!job) { stopPlan(); return; }
    await writeJobs(jobs.map((j) => (j.id === job.id ? startJob(j) : j)));
    const id = job.agent && profiles.some((p) => p.id === job.agent) ? job.agent : "";
    if (id) setChats((c) => (c.includes(id) ? c : [...c, id]));
    giveTask(id, { text: `Aufgabe aus dem Bauplan «${job.title}»:\n\n${job.prompt}`, fromName: "Bauplan", from: PLAN_FROM + job.id, task: job.title });
  };
  const planTaskDone = async (jobId: string, r: { task: string; ok: boolean }) => {
    const jobs = await readJobs();
    await writeJobs(jobs.map((j) => (j.id === jobId ? (r.ok ? finishJob(j) : { ...j, status: "offen" as const }) : j)));
    if (!r.ok) { if (planRunningRef.current) onError(t("Die Aufgabe «{task}» hat nicht geklappt. Das Abarbeiten ist angehalten.", { task: r.task })); stopPlan(); return; }
    if (planRunningRef.current) await runPlanNext();
  };
  const startPlan = () => { planRunningRef.current = true; setPlanRunning(true); void runPlanNext().catch((e) => { stopPlan(); fail(e); }); };
  // Routinen: alle 30 Sekunden prüfen, ob eine fällig ist (auch nachholen, was bei geschlossener App verpasst wurde)
  const [jobsVersion, setJobsVersion] = useState(0);
  const [boardVersion, setBoardVersion] = useState(0);
  // Board ändern, ohne dass der Reiter offen sein muss: lesen, ändern, schreiben, ans Live-Team schicken
  const boardEdit = async (change: (files: Files) => Files): Promise<Files> => {
    const files = await invoke<Files>("board_read", { dir: root });
    const changed = change(files);
    for (const [name, content] of Object.entries(changed)) {
      await invoke("board_write", { dir: root, name, content });
      if (liveRef.current.team && member) void liveRef.current.post({ k: "board", from: meId, name, content } satisfies BoardMsg);
    }
    if (Object.keys(changed).length) setBoardVersion((v) => v + 1);
    return { ...files, ...changed };
  };
  const myName = () => loadUser().name.trim() || "?";
  // Karte an einen Agenten: nach «In Arbeit», Auftrag im Hintergrund, das Ergebnis kommt auf die Karte zurück (taskDone)
  const giveCard = (name: string, agentName: string) => {
    const p = profiles.find((x) => x.name === agentName);
    if (!p) { onError(t("Den Agenten {name} gibt es nicht mehr.", { name: agentName })); return; }
    void boardEdit((f) => (f[name] === undefined ? {} : { [name]: startCard(f[name], agentName, myName()) })).then((f) => {
      const md = f[name];
      if (md === undefined) return;
      setChats((c) => (c.includes(p.id) ? c : [...c, p.id]));
      setWorkingFor((w) => ({ ...w, [p.id]: BOARD_FROM + name }));
      giveTask(p.id, { text: cardPrompt(md), shown: cardShown(md), fromName: "Board", from: BOARD_FROM + name, task: cardShown(md) });
    }).catch(fail);
  };
  // Arbeit aus der Kopie übernommen: die Karte dieses Agenten ist abgenommen
  const workTaken = (agentId: string) => { cardsTaken(agentId); editPlan((p) => stepTaken(p, agentId)); setStartV((v) => v + 1); };
  const cardsTaken = (agentId: string) =>
    void boardEdit((f) => Object.fromEntries(waitingCards(f, chatName(agentId), myName()).map((n) => [n, doneCard(f[n])]))).catch(() => {});
  // Vorgeschlagene Karte (du hast zugestimmt): nach «Offen»
  const addOffer = async (o: CardOffer, agentId: string) => {
    await boardEdit((f) => {
      const tickets = boardTickets(f);
      if (tickets.some((x) => x.title.trim().toLowerCase() === o.titel.trim().toLowerCase())) return {};
      const n = newBoardTicket(o.titel, boardProject(tickets, folderName(root)), "offen", tickets);
      return { [n.name]: withBody(n.content, `\n${o.beschreibung ? `${o.beschreibung}\n\n` : ""}_${t("Vorgeschlagen von {name}", { name: chatName(agentId) })}_\n`) };
    });
  };
  // Annahmen aus dem Businessplan aufs Board: für jede eine Karte mit Vorschlag zum Testen
  const plansToBoard = async () => {
    const plan = parsePlan(await readBiz());
    await boardEdit((f) => assumptionCards(plan, f, boardProject(boardTickets(f), folderName(root)), pointLabel));
    setProjectTab("board");
  };
  // Beim Öffnen: was hier vor dem Schliessen lief, hat keinen Agenten mehr, der daran arbeitet
  useEffect(() => {
    void boardEdit((f) => Object.fromEntries(staleCards(f, myName()).map((n) => [n, resetCard(f[n])]))).catch(() => {});
  }, [root]);
  const runJobRef = useRef(runJob);
  runJobRef.current = runJob;
  useEffect(() => {
    const check = async () => {
      if (planMissingRef.current) return;
      let jobs: Job[];
      try { jobs = parseJobs(await invoke<string>("read_file", { path: `${root}/${JOBS_PATH}` })); } catch { return; }
      const now = new Date();
      const due = jobs.filter((j) => isDue(j, now));
      if (!due.length) return;
      const next = jobs.map((j) => (due.includes(j) ? startJob(j, now) : j));
      try { await invoke("write_file", { path: `${root}/${JOBS_PATH}`, content: serializeJobs(next) }); } catch { return; }
      for (const j of due) void runJobRef.current(j, true);
      setJobsVersion((v) => v + 1);
    };
    void check();
    const t = setInterval(() => void check(), 30_000);
    return () => clearInterval(t);
  }, [root]);

  const browsed = (id: string, url: string) => {
    setFollow((f) => ({ url, by: chatName(id), n: f.n + 1 }));
    if (id) setPages((p) => ({ ...p, [id]: [...(p[id] ?? []).filter((u) => u !== url), url].slice(-12) }));
  };

  useImperativeHandle(ref, () => ({
    openChat,
    closeChat,
    stop: (id) => setStops((s) => ({ ...s, [id]: (s[id] ?? 0) + 1 })),
    newChat: (id) => { newSession(id); if (id) openChat(id); },
    ask: (id, text, from) => { wake(id); giveTask(id, { text, fromName: from }); },
    wake,
    order: phoneOrder,
    give: (id, text, shown) => phoneGive(id, text, "du", shown),
    plan: () => planNow.current,
    planAct: phoneAct,
    planChange: phoneChange,
    board: boardEdit,
    giveCard,
    jobs: async (change) => { const now = await readJobs(), next = change(now); if (next !== now) await writeJobs(next); return next; },
    runJob: (job) => runJob(job),
    showGeneral,
    showStart,
    introduce,
    setTab: (area) => { if (area === "terminal") { setProjectTab("code"); setShowTerm(true); } else setProjectTab(area); },
    openRemote,
    openChanges: () => setChangesOpen(true),
    joinCo,
    confirmClose: async () => {
      if (tabsRef.current.some((t) => t.dirty) && !(await ask(t("«{name}» hat ungespeicherte Dateien. Trotzdem schliessen?", { name: folderName(root) }), { danger: true, ok: t("Schliessen") }))) return false;
      if (Object.values(statuses).some((st) => BUSY.includes(st)) && !(await ask(t("In «{name}» arbeiten noch Agenten. Beim Schliessen werden sie gestoppt. Trotzdem schliessen?", { name: folderName(root) }), { danger: true, ok: t("Schliessen") }))) return false;
      return true;
    },
  }));

  // Projektkopf: Branch und geänderte Dateien, nur fürs sichtbare Projekt (alle 10 Sekunden)
  const [gitBar, setGitBar] = useState<{ branch: string; changed: number } | null>(null);
  useEffect(() => {
    if (!active || draft) return;
    const poll = () => invoke<GitStatus>("git_status", { dir: root }).then((g) => setGitBar(g.isRepo ? { branch: g.branch, changed: g.files.length } : null), () => setGitBar(null));
    void poll();
    const t = setInterval(() => void poll(), 10_000);
    return () => clearInterval(t);
  }, [active, draft, root]);

  // Die Seitenleiste zeigt Chats, Status und Freigaben dieses Projekts
  useEffect(() => {
    props.onSnapshot({ name: draft ? "Neues Projekt" : folderName(root), draft, locked: planMissing, chats, statuses, workingFor, win, tab: projectTab, remote, remoteWin, branch: gitBar?.branch, changed: gitBar?.changed });
  }, [root, draft, planMissing, chats, statuses, workingFor, win, projectTab, remoteKey, remoteWin, gitBar?.branch, gitBar?.changed]);

  // Menü «…»: schliesst bei Klick daneben oder Escape
  const [more, setMore] = useState<{ top: number; right: number; all?: boolean } | null>(null);
  useEffect(() => {
    if (!more) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element).closest?.(".more-menu, .area-more")) setMore(null); };
    addEventListener("mousedown", close);
    addEventListener("keydown", close);
    return () => { removeEventListener("mousedown", close); removeEventListener("keydown", close); };
  }, [more]);
  const split = areas(props.usage ?? "code");
  const MAIN_AREAS = withMeta(split.main.filter((a) => a !== "chat"));
  const MORE_AREAS = withMeta(split.more);
  // Das Terminal gehört zum Code und läuft weiter, wenn man zwischendurch etwas anderes anschaut
  const shows = (id: Area) => projectTab === id;
  const pick = (id: Area) => {
    setMore(null);
    if (id !== "terminal") return setProjectTab(id);
    setProjectTab("code");
    setShowTerm(true);
  };
  const moreArea = MORE_AREAS.find(([id]) => shows(id));

  // Dateibaum im Code-Bereich: Breite ziehen (Resizer.tsx)
  const [treeW, setTreeW] = useWidth("lenzo.treeW");
  const [panelW, setPanelW] = useWidth("lenzo.panelW");
  const panelRef = useRef<HTMLElement>(null);

  const tab = tabs.find((t) => t.path === activeFile);
  const rightTab = rightFile !== null ? tabs.find((t) => t.path === rightFile) ?? null : null;
  const gitTab = compare && typeof compare === "object" ? tabs.find((t) => t.path === compare.git) ?? null : null;
  const agentChats = chats.filter(Boolean);
  const chatProps = { root, onDone: refresh, hasBauplan: !!bauplan, hasBusiness: !isEmpty(biz), team, manager: props.manager ?? null, profilesVersion };

  // Knöpfe für die rechte Seite: im Kopf des Gesprächs, und im Kopf der rechten Seite, sobald sie offen ist
  const areaNav = (
    <nav className="area-nav" aria-label={t("Bereiche des Projekts")}>
      {MAIN_AREAS.map(([id, label, Icon]) => {
        const on = shows(id) && !moreArea;
        return <button key={id} className={on ? "on" : ""} aria-pressed={on} title={label} onClick={() => pick(id)}><Icon size={15} aria-hidden="true" /><span>{label}</span>{id === "plan" && planMissing && <i className="tab-dot" aria-hidden="true" />}</button>;
      })}
      {moreArea && (() => { const Icon = moreArea[2]; return <button className="on" aria-pressed="true" title={moreArea[1]} onClick={() => pick(moreArea[0])}><Icon size={15} aria-hidden="true" /><span>{moreArea[1]}</span></button>; })()}
      <button className="area-more" aria-haspopup="menu" aria-expanded={!!more} title={t("Weitere Bereiche")} aria-label={t("Weitere Bereiche")}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMore(more ? null : { top: r.bottom + 6, right: Math.max(8, innerWidth - r.right) }); }}><Ellipsis size={16} aria-hidden="true" /></button>
    </nav>
  );
  const talkTools = (id: string) => (
    <>
      {draft && <button className="primary-btn with-icon" onClick={() => void saveAs()} title={t("Ordner wählen, in dem das Projekt liegen soll")}><Save size={15} aria-hidden="true" /><span>{t("Speichern unter…")}</span></button>}
      {(pages[id]?.length ?? 0) > 0 && (readerHidden[id] || panelOpen) && <button className="icon-btn" title={t("Seiten des Agenten zeigen")} aria-label={t("Seiten des Agenten zeigen")} onClick={() => { setReaderHidden((h) => ({ ...h, [id]: false })); setProjectTab("chat"); }}><PanelRightOpen size={15} aria-hidden="true" /></button>}
      {live.team && <LiveTeamButton live={live} onClick={() => setLiveOpen(true)} />}
      {/* Schlicht: im Gespräch nur ein Knopf, der Plan, Code, Browser und den Rest als Menü öffnet */}
      {!panelOpen && <button className="icon-btn area-more" aria-haspopup="menu" aria-expanded={!!more} title={t("Plan, Code, Browser und mehr")} aria-label={t("Bereiche öffnen")}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMore(more ? null : { top: r.bottom + 6, right: Math.max(8, innerWidth - r.right), all: true }); }}>
        <PanelRightOpen size={16} aria-hidden="true" />{planMissing && <i className="tab-dot" aria-hidden="true" />}</button>}
    </>
  );
  const startOn = !planMissing && !win && !general;
  startOnRef.current = startOn;
  // Aufträge aus «Loslegen»: wer ihn hat, mit dem Weg zu jemand anderem. Bei einem Plan der Weg zurück zu ihm.
  const lastSaid = (id: string) => [...(itemsRef.current[id] ?? [])].reverse().find((x) => x.kind === "user" && x.from !== "Lenzo")?.text ?? "";
  const startNote = (id: string) => {
    const me = profiles.find((p) => p.id === id), g = given[id];
    if (me && g && g.by !== "du") return <GivenNote me={me} people={startPeople} by={g.by} behind={g.behind && lastSaid(id) !== g.said} onSwitch={(to) => switchGiven(id, to)} />;
    const at = plan?.started ? plan.steps.findIndex((s) => s.agent === id && s.state !== "offen" && s.state !== "fertig") : -1;
    return at >= 0 && <div className="given-note" role="status"><span><b>{t("Aufgabe {n} von {all}", { n: at + 1, all: plan!.steps.length })}</b><span className="muted"> · {plan!.steps[at].title}</span></span><button type="button" onClick={showStart}>{t("Zum Plan")}</button></div>;
  };
  // Hinweis unter dem Kopf des Gesprächs
  const notice = introOffer && (
    <div className="intro-offer" role="status">
      <Sparkles size={15} aria-hidden="true" />
      <span><b>{t("Lenzo kennt dieses Projekt noch nicht.")}</b> {t("{name} liest es durch, schreibt eine kurze Übersicht und merkt sich das Wichtigste. Am Code ändert sich nichts.", { name: (props.manager ? profiles.find((p) => p.id === props.manager)?.name : undefined) ?? t("Ein Agent") })}</span>
      <button className="primary-btn" onClick={introduce}>Kennenlernen</button>
      <button className="icon-btn" onClick={() => { setIntroOffer(false); skipIntro(root); }} title={t("Nicht jetzt (später im Menü «…»)")} aria-label={t("Nicht jetzt")}><X size={14} aria-hidden="true" /></button>
    </div>
  );
  // Der Name des Projekts steht in der Projektleiste darüber, im Chat-Kopf nur «Neues Projekt»
  const place = draft ? "Neues Projekt" : folderName(root);

  return (
    <div ref={frameRef} className={`project-frame${panelOpen ? " with-panel" : ""}${covered ? " covered" : ""}`} hidden={!active}>
      {/* Das Gespräch. Alle Chats bleiben geladen, auch wenn ein anderer zu sehen ist: so laufen ihre Sitzungen weiter */}
      <div className="talk">
        {/* Gleiche Dateien wie jemand anders im Team: kleine Warnung oben, Klick zeigt die Änderungen */}
        {overlap.length > 0 && !changesOpen && (
          <button className="live-conflict" onClick={() => setChangesOpen(true)} title={t("Änderungen im Team ansehen")}>
            <AlertTriangle size={14} aria-hidden="true" />
            {overlap[0].others[0].name}{overlap[0].others[0].by ? ` (${overlap[0].others[0].by})` : ""} {t("ändert auch")} <code>{overlap[0].path}</code>
            {overlap.length > 1 ? ` ${t("und {n} weitere", { n: overlap.length - 1 })}` : ""}
          </button>
        )}
        {coOpen && coRef.current && active && (
          <Boundary part="Gemeinsamer Text" label={t("Das Fenster")} onClose={(m) => { closeCo(); onError(m); }}><CoEditor key={coOpen.path} co={coRef.current.co} title={coOpen.title} path={coOpen.path} host={coOpen.host} isHost={coOpen.isHost} theme={theme}
            saved={coSaved} onClose={closeCo}
            onSaveMine={async (text) => {
              if (coOpen.path.endsWith(".json")) { try { JSON.parse(text); } catch { throw new Error(t("Das JSON ist gerade unvollständig. Kurz warten, dann nochmal.")); } }
              await invoke("write_file", { path: `${root}/${coOpen.path}`, content: text });
            }} /></Boundary>
        )}
        {changesOpen && active && (
          <Boundary part="Team-Änderungen" label={t("Das Fenster")} onClose={(m) => { setChangesOpen(false); onError(m); }}><ChangesView myName={loadUser().name} mine={gitNow?.isRepo ? { branch: gitNow.branch, files: myFiles } : null} others={teamChanges}
            overlaps={overlap} diff={diff} onDiff={askDiff} onBranch={ownBranch} onClose={() => setChangesOpen(false)} /></Boundary>
        )}
        {remoteWin && active && (() => {
          const r = remote.find((x) => x.member === remoteWin.member);
          const agent = r?.agents.find((a) => a.id === remoteWin.agent);
          return <Boundary part="Chat im Team" label={t("Das Fenster")} onClose={(m) => { setRemoteWin(null); onError(m); }}><RemoteChat key={`${remoteWin.member}:${remoteWin.agent}:${mirrorV}`} owner={r?.name ?? "Teammitglied"} online={r?.online ?? false}
            agent={agent ?? { id: remoteWin.agent, name: remoteWin.agent ? "Agent" : "Allgemein", status: "bereit" }}
            items={mirror.current.chat(remoteWin.member, remoteWin.agent)} onClose={() => setRemoteWin(null)} /></Boundary>;
        })()}
        {liveOpen && <Boundary part="Team" label={t("Das Fenster")} onClose={(m) => { setLiveOpen(false); onError(m); }}><LiveTeamPanel live={live} projectName={folderName(root)} onClose={() => setLiveOpen(false)} /></Boundary>}
        {!planMissing && (
          <div className="talk-chat" hidden={!startOn}>
            <Boundary part="Loslegen" label={t("Loslegen")} scope={root}>
            <Start root={root} projectName={folderName(root)} people={startPeople} others={profiles.filter((p) => chats.includes(p.id) && !startPeople.includes(p))} statuses={statuses} visible={active && startOn && !covered} version={boardVersion + startV}
              plan={plan} asks={props.asks ?? []} hasRemote={!!gitBar && !draft} tools={startOn ? talkTools("") : undefined} notice={notice}
              lastTask={(id) => lastSaid(id).split("\n")[0].slice(0, 90)}
              onGive={giveStart} onCard={(card, name) => { giveCard(card, name); const p = profiles.find((x) => x.name === name); if (p && startOnRef.current) openChat(p.id); }}
              onPlan={savePlanNow} onEditPlan={editPlan} onEndPlan={() => void endPlan()} onOpen={openChat} onGeneral={showGeneral} />
            </Boundary>
          </div>
        )}
        <div key={chatGen[""] ?? 0} className="talk-chat" hidden={!!win || startOn}>
          <Boundary part="Chat" label={t("Der allgemeine Chat")} kind="chat" scope={root} onNew={() => newSession("")} onCrash={() => chatCrashed("")}>
          <Chat {...chatProps} locked={planMissing && bizChat !== ""} talk={talkFor("")} fresh={!!freshChats[""]} runRequest={tasks[""]?.[0]} onRunTaken={() => takeTask("")} onItems={(it) => shareItems("", it)} onTaskDone={(r) => taskDone("", r)}
            visible={active && !win && !startOn && !covered} onStatus={(st) => setStatus("", st)} where={draft ? place : undefined} tools={win || startOn ? undefined : talkTools("")} notice={!win && notice}
            onBrowse={(url) => browsed("", url)} onOpenPlan={() => setProjectTab("plan")} />
          </Boundary>
        </div>
        {agentChats.map((id) => {
          const urls = pages[id] ?? [];
          return (
            <section key={`${id}:${chatGen[id] ?? 0}`} className="talk-chat" hidden={win !== id} aria-label={t("Chat mit {name}", { name: chatName(id) })}>
              <Boundary part="Chat" label={t("Der Chat mit {name}", { name: chatName(id) })} kind="chat" scope={root} name={chatName(id)} onNew={() => newSession(id)} onCrash={() => chatCrashed(id)}>
              <Chat {...chatProps} locked={planMissing && bizChat !== id} talk={talkFor(id)}
                runRequest={tasks[id]?.[0]} onRunTaken={() => takeTask(id)} onDelegate={(to, task) => delegate(id, to, task)} onTaskDone={(r) => taskDone(id, r)}
                onJoinTeam={(names) => joinFromManager(id, names)} where={draft ? place : undefined} tools={win === id ? talkTools(id) : undefined} notice={win === id && <>{startNote(id)}{notice}</>} onHeadMenu={(x, y) => props.onMenu(x, y, id)}
                visible={active && win === id && !covered} onStatus={(s2) => setStatus(id, s2)} onBrowse={(url) => browsed(id, url)}
                fixedProfile={id} fresh={!!freshChats[id]} stopRequest={stops[id] ?? 0} onOpenPlan={() => setProjectTab("plan")} onItems={(it) => shareItems(id, it)}
                onCard={(o) => addOffer(o, id)} onTaken={() => workTaken(id)} onDiscarded={() => { editPlan((p) => stepDropped(p, id)); setStartV((v) => v + 1); }} cancelRequest={cancels[id]} />
              </Boundary>
              {/* Hat der Agent Seiten geöffnet, stehen sie neben dem Gespräch, solange rechts nichts anderes offen ist */}
              {urls.length > 0 && !readerHidden[id] && !panelOpen && <Boundary part="Seiten des Agenten" label={t("Das Fenster")} onClose={(m) => { setReaderHidden((h) => ({ ...h, [id]: true })); onError(m); }}><AgentReader urls={urls} onHide={() => setReaderHidden((h) => ({ ...h, [id]: true }))} /></Boundary>}
            </section>
          );
        })}
      </div>

      <section className="panel" hidden={!panelOpen} ref={panelRef} aria-label={t("Bereich des Projekts")} style={panelW && !covered ? { flexBasis: panelW } : undefined}>
        {!covered && <Resizer label={t("Breite der rechten Seite")} min={360} max={Math.max(400, (frameRef.current?.clientWidth ?? 1200) - 340)} invert style={{ left: -4 }}
          get={() => panelRef.current?.getBoundingClientRect().width ?? 600} set={setPanelW} onReset={() => setPanelW(null)} />}
        <header className="panel-head">
          {panelOpen && areaNav}
          <span className="spacer" />
          {!narrow && <button className="icon-btn" title={wide ? t("Gespräch wieder zeigen") : t("Ganze Breite")} aria-label={t("Ganze Breite")} aria-pressed={wide} onClick={() => setWide(!wide)}>{wide ? <Minimize2 size={15} aria-hidden="true" /> : <Maximize2 size={15} aria-hidden="true" />}</button>}
          <button className="icon-btn" title={narrow ? t("Zurück zum Gespräch") : t("Rechte Seite schliessen")} aria-label={t("Rechte Seite schliessen")} onClick={() => { setProjectTab("chat"); setWide(false); }}><X size={16} aria-hidden="true" /></button>
        </header>
        <Boundary part={`Bereich ${projectTab}`} label={t("Der Bereich «{name}»", { name: [...MAIN_AREAS, ...MORE_AREAS].find(([id]) => id === projectTab)?.[1] ?? "" })} resetKey={projectTab}>
        {projectTab === "plan" && (
          <div className="project-body">
            {bauplan && isComplete(bauplan) && planView === "doc"
              ? <PlanDoc key={root} root={root} theme={theme} fresh={planFresh} onShare={member ? () => void shareCo(BAUPLAN_PATH, "Plan") : undefined}
                  onSaved={(md) => setBauplan(parse(md))} onForm={() => { setPlanFresh(false); setPlanView("form"); }}
                  onChat={() => { setPlanFresh(false); setProjectTab("chat"); }} />
              : <BauplanForm initial={bauplan ?? emptyBauplan()} onSave={async (bp) => {
                  const first = !(bauplan && isComplete(bauplan));
                  await saveBauplan(bp);
                  // Nach dem ersten Ausfüllen gleich das Dokument zeigen, das man frei weiterschreiben kann
                  setPlanFresh(first);
                  setPlanView("doc");
                }} />}
          </div>
        )}

        {projectTab === "business" && (
          <div className="project-body">
            <BusinessPlan root={root} name={draft ? t("Neues Projekt") : folderName(root)} plan={biz} asks={bizAsks} talking={bizChat !== null} hidden={covered || startOn || (win ?? "") !== bizChat} onShow={() => { if (bizChat) setWin(bizChat); else showGeneral(); uncover(); }} partner={bizChat || bizPartner ? chatName(bizChat ?? bizPartner) : t("Der Agent")}
              boardVersion={boardVersion} onTalk={startBizTalk} onChange={bizEdit} onToBoard={plansToBoard} onOpenBoard={() => setProjectTab("board")} onError={onError} />
          </div>
        )}

        {projectTab === "board" && (
          <div className="project-body">
            <ProjectBoard root={root} project={folderName(root)} me={loadUser().name.trim()} version={boardVersion} onError={onError}
              members={live.team && member ? live.team.state.members.filter((m) => m.id !== meId).map((m) => m.name) : []}
              agents={profiles.filter((p) => p.personal || team.includes(p.id)).map((p) => p.name)}
              live={!!live.team && member && live.status === "verbunden"}
              onChange={(name, content) => { if (live.team && member) void live.post({ k: "board", from: meId, name, content } satisfies BoardMsg); }}
              onGive={giveCard} onOpenAgent={(a) => { const p = profiles.find((x) => x.name === a); if (p) openChat(p.id); }} />
          </div>
        )}

        {projectTab === "jobs" && (
          <div className="project-body">
            <Jobs root={root} locked={planMissing} version={jobsVersion} agents={profiles.filter((p) => p.personal || team.includes(p.id)).map((p) => ({ id: p.id, name: p.name }))}
              onRun={(job) => { void runJob(job); if (job.agent) openChat(job.agent); else showGeneral(); }}
              planRunning={planRunning} onPlanRun={startPlan} onPlanStop={stopPlan} />
          </div>
        )}

        {projectTab === "managen" && (
          <div className="project-body">
            <Manage root={root} locked={planMissing} agents={profiles.filter((p) => p.personal || team.includes(p.id)).map((p) => ({ id: p.id, name: p.name }))}
              onUpgrade={(t) => { void runJob(newJob({ ...t, schedule: "einmalig" })); if (t.agent) openChat(t.agent); else showGeneral(); }} />
          </div>
        )}

        {projectTab === "git" && (
          <div className="project-body">
            <GitView root={root} visible={active} agent={win ?? ""} agents={[...profiles.filter((p) => p.personal || team.includes(p.id)).map((p) => ({ id: p.id, name: p.name })), { id: "", name: "Allgemein" }]}
              onTask={planMissing ? undefined : (id, text, shown) => { giveTask(id, { text, shown }); if (id) openChat(id); else showGeneral(); }}
              onOpenSettings={() => props.onOpenSettings?.("github")} />
          </div>
        )}

        {projectTab === "gedaechtnis" && (
          <div className="project-body">
            <MemoryView root={root} visible={active} onShare={member ? () => void shareCo(MEMORY_PATH, "Gedächtnis") : undefined} agents={profiles.filter((p) => p.personal || team.includes(p.id)).map((p) => ({ id: p.id, name: p.name }))} />
          </div>
        )}

        {projectTab === "protokoll" && (
          <div className="project-body">
            <LogView root={root} visible={active} />
          </div>
        )}

        </Boundary>

        {/* Bleibt geladen, damit der Verlauf beim Reiterwechsel erhalten bleibt */}
        <div className="project-body" hidden={projectTab !== "browser"}>
          <Boundary part="Browser" label={t("Der Bereich «{name}»", { name: "Browser" })}><Browser follow={follow} /></Boundary>
        </div>

        {(projectTab === "code" || showTerm) && (
          <div className="code" hidden={projectTab !== "code"} style={treeW ? ({ "--tree-w": `${treeW}px` } as React.CSSProperties) : undefined}>
            <Boundary part="Code" label={t("Der Bereich «{name}»", { name: "Code" })}>
            <Resizer label={t("Breite des Dateibaums")} min={160} max={520} style={{ left: `calc(var(--tree-w, 230px) - 4px)` }}
              get={() => treeW ?? 230} set={setTreeW} onReset={() => setTreeW(null)} />
            <aside className="code-tree">
              <div className="code-tree-head">
                <FolderTree size={14} aria-hidden="true" />
                <span>{folderName(root)}</span>
                <button className="icon-btn" title={t("Dateibaum neu laden")} aria-label={t("Dateibaum neu laden")} onClick={() => void refresh()}><RefreshCw size={13} aria-hidden="true" /></button>
              </div>
              <Tree key={root} entries={entries} onOpen={openFile} active={activeFile} />
            </aside>
            <section className="code-main">
              <div className="tabs">
                {tabs.map((t) => {
                  const { icon: Icon, color } = fileIcon(t.name);
                  return (
                    <div key={t.path} className={`tab ${t.path === activeFile ? "on" : ""}${t.path === rightFile ? " on-right" : ""}`} onClick={() => show(t.path)} title={t.path}>
                      <Icon size={14} color={color} aria-hidden="true" />
                      {t.name}
                      {t.dirty && <button className="tab-save" title="Speichern (Strg+S)" aria-label="Speichern" onClick={(e) => { e.stopPropagation(); void save(t.path); }}><Save size={12} aria-hidden="true" /></button>}
                      <button className="x" title="Schliessen" aria-label={`${t.name} schliessen`} onClick={(e) => { e.stopPropagation(); closeTab(t.path); }}><X size={13} aria-hidden="true" /></button>
                    </div>
                  );
                })}
                <span className="tabs-tools">
                  {(focusSide === "rechts" ? rightTab : tab) && (
                    <button className="icon-btn" title={t("Änderungen seit dem letzten Commit zeigen (alt ↔ neu)")} aria-label={t("Änderungen zeigen")}
                      onClick={() => void showChanges((focusSide === "rechts" ? rightTab : tab)!.path)}><GitCompare size={14} aria-hidden="true" /></button>
                  )}
                  {tabs.length > 0 && (
                    <button className={`icon-btn${rightTab ? " on" : ""}`} title={rightTab ? t("Rechte Seite schliessen") : t("Zweite Datei daneben öffnen")} aria-label={t("Nebeneinander")} aria-pressed={!!rightTab}
                      onClick={toggleSplit}><Columns2 size={14} aria-hidden="true" /></button>
                  )}
                </span>
                {member && tab && tab.path.startsWith(root) && (
                  <button className="tab-share with-icon" title={t("Diese Datei mit dem Live-Team gleichzeitig bearbeiten")}
                    onClick={async () => { if (tab.dirty && !(await ask(t("Die Datei hat ungespeicherte Änderungen. Trotzdem den gespeicherten Stand teilen?"), { ok: t("Teilen") }))) return; void shareCo(tab.path.slice(root.replace(/[\\/]+$/, "").length + 1), tab.name); }}>
                    <Users size={13} aria-hidden="true" />Gemeinsam
                  </button>
                )}
              </div>
              <div className={`editor-groups${rightTab ? " split" : ""}`}>
                {compare && (gitTab || (compare === "seiten" && tab && rightTab)) ? (
                  // Vergleich: alt links, neu rechts (nur lesen; bearbeiten geht in der normalen Ansicht)
                  <div className="editor editor-diff">
                    <div className="editor-side-head">
                      {gitTab ? <><span>{gitTab.name}</span><span className="muted">{t("letzter Commit ↔ jetzt")}</span></> : <><span>{tab!.name}</span><span className="muted">↔</span><span>{rightTab!.name}</span></>}
                      <span className="spacer" />
                      <button className="link" onClick={() => setCompare(null)}>{t("Vergleich schliessen")}</button>
                    </div>
                    <DiffEditor original={gitTab ? (compare as { base: string }).base : tab!.content} modified={gitTab ? gitTab.content : rightTab!.content}
                      originalModelPath={`diff-alt:${gitTab?.path ?? tab!.path}`} modifiedModelPath={`diff-neu:${gitTab?.path ?? rightTab!.path}`}
                      theme={theme === "light" ? "vs" : "vs-dark"} options={{ readOnly: true, originalEditable: false, minimap: { enabled: false }, fontSize: 13, automaticLayout: true, renderSideBySide: true }} />
                  </div>
                ) : (
                  <>
                    <div className={`editor${rightTab && focusSide === "links" ? " focused" : ""}`} onMouseDownCapture={() => setFocusSide("links")}>
                      {tab ? (
                        mdFrame(tab, <Editor key={tab.path} path={tab.path} theme={theme === "light" ? "vs" : "vs-dark"} value={tab.content}
                          options={{ minimap: { enabled: false }, fontSize: 13, automaticLayout: true }}
                          onChange={(v) => setTabs((p) => p.map((t) => (t.path === tab.path ? { ...t, content: v ?? "", dirty: true } : t)))}
                          onMount={(ed, m) => ed.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyS, () => save(tab.path))} />)
                      ) : (
                        <div className="empty muted code-empty"><FileCode2 size={34} strokeWidth={1.4} aria-hidden="true" /><span>{t("Datei links auswählen")}</span></div>
                      )}
                    </div>
                    {rightTab && (
                      <div className={`editor editor-right${focusSide === "rechts" ? " focused" : ""}`} onMouseDownCapture={() => setFocusSide("rechts")}>
                        <div className="editor-side-head">
                          <span title={rightTab.path}>{rightTab.name}{rightTab.dirty ? " ●" : ""}</span><span className="spacer" />
                          {tab && tab.path !== rightTab.path && <button className="link" onClick={() => setCompare("seiten")}>Unterschiede</button>}
                          <button className="icon-btn" title={t("Rechte Seite schliessen")} aria-label={t("Rechte Seite schliessen")} onClick={toggleSplit}><X size={13} aria-hidden="true" /></button>
                        </div>
                        {mdFrame(rightTab, <Editor key={`r:${rightTab.path}`} path={rightTab.path} theme={theme === "light" ? "vs" : "vs-dark"} value={rightTab.content}
                          options={{ minimap: { enabled: false }, fontSize: 13, automaticLayout: true }}
                          onChange={(v) => setTabs((p) => p.map((t) => (t.path === rightTab.path ? { ...t, content: v ?? "", dirty: true } : t)))}
                          onMount={(ed, m) => ed.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyS, () => save(rightTab.path))} />)}
                      </div>
                    )}
                  </>
                )}
              </div>
              <div className="term-bar">
                <button className="with-icon" onClick={() => setShowTerm(!showTerm)}><SquareTerminal size={15} aria-hidden="true" />{showTerm ? t("Terminal schliessen") : t("Terminal öffnen")}</button>
              </div>
              {showTerm && <Terminal key={termCommand?.n ?? 0} root={root} command={termCommand?.cmd} to={win ? chatName(win) : "den Chat"}
                onSend={planMissing ? undefined : (text) => { giveTask(win ?? "", { text: terminalPrompt(text), shown: terminalShown(text) }); if (win) uncover(); else showGeneral(); }} />}
            </section>
            </Boundary>
          </div>
        )}
      </section>

      {more && active && createPortal(
        <div className="more-menu" role="menu" style={{ top: more.top, right: more.right }}>
          {more.all && MAIN_AREAS.map(([id, label, Icon]) => (
            <button key={id} role="menuitem" onClick={() => pick(id)}><Icon size={15} aria-hidden="true" />{label}{id === "plan" && planMissing && <kbd>fehlt</kbd>}</button>
          ))}
          {more.all && <div className="menu-sep" role="separator" />}
          {MORE_AREAS.map(([id, label, Icon]) => (
            <button key={id} role="menuitem" className={shows(id) ? "on" : ""} onClick={() => pick(id)}><Icon size={15} aria-hidden="true" />{label}
              {id === "git" && gitBar && <kbd>{gitBar.branch}{gitBar.changed > 0 ? `, ${t("{n} geändert", { n: gitBar.changed })}` : ""}</kbd>}</button>
          ))}
          {!draft && <div className="menu-sep" role="separator" />}
          {!draft && !planMissing && known !== null && <button role="menuitem" title={t("Ein Agent liest das Projekt durch, schreibt eine Übersicht und merkt sich das Wichtigste")} onClick={() => { setMore(null); introduceFromHead(); }}><Sparkles size={15} aria-hidden="true" />{known ? t("Projekt neu einlesen") : t("Projekt kennenlernen")}</button>}
          {!draft && <button role="menuitem" onClick={() => { setMore(null); setLiveOpen(true); }}><Users size={15} aria-hidden="true" />{t("Live-Team…")}</button>}
          {!draft && bauplan && <button role="menuitem" onClick={() => { setMore(null); publish(); }}><Rocket size={15} aria-hidden="true" />{t("Veröffentlichen…")}</button>}
        </div>, document.body)}
    </div>
  );
});
