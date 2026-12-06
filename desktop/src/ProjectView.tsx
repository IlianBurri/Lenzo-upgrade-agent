// Ein offenes Projekt: Kopf mit Reitern (Chat, Plan, Jobs, Code, Browser), seine Chats und Agenten-Fenster.
// Mehrere Projekte können gleichzeitig offen sein. Nicht sichtbare bleiben geladen, ihre Agenten arbeiten weiter.
// Die Seitenleiste (App) bekommt den Zustand über `onSnapshot` und steuert über die Methoden des Handles.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useReducer, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Editor, { DiffEditor } from "@monaco-editor/react";
import { invoke } from "@tauri-apps/api/core";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Brain, ChevronDown, ClipboardList, Ellipsis, GitBranch, Code2, FileCode2, Folder, FolderTree, Globe, ListChecks, PackageCheck, MessageSquare, MessageSquarePlus, Minus, PanelRightOpen, Plus, Rocket, ScrollText, Sparkles, RefreshCw, Save, Square, SquareTerminal, X, Users, type LucideIcon, Columns2, GitCompare } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import { AgentReader } from "./AgentReader";
import { LogView } from "./LogView";
import { MemoryView } from "./MemoryView";
import { GitView } from "./GitView";
import { BauplanForm } from "./BauplanForm";
import { Browser } from "./Browser";
import { Chat, STATUS_LABEL, type ChatStatus, type RunRequest } from "./Chat";
import { Jobs } from "./Jobs";
import { Manage } from "./Manage";
import { PlanDoc } from "./PlanDoc";
import { Terminal } from "./Terminal";
import { Tree, type Entry } from "./Tree";
import { deployFor } from "./deploy";
import { BAUPLAN_PATH, emptyBauplan, isComplete, parse, serialize, type Bauplan } from "./bauplan";
import { resultMessage, taskMessage } from "./delegation";
import { fileIcon } from "./fileIcons";
import { loadProfiles, type AgentProfile } from "./agentProfiles";
import { loadUser } from "./teammate";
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

interface Tab { path: string; name: string; content: string; dirty: boolean }
export type ProjectTab = "chat" | "plan" | "jobs" | "managen" | "code" | "browser" | "protokoll" | "gedaechtnis" | "git";
// Wie bei Apple: vier Bereiche immer sichtbar, der Rest im Menü «Mehr». Welche vier, hängt von der Nutzungsart ab (usage.ts).
const AREA_META: Record<Area, [string, LucideIcon]> = {
  chat: ["Chat", MessageSquare], plan: ["Plan", ClipboardList], code: ["Code", Code2], browser: ["Browser", Globe], jobs: ["Jobs", ListChecks], managen: ["Managen", PackageCheck],
  git: ["Git", GitBranch], terminal: ["Terminal", SquareTerminal], protokoll: ["Protokoll", ScrollText], gedaechtnis: ["Gedächtnis", Brain],
};
const withMeta = (list: Area[]) => list.map((a) => [a, ...AREA_META[a]] as [Area, string, LucideIcon]);
export const folderName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() || p;
const BUSY: ChatStatus[] = ["denkt", "schreibt", "arbeitet", "freigabe"];

/** Was die Seitenleiste über ein Projekt wissen muss */
export interface ProjectSnapshot {
  name: string;
  draft: boolean;
  chats: string[];
  statuses: Record<string, ChatStatus>;
  workingFor: Record<string, string>;
  win: string | null;
  tab: ProjectTab;
  /** Live-Team: die anderen Mitglieder mit ihren Agenten */
  remote: { member: string; name: string; online: boolean; agents: RemoteAgent[]; branch?: string; files: number; conflicts: number; sessions: { doc: string; title: string }[] }[];
  remoteWin: { member: string; agent: string } | null;
  /** Für die Statusleiste: aktueller Git-Branch und Zahl geänderter Dateien */
  branch?: string;
  changed?: number;
}

export interface ProjectHandle {
  openChat(id: string): void;
  closeChat(id: string): void;
  stop(id: string): void;
  newChat(id: string): void;
  setWin(id: string | null): void;
  showGeneral(): void;
  /** Fragt nach, wenn noch etwas offen ist. true = darf geschlossen werden */
  confirmClose(): boolean;
  /** Live-Team: bei einem gemeinsamen Dokument mitmachen */
  joinCo(doc: string): void;
  /** Live-Team: Änderungen aller im Team zeigen */
  openChanges(): void;
  /** Live-Team: Chat eines Agenten von jemand anderem mitlesen */
  openRemote(member: string, agent: string): void;
  /** Auftrag von aussen (Handy) an einen Agenten ("" = allgemeiner Chat), ohne sein Fenster zu öffnen */
  ask(agentId: string, text: string, from: string): void;
  /** Bereich öffnen (Befehlspalette, Statusleiste) */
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
  onSnapshot: (s: ProjectSnapshot) => void;
  onMenu: (x: number, y: number, id: string) => void;
  onClose: () => void;
  onNewProject: () => void;
  onMoved: (newRoot: string) => void;
  onError: (msg: string) => void;
  onOpenSettings?: (section: string) => void;
  usage?: Usage;
  /** Agenten-Fenster rechts angedockt (wie in Cursor) statt schwebend in der Mitte */
  dock?: boolean;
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
  // Ein vorhandener Ordner öffnet sich wie in VS Code mit Dateien und Editor; neue Projekte und Entwürfe beginnen im Chat
  // (dort wird geplant). Die KI startet erst, wenn man ihr schreibt (Chat.tsx).
  const [projectTab, setProjectTab] = useState<ProjectTab>(() => props.initialAgent || localStorage.getItem(`lenzo.new:${props.root}`) === "1" ? "chat" : "code");
  // Aufträge an Chats ("" = allgemeiner Chat): Jobs, Aufträge vom Buddy, Ergebnisse zurück. Der Chat holt sie ab (onRunTaken).
  const [tasks, setTasks] = useState<Record<string, RunRequest>>({});
  const taskN = useRef(0);
  const giveTask = (id: string, req: Omit<RunRequest, "n">) => setTasks((t) => ({ ...t, [id]: { ...req, n: ++taskN.current } }));
  const takeTask = (id: string) => setTasks((t) => { const { [id]: _, ...rest } = t; return rest; });
  // Wer gerade für wen arbeitet: Agent → Auftraggeber
  const [workingFor, setWorkingFor] = useState<Record<string, string>>({});
  // Ein Agent hat eine Webseite abgerufen: der Browser-Reiter zeigt sie mit, das Agenten-Fenster rechts daneben
  const [follow, setFollow] = useState<{ url: string; by: string; n: number }>({ url: "", by: "", n: 0 });
  const [pages, setPages] = useState<Record<string, string[]>>({});
  const [readerHidden, setReaderHidden] = useState<Record<string, boolean>>({});
  const [statuses, setStatuses] = useState<Record<string, ChatStatus>>({});
  const setStatus = useCallback((id: string, st: ChatStatus) => setStatuses((m) => (m[id] === st ? m : { ...m, [id]: st })), []);
  // Offene Chats: "" ist der allgemeine Chat im Projekt, sonst die ID eines Agenten. `win` ist das sichtbare Agenten-Fenster.
  const [chats, setChats] = useState<string[]>(() => [...new Set(["", ...loadOpenChats(props.root, loadProfiles().map((p) => p.id)), ...(props.initialAgent ? [props.initialAgent] : [])])]);
  const chatsRef = useRef(chats);
  chatsRef.current = chats;
  useEffect(() => saveOpenChats(root, chats), [root, chats]);
  // «Neuer Chat» beginnt leer, sonst lädt ein Fenster den letzten Chat des Agenten
  const [freshChats, setFreshChats] = useState<Record<string, boolean>>({});
  const [win, setWin] = useState<string | null>(props.initialAgent ?? null);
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
        if (path.endsWith(".json")) { try { JSON.parse(content); } catch { setCoSaved("nicht gespeichert, JSON ist gerade unvollständig"); return; } }
        void invoke("write_file", { path: `${root}/${path}`, content })
          .then(() => setCoSaved(`gespeichert ${new Date().toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`), (e) => setCoSaved(String(e)));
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
    const dest = await saveDialog({ title: "Projekt speichern unter", defaultPath: name || "mein-projekt" });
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
    if (planMissingRef.current) { setWin(null); setProjectTab("plan"); onError("In diesem neuen Projekt gibt es noch nichts kennenzulernen. Füll zuerst den Plan aus oder öffne ein bestehendes Projekt."); return; }
    setIntroOffer(false);
    setKnown(true);
    skipIntro(root);
    const target = props.manager && profiles.some((p) => p.id === props.manager) ? props.manager : "";
    if (target) { setChats((c) => (c.includes(target) ? c : [...c, target])); setWin(target); }
    else { setWin(null); setProjectTab("chat"); }
    giveTask(target, { text: introPrompt(folderName(root)), fromName: "Lenzo" });
  };

  // Knopf im Kopf: beim zweiten Mal nachfragen, ein Durchlauf dauert ein paar Minuten und kostet
  const introduceFromHead = () => {
    if (known && !confirm(`«${folderName(root)}» nochmals einlesen? Ein Agent liest das Projekt durch und schreibt die Übersicht neu. Am Code ändert sich nichts.`)) return;
    introduce();
  };

  // Planung fehlt: Der Agent bleibt gesperrt, bis die Pflichtfelder ausgefüllt sind
  const planMissing = isNew && !(bauplan && isComplete(bauplan));
  // Veröffentlichen: Befehl des Anbieters aus dem Bauplan im Terminal starten, sichtbar und mit Rückfrage
  const publish = () => {
    const d = bauplan ? deployFor(bauplan.hosting) : null;
    if (!d) { onError(`Für «${bauplan?.hosting.trim() || "offen"}» gibt es noch keinen Knopf. Wähl im Plan unter Hosting Vercel oder Netlify, oder bitte deinen Agent, das Projekt zu veröffentlichen.`); return; }
    if (!confirm(`Projekt auf ${d.provider} veröffentlichen?

Im Terminal startet: ${d.command}
Beim ersten Mal meldest du dich dort bei ${d.provider} an und verknüpfst das Projekt.`)) return;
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

  // Nach einer Antwort eines Agenten: unveränderte Tabs neu lesen und den Dateibaum auffrischen.
  const refresh = useCallback(async () => {
    for (const t of tabsRef.current.filter((x) => !x.dirty)) {
      try {
        const content = await invoke<string>("read_file", { path: t.path });
        setTabs((p) => p.map((x) => (x.path === t.path && !x.dirty ? { ...x, content } : x)));
      } catch { /* Datei gelöscht oder nicht mehr lesbar, Tab bleibt */ }
    }
    try { setEntries(await invoke<Entry[]>("list_dir", { path: root })); } catch { /* Projekt gerade geschlossen */ }
  }, [root]);

  const openChat = (id: string) => { setChats((c) => (c.includes(id) ? c : [...c, id])); setWin(id); };
  const closeChat = (id: string) => {
    // Arbeitete der Agent an einem Auftrag, erfährt der Auftraggeber, dass er abgebrochen wurde
    const from = workingFor[id];
    if (from) {
      setWorkingFor((w) => { const { [id]: _, ...rest } = w; return rest; });
      if (chats.includes(from)) giveTask(from, { text: `${chatName(id)} wurde beendet, bevor der Auftrag fertig war.`, fromName: chatName(id) });
    }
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
  const taskDone = (agentId: string, r: { from: string; task: string; result: string; ok: boolean }) => {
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
    if (!r.ok) { if (planRunningRef.current) onError(`Die Aufgabe «${r.task}» hat nicht geklappt. Das Abarbeiten ist angehalten.`); stopPlan(); return; }
    if (planRunningRef.current) await runPlanNext();
  };
  const startPlan = () => { planRunningRef.current = true; setPlanRunning(true); void runPlanNext().catch((e) => { stopPlan(); fail(e); }); };
  // Routinen: alle 30 Sekunden prüfen, ob eine fällig ist (auch nachholen, was bei geschlossener App verpasst wurde)
  const [jobsVersion, setJobsVersion] = useState(0);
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
    newChat: (id) => { setFreshChats((f) => ({ ...f, [id]: true })); setChatGen((g) => ({ ...g, [id]: (g[id] ?? 0) + 1 })); if (id) openChat(id); },
    setWin,
    ask: (id, text, from) => {
      if (id) setChats((c) => (c.includes(id) ? c : [...c, id]));
      giveTask(id, { text, fromName: from });
    },
    showGeneral: () => { setWin(null); setProjectTab("chat"); },
    introduce,
    setTab: (area) => { setWin(null); if (area === "terminal") { setProjectTab("code"); setShowTerm(true); } else setProjectTab(area); },
    openRemote,
    openChanges: () => setChangesOpen(true),
    joinCo,
    confirmClose: () => {
      if (tabsRef.current.some((t) => t.dirty) && !confirm(`«${folderName(root)}» hat ungespeicherte Dateien. Trotzdem schliessen?`)) return false;
      if (Object.values(statuses).some((st) => BUSY.includes(st)) && !confirm(`In «${folderName(root)}» arbeiten noch Agenten. Beim Schliessen werden sie gestoppt. Trotzdem schliessen?`)) return false;
      return true;
    },
  }));

  // Statusleiste: Branch und geänderte Dateien, nur fürs sichtbare Projekt (alle 10 Sekunden)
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
    props.onSnapshot({ name: draft ? "Neues Projekt" : folderName(root), draft, chats, statuses, workingFor, win, tab: projectTab, remote, remoteWin, branch: gitBar?.branch, changed: gitBar?.changed });
  }, [root, draft, chats, statuses, workingFor, win, projectTab, remoteKey, remoteWin, gitBar?.branch, gitBar?.changed]);

  // Esc legt das Agenten-Fenster weg, der Agent arbeitet weiter
  useEffect(() => {
    if (!win || !active) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".ctx-menu, .wizard, .settings-window")) setWin(null); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [win, active]);

  // Aktiver Reiter rutscht ins Bild, wenn die Leiste geschoben werden muss
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    navRef.current?.querySelector<HTMLElement>("button.on")?.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
  }, [projectTab, active]);

  // Menü «Mehr»: schliesst bei Klick daneben oder Escape
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!moreOpen) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !moreRef.current?.contains(e.target as Node)) setMoreOpen(false); };
    addEventListener("mousedown", close);
    addEventListener("keydown", close);
    return () => { removeEventListener("mousedown", close); removeEventListener("keydown", close); };
  }, [moreOpen]);
  const { main, more } = areas(props.usage ?? "code");
  const PROJECT_TABS = withMeta(main);
  const MORE_TABS = withMeta(more);
  const moreActive = MORE_TABS.find(([id]) => (id === "terminal" ? projectTab === "code" && showTerm : projectTab === id));
  const pickMore = (id: Area) => {
    setMoreOpen(false);
    if (id !== "terminal") return setProjectTab(id);
    if (projectTab === "code" && showTerm) setShowTerm(false); else { setProjectTab("code"); setShowTerm(true); }
  };

  // Dateibaum im Code-Bereich: Breite ziehen (Resizer.tsx)
  const [treeW, setTreeW] = useWidth("lenzo.treeW");
  // Angedockter Chat: Breite mit der Maus am linken Rand ändern, wird gemerkt
  const [dockW, setDockW] = useState(() => { try { return Math.min(900, Math.max(320, Number(localStorage.getItem("lenzo.dockW")) || 440)); } catch { return 440; } });
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX, w0 = dockW;
    let w = w0;
    const move = (ev: PointerEvent) => { w = Math.min(900, Math.max(320, w0 + x0 - ev.clientX)); setDockW(w); };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); document.body.classList.remove("resizing"); try { localStorage.setItem("lenzo.dockW", String(w)); } catch { /* egal */ } };
    document.body.classList.add("resizing");
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  };

  const tab = tabs.find((t) => t.path === activeFile);
  const rightTab = rightFile !== null ? tabs.find((t) => t.path === rightFile) ?? null : null;
  const gitTab = compare && typeof compare === "object" ? tabs.find((t) => t.path === compare.git) ?? null : null;
  const agentChats = chats.filter(Boolean);
  const chatProps = { root, onDone: refresh, locked: planMissing, hasBauplan: !!bauplan, team, manager: props.manager ?? null, profilesVersion };

  return (
    <div className={`project-frame${props.dock ? " docked" : ""}`} hidden={!active} style={props.dock ? ({ "--dock-w": `${dockW}px` } as React.CSSProperties) : undefined}>
      <div className="project">
        {/* Kopf in drei Teilen: links das Projekt, in der Mitte die Reiter (genau zentriert, bei zu wenig Platz
            seitlich schiebbar), rechts die Knöpfe */}
        <header className="project-head">
          <div className="head-left">
            <b title={draft ? "Noch nicht gespeichert" : root} className="project-name"><Folder size={15} aria-hidden="true" /><span>{draft ? "Neues Projekt" : folderName(root)}</span></b>
            {draft && <span className="draft-badge" title="Liegt im Datenordner von Lenzo, bis du es speicherst">Entwurf</span>}
          </div>
          <nav className="project-tabs" ref={navRef} aria-label="Bereiche des Projekts"
            onWheel={(e) => { const el = e.currentTarget; if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) el.scrollLeft += e.deltaY; }}>
            <div className="tabs-track" role="tablist">
              {PROJECT_TABS.map(([id, label, Icon]) => (
                <button key={id} role="tab" aria-selected={projectTab === id && !moreActive} className={projectTab === id && !moreActive ? "on" : ""} onClick={() => { if (id === "terminal") return pickMore(id); setProjectTab(id); if (id === "code") setShowTerm(false); }}>
                  <Icon size={15} aria-hidden="true" />{label}{id === "plan" && planMissing && <span className="tab-dot" aria-hidden="true" />}
                </button>
              ))}
              {/* Mehr: zeigt den gewählten Bereich, sobald einer davon offen ist */}
              <div className="more-wrap" ref={moreRef}>
                <button className={moreActive ? "on" : ""} aria-haspopup="menu" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>
                  {moreActive ? (() => { const Icon = moreActive[2]; return <><Icon size={15} aria-hidden="true" />{moreActive[1]}</>; })() : <><Ellipsis size={15} aria-hidden="true" />Mehr</>}
                  <ChevronDown size={13} aria-hidden="true" className="more-caret" />
                </button>
              </div>
            </div>
          </nav>
          {moreOpen && createPortal(
            <div className="more-menu" role="menu" style={(() => { const r = moreRef.current?.getBoundingClientRect(); return r ? { top: r.bottom + 6, left: r.left } : {}; })()}
              onMouseDown={(e) => e.stopPropagation()}>
              {MORE_TABS.map(([id, label, Icon]) => (
                <button key={id} role="menuitem" className={moreActive?.[0] === id ? "on" : ""} onClick={() => pickMore(id)}>
                  <Icon size={15} aria-hidden="true" />{label}
                  {moreActive?.[0] === id && <span className="more-check" aria-hidden="true">✓</span>}
                </button>
              ))}
            </div>, document.body)}
          <div className="head-right">
            {draft && <button className="primary-btn with-icon head-save" onClick={() => void saveAs()} title="Ordner wählen, in dem das Projekt liegen soll"><Save size={15} aria-hidden="true" /><span>Speichern unter…</span></button>}
            {!draft && !planMissing && !introOffer && known !== null && (
              <button className="with-icon head-intro" onClick={introduceFromHead} title={known ? "Projekt nochmals einlesen: Übersicht und Gedächtnis auffrischen" : "Ein Agent liest das Projekt durch, schreibt eine Übersicht und merkt sich das Wichtigste"} aria-label={known ? "Projekt neu einlesen" : "Projekt kennenlernen"}>
                <Sparkles size={15} aria-hidden="true" /><span>{known ? "Neu einlesen" : "Kennenlernen"}</span>
              </button>
            )}
            {!draft && <LiveTeamButton live={live} onClick={() => setLiveOpen(true)} />}
            {!draft && bauplan && <button className="icon-btn head-deploy" title={deployFor(bauplan.hosting) ? `Veröffentlichen auf ${deployFor(bauplan.hosting)!.provider}` : "Veröffentlichen"} aria-label="Veröffentlichen" onClick={publish}><Rocket size={16} aria-hidden="true" /></button>}
            <button className="icon-btn head-new" onClick={props.onNewProject} title="Neues Projekt (Strg+N)" aria-label="Neues Projekt"><Plus size={17} aria-hidden="true" /></button>
            <button className="icon-btn head-close" onClick={props.onClose} title="Projekt schliessen" aria-label="Projekt schliessen"><X size={16} aria-hidden="true" /></button>
          </div>
        </header>

        {introOffer && (
          <div className="intro-offer" role="status">
            <Sparkles size={15} aria-hidden="true" />
            <span><b>Lenzo kennt dieses Projekt noch nicht.</b> {props.manager ? profiles.find((p) => p.id === props.manager)?.name ?? "Ein Agent" : "Ein Agent"} liest es durch, schreibt eine kurze Übersicht und merkt sich das Wichtigste. Am Code ändert sich nichts.</span>
            <button className="primary-btn" onClick={introduce}>Kennenlernen</button>
            <button className="icon-btn" onClick={() => { setIntroOffer(false); skipIntro(root); }} title="Nicht jetzt (später über den Knopf oben rechts)" aria-label="Nicht jetzt"><X size={14} aria-hidden="true" /></button>
          </div>
        )}

        {/* Gleiche Dateien wie jemand anders im Team: kleine Warnung oben, Klick zeigt die Änderungen */}
        {overlap.length > 0 && !changesOpen && (
          <button className="live-conflict" onClick={() => setChangesOpen(true)} title="Änderungen im Team ansehen">
            <AlertTriangle size={14} aria-hidden="true" />
            {overlap[0].others[0].name}{overlap[0].others[0].by ? ` (${overlap[0].others[0].by})` : ""} ändert auch <code>{overlap[0].path}</code>
            {overlap.length > 1 ? ` und ${overlap.length - 1} weitere` : ""}
          </button>
        )}
        {coOpen && coRef.current && active && (
          <CoEditor key={coOpen.path} co={coRef.current.co} title={coOpen.title} path={coOpen.path} host={coOpen.host} isHost={coOpen.isHost} theme={theme}
            saved={coSaved} onClose={closeCo}
            onSaveMine={async (text) => {
              if (coOpen.path.endsWith(".json")) { try { JSON.parse(text); } catch { throw new Error("Das JSON ist gerade unvollständig. Kurz warten, dann nochmal."); } }
              await invoke("write_file", { path: `${root}/${coOpen.path}`, content: text });
            }} />
        )}
        {changesOpen && active && (
          <ChangesView myName={loadUser().name} mine={gitNow?.isRepo ? { branch: gitNow.branch, files: myFiles } : null} others={teamChanges}
            overlaps={overlap} diff={diff} onDiff={askDiff} onBranch={ownBranch} onClose={() => setChangesOpen(false)} />
        )}
        {remoteWin && active && (() => {
          const r = remote.find((x) => x.member === remoteWin.member);
          const agent = r?.agents.find((a) => a.id === remoteWin.agent);
          return <RemoteChat key={`${remoteWin.member}:${remoteWin.agent}:${mirrorV}`} owner={r?.name ?? "Teammitglied"} online={r?.online ?? false}
            agent={agent ?? { id: remoteWin.agent, name: remoteWin.agent ? "Agent" : "Allgemein", status: "bereit" }}
            items={mirror.current.chat(remoteWin.member, remoteWin.agent)} onClose={() => setRemoteWin(null)} />;
        })()}
        {liveOpen && <LiveTeamPanel live={live} projectName={folderName(root)} onClose={() => setLiveOpen(false)} />}
        {/* Der Chat bleibt offen, auch wenn ein anderer Reiter aktiv ist: so läuft die Sitzung weiter */}
        <div className="project-body" hidden={projectTab !== "chat"}>
          <div key={chatGen[""] ?? 0} className="chat-wrap">
            <Chat {...chatProps} fresh={!!freshChats[""]} runRequest={tasks[""]} onRunTaken={() => takeTask("")} onItems={(it) => shareItems("", it)} onTaskDone={(r) => taskDone("", r)}
              visible={active && !win && projectTab === "chat"} onStatus={(st) => setStatus("", st)}
              onBrowse={(url) => browsed("", url)} onOpenPlan={() => setProjectTab("plan")} />
          </div>
        </div>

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

        {projectTab === "jobs" && (
          <div className="project-body">
            <Jobs root={root} locked={planMissing} version={jobsVersion} agents={profiles.filter((p) => p.personal || team.includes(p.id)).map((p) => ({ id: p.id, name: p.name }))}
              onRun={(job) => { void runJob(job); if (job.agent) setWin(job.agent); else setProjectTab("chat"); }}
              planRunning={planRunning} onPlanRun={startPlan} onPlanStop={stopPlan} />
          </div>
        )}

        {projectTab === "managen" && (
          <div className="project-body">
            <Manage root={root} locked={planMissing} agents={profiles.filter((p) => p.personal || team.includes(p.id)).map((p) => ({ id: p.id, name: p.name }))}
              onUpgrade={(t) => { void runJob(newJob({ ...t, schedule: "einmalig" })); if (t.agent) setWin(t.agent); else setProjectTab("chat"); }} />
          </div>
        )}

        {projectTab === "git" && (
          <div className="project-body">
            <GitView root={root} visible={active} onOpenSettings={() => props.onOpenSettings?.("github")} />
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

        {/* Bleibt geladen, damit der Verlauf beim Reiterwechsel erhalten bleibt */}
        <div className="project-body" hidden={projectTab !== "browser"}>
          <Browser follow={follow} />
        </div>

        {projectTab === "code" && (
          <div className="code" style={treeW ? ({ "--tree-w": `${treeW}px` } as React.CSSProperties) : undefined}>
            <Resizer label="Breite des Dateibaums" min={160} max={520} style={{ left: `calc(var(--tree-w, 230px) - 4px)` }}
              get={() => treeW ?? 230} set={setTreeW} onReset={() => setTreeW(null)} />
            <aside className="code-tree">
              <div className="code-tree-head">
                <FolderTree size={14} aria-hidden="true" />
                <span>{folderName(root)}</span>
                <button className="icon-btn" title="Dateibaum neu laden" aria-label="Dateibaum neu laden" onClick={() => void refresh()}><RefreshCw size={13} aria-hidden="true" /></button>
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
                    <button className="icon-btn" title="Änderungen seit dem letzten Commit zeigen (alt ↔ neu)" aria-label="Änderungen zeigen"
                      onClick={() => void showChanges((focusSide === "rechts" ? rightTab : tab)!.path)}><GitCompare size={14} aria-hidden="true" /></button>
                  )}
                  {tabs.length > 0 && (
                    <button className={`icon-btn${rightTab ? " on" : ""}`} title={rightTab ? "Rechte Seite schliessen" : "Zweite Datei daneben öffnen"} aria-label="Nebeneinander" aria-pressed={!!rightTab}
                      onClick={toggleSplit}><Columns2 size={14} aria-hidden="true" /></button>
                  )}
                </span>
                {member && tab && tab.path.startsWith(root) && (
                  <button className="tab-share with-icon" title="Diese Datei mit dem Live-Team gleichzeitig bearbeiten"
                    onClick={() => { if (tab.dirty && !confirm("Die Datei hat ungespeicherte Änderungen. Trotzdem den gespeicherten Stand teilen?")) return; void shareCo(tab.path.slice(root.replace(/[\\/]+$/, "").length + 1), tab.name); }}>
                    <Users size={13} aria-hidden="true" />Gemeinsam
                  </button>
                )}
              </div>
              <div className={`editor-groups${rightTab ? " split" : ""}`}>
                {compare && (gitTab || (compare === "seiten" && tab && rightTab)) ? (
                  // Vergleich: alt links, neu rechts (nur lesen; bearbeiten geht in der normalen Ansicht)
                  <div className="editor editor-diff">
                    <div className="editor-side-head">
                      {gitTab ? <><span>{gitTab.name}</span><span className="muted">letzter Commit ↔ jetzt</span></> : <><span>{tab!.name}</span><span className="muted">↔</span><span>{rightTab!.name}</span></>}
                      <span className="spacer" />
                      <button className="link" onClick={() => setCompare(null)}>Vergleich schliessen</button>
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
                        <div className="empty muted code-empty"><FileCode2 size={34} strokeWidth={1.4} aria-hidden="true" /><span>Datei links auswählen</span></div>
                      )}
                    </div>
                    {rightTab && (
                      <div className={`editor editor-right${focusSide === "rechts" ? " focused" : ""}`} onMouseDownCapture={() => setFocusSide("rechts")}>
                        <div className="editor-side-head">
                          <span title={rightTab.path}>{rightTab.name}{rightTab.dirty ? " ●" : ""}</span><span className="spacer" />
                          {tab && tab.path !== rightTab.path && <button className="link" onClick={() => setCompare("seiten")}>Unterschiede</button>}
                          <button className="icon-btn" title="Rechte Seite schliessen" aria-label="Rechte Seite schliessen" onClick={toggleSplit}><X size={13} aria-hidden="true" /></button>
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
                <button className="with-icon" onClick={() => setShowTerm(!showTerm)}><SquareTerminal size={15} aria-hidden="true" />{showTerm ? "Terminal schliessen" : "Terminal öffnen"}</button>
              </div>
              {showTerm && <Terminal key={termCommand?.n ?? 0} root={root} command={termCommand?.cmd} />}
            </section>
          </div>
        )}
      </div>

      {/* Agenten-Fenster: klein über Lenzo, dahinter verschwommen. Weggelegte Fenster bleiben geladen und arbeiten weiter.
          Hat der Agent Seiten geöffnet, stehen sie rechts neben dem Chat. */}
      {agentChats.length > 0 && (
        <div className={`agent-layer ${win && active ? "open" : ""}${props.dock ? " docked" : ""}`} aria-hidden={!(win && active)}>
          {props.dock
            ? <div className="dock-resize" role="separator" aria-orientation="vertical" aria-label="Breite des Chats ändern" title="Ziehen, um die Breite zu ändern" onPointerDown={startResize} />
            : <div className="agent-backdrop" onClick={() => setWin(null)} />}
          {agentChats.map((id) => {
            const st = statuses[id] ?? "bereit";
            const urls = pages[id] ?? [];
            const split = urls.length > 0 && !readerHidden[id];
            return (
              <section key={`${id}:${chatGen[id] ?? 0}`} className={`agent-window ${split ? "split" : ""}`} hidden={win !== id} role={props.dock ? "complementary" : "dialog"} aria-modal={props.dock ? undefined : true} aria-label={`Chat mit ${chatName(id)}`}>
                <header className="agent-window-head" onContextMenu={(e) => { e.preventDefault(); props.onMenu(e.clientX, e.clientY, id); }}>
                  <AgentAvatar name={chatName(id)} size={30} />
                  <span className="agent-window-title"><b>{chatName(id)}</b><small><span className={`status-mark st-${st}`} /> {STATUS_LABEL[st]} · {draft ? "Neues Projekt" : folderName(root)}</small></span>
                  {urls.length > 0 && readerHidden[id] && <button className="icon-btn" title="Seiten des Agenten zeigen" aria-label="Seiten des Agenten zeigen" onClick={() => setReaderHidden((h) => ({ ...h, [id]: false }))}><PanelRightOpen size={15} aria-hidden="true" /></button>}
                  <button className="icon-btn" title="Stoppen" aria-label="Stoppen" onClick={() => setStops((m) => ({ ...m, [id]: (m[id] ?? 0) + 1 }))}><Square size={14} aria-hidden="true" /></button>
                  <button className="icon-btn" title="Neuer Chat" aria-label="Neuer Chat" onClick={() => setChatGen((g) => ({ ...g, [id]: (g[id] ?? 0) + 1 }))}><MessageSquarePlus size={15} aria-hidden="true" /></button>
                  <button className="icon-btn" title="Weglegen (Esc), der Agent arbeitet weiter" aria-label="Weglegen" onClick={() => setWin(null)}><Minus size={16} aria-hidden="true" /></button>
                  <button className="icon-btn" title="Chat beenden" aria-label="Chat beenden" onClick={() => closeChat(id)}><X size={16} aria-hidden="true" /></button>
                </header>
                <div className="agent-window-body">
                  <Chat {...chatProps}
                    runRequest={tasks[id]} onRunTaken={() => takeTask(id)} onDelegate={(to, task) => delegate(id, to, task)} onTaskDone={(r) => taskDone(id, r)}
                    onJoinTeam={(names) => joinFromManager(id, names)}
                    visible={active && win === id} onStatus={(s2) => setStatus(id, s2)} onBrowse={(url) => browsed(id, url)}
                    fixedProfile={id} fresh={!!freshChats[id]} stopRequest={stops[id] ?? 0} onOpenPlan={() => { setWin(null); setProjectTab("plan"); }} onItems={(it) => shareItems(id, it)} />
                  {split && <AgentReader urls={urls} onHide={() => setReaderHidden((h) => ({ ...h, [id]: true }))} />}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
});
