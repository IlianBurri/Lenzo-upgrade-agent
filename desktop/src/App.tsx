// Aufbau: links die einzige Navigation (Sidebar.tsx), rechts davon Heute, die Welt, das Wissen oder das offene Projekt.
// Mehrere Projekte können gleichzeitig offen sein (ProjectView), jedes mit eigenem Team und eigenen laufenden Agenten.
import { Boundary } from "./Boundary";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "./invoke";
import { Bot, Crown, Earth, Github, Folder, FolderOpen, History, MessageSquare, MessageSquarePlus, Pencil, Plus, Sparkles, Square, Star, Trash2, UserMinus, UserPlus, X, Users, BookOpen,
  Building2, ClipboardList, Code2, Globe, ListChecks, PackageCheck, GitBranch, SquareTerminal, ScrollText, Brain, PanelLeft, PanelRight, Columns2, LayoutDashboard, Sun, Moon, type LucideIcon } from "lucide-react";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { TeammateWizard } from "./TeammateWizard";
import { isOnboarded, setOnboarded } from "./teammate";
import { AgentsView } from "./AgentsView";
import { Settings, SECTIONS } from "./Settings";
import { Sidebar, type SideProject } from "./Sidebar";
import { ProjectBar } from "./ProjectBar";
import { loadSide, peopleOf, saveSide, type Side } from "./sideModel";
import { CommandPalette } from "./CommandPalette";
import { Resizer, useWidth } from "./Resizer";
import type { Command } from "./commands";
import type { Area } from "./usage";
import { LogoMark } from "./LogoMark";
import { Onboarding } from "./Onboarding";
import { WissenView } from "./WissenView";
import { wissenOn } from "./wissenFlag";
import { weltOn } from "./weltFlag";
import { loadUsage, saveUsage, type Usage } from "./usage";
import { UpdateButton } from "./UpdateButton";
import { LimitsMini } from "./AboLimits";
import { watchLimits } from "./limits";
import { applySleepless, watchNetSwitch } from "./Sleepless";
import { pickFolder as chooseFolder } from "./pick";
import { AskHost } from "./Ask";
import { applyAppearance, loadAppearance, saveAppearance, type Appearance } from "./appearance";
import { loadProfiles, saveProfiles, type AgentProfile } from "./agentProfiles";
import { CloneDialog } from "./CloneDialog";
import { ProjectView, folderName, type ProjectHandle, type ProjectSnapshot } from "./ProjectView";
import { useTelegram } from "./useTelegram";
import { addToTeam, loadOpenProjects, loadTeam, managerOf, moveProject, removeFromTeam, saveManager, saveOpenProjects } from "./projects";
import { Folder as RareFolder } from "./rare/Folder";
import { GithubArt, SparkArt } from "./StartArt";
import { Today, type TodayProject } from "./Today";
import { countByRoot } from "./inbox";
import { applyEvent, dropProject, type InboxItem } from "./inbox";
import { resolveAvatar } from "./avatar";
import { VISIT_MS, errandsBetween, type Visit } from "./world/model";
import { closeQuestion, onRemote, resolveRemote } from "./remote";
import { notificationFor, notify } from "./notify";
import { t } from "./i18n";
import { ask } from "./Ask";
import { newId } from "./id";

// Die 3D-Welt ist gross und wird erst geladen, wenn man sie öffnet
const WorldView = lazy(() => import("./world/WorldView"));

interface Recent { path: string; name: string; draft?: boolean; /** Zuletzt geöffnet */ at?: number }
interface OpenProject { id: string; root: string; initialAgent?: string }
type Page = "project" | "agenten" | "wissen" | "heute" | "welt";

const RECENT_KEY = "lenzo.recent";
const AREA_COMMANDS: [Area, string, LucideIcon][] = [
  ["chat", t("Chat"), MessageSquare], ["plan", t("Plan"), ClipboardList], ["business", t("Businessplan"), Building2], ["code", t("Code"), Code2], ["browser", t("Browser"), Globe], ["jobs", t("Jobs"), ListChecks], ["managen", t("Managen"), PackageCheck],
  ["git", "Git", GitBranch], ["terminal", t("Terminal"), SquareTerminal], ["protokoll", t("Protokoll"), ScrollText], ["gedaechtnis", t("Gedächtnis"), Brain],
];
/** Kleine Vorlieben der Oberfläche (Seitenleiste offen), gemerkt pro Rechner */
const pref = (key: string, fallback: boolean) => { try { const v = localStorage.getItem(key); return v === null ? fallback : v === "1"; } catch { return fallback; } };
const setPref = (key: string, v: boolean) => { try { localStorage.setItem(key, v ? "1" : "0"); } catch { /* egal */ } };

const loadRecent = (): Recent[] => {
  try { const r = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); return Array.isArray(r) ? r : []; }
  catch { return []; }
};

export function App() {
  const [projects, setProjects] = useState<OpenProject[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [snaps, setSnaps] = useState<Record<string, ProjectSnapshot>>({});
  const handles = useRef<Record<string, ProjectHandle | null>>({});
  const [teams, setTeams] = useState<Record<string, string[]>>({});
  // Posteingang: offene Fragen und Freigaben aller Projekte (inbox.ts), gefüllt aus den Ereignissen der Chats
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  // Neue Fragen und Freigaben: in den Posteingang und als Systembenachrichtigung, wenn du gerade nicht hinschaust
  const notifyRef = useRef({ activeRoot: "" as string | undefined, page: "project" as string, managerName: (_: string) => null as string | null });
  useEffect(() => onRemote((e) => {
    setInbox((list) => applyEvent(list, e));
    const n = notificationFor(e, notifyRef.current.managerName);
    const watching = document.hasFocus() && notifyRef.current.page === "project" && n?.root === notifyRef.current.activeRoot;
    if (n && !watching) void notify(n.title, n.body);
  }), []);
  // Manager pro Projekt (projects.ts); der Zähler sorgt nach einer Änderung für neues Zeichnen
  const [, setManagerVersion] = useState(0);
  const [error, setError] = useState("");
  // Die laufende App ist älter als die Oberfläche (main.tsx meldet das): Hinweis zum Neustart statt kryptischer Fehler
  const [outdated, setOutdated] = useState(false);
  useEffect(() => {
    const on = () => setOutdated(true);
    addEventListener("lenzo-outdated", on);
    return () => removeEventListener("lenzo-outdated", on);
  }, []);
  const [page, setPage] = useState<Page>("heute");
  const [wissenSeen, setWissenSeen] = useState(false);
  // Rahmen: Seitenleiste ein/aus (Strg B), Wissen daneben, Befehlspalette (Strg K)
  const [sidebarOpen, setSidebarOpenRaw] = useState(() => pref("lenzo.sidebar", true));
  const setSidebarOpen = (v: boolean) => { setPref("lenzo.sidebar", v); setSidebarOpenRaw(v); };
  const [split, setSplit] = useState(false);
  const [side, setSideRaw] = useState<Side>(() => loadSide());
  const setSide = (v: Side) => { saveSide(v); setSideRaw(v); };
  // Gezogene Breiten: Seitenleiste und Wissen daneben (null = Standard)
  const [sideW, setSideW] = useWidth("lenzo.sidebarW");
  const [wissenW, setWissenW] = useWidth("lenzo.splitW");
  const mainRef = useRef<HTMLElement>(null);
  const sideRef = useRef<HTMLElement>(null);
  const wissenRef = useRef<HTMLDivElement>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [recent, setRecent] = useState<Recent[]>(() => loadRecent());
  const [profiles, setProfiles] = useState<AgentProfile[]>(() => loadProfiles());
  const [pendingAgent, setPendingAgent] = useState("");
  // Menü eines Agenten in einem Projekt (id) oder des Projekts selbst (ohne id)
  const [menu, setMenu] = useState<{ x: number; y: number; project?: string; id?: string } | null>(null);
  // Teamkollegen-Assistent: beim ersten Start mit «Wer bist du?», sonst zum Einrichten oder Bearbeiten eines Agenten
  const [wizard, setWizard] = useState<{ welcome?: boolean; personal?: boolean; edit?: AgentProfile } | null>(null);
  // Erster Start: Einrichtung im Vollbild (Onboarding.tsx), danach passt sich Lenzo der Nutzungsart an
  const [setup, setSetup] = useState(() => !isOnboarded());
  const [usage, setUsage] = useState<Usage>(() => loadUsage());
  // Abo-Verbrauch laufend aktuell halten (limits.ts)
  useEffect(watchLimits, []);
  const changeUsage = (u: Usage) => { saveUsage(u); setUsage(u); };
  const [profilesVersion, setProfilesVersion] = useState(0);
  // Einstellungen: eigenes Fenster über Lenzo
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [askGen, setAskGen] = useState(0);
  const [cloneOpen, setCloneOpen] = useState(false);
  // Startkarte «Lokaler Ordner»: der Ordner fächert sich beim Darüberfahren auf und öffnet sich beim Klick (rare/Folder.tsx)
  const [folderHover, setFolderHover] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const openSettings = (section?: string) => { if (section) localStorage.setItem("lenzo.settingsSection", section); setSettingsOpen(true); };
  useEffect(() => {
    if (!settingsOpen) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !wizard) setSettingsOpen(false); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [settingsOpen, wizard]);
  // Aussehen: wird gesetzt, gemerkt und bei «Wie das System» an das Betriebssystem angepasst
  useEffect(() => { void applySleepless(); const off = watchNetSwitch(); return () => { void off.then((f) => f()); }; }, []);
  const [look, setLook] = useState<Appearance>(() => loadAppearance());
  const [resolved, setResolved] = useState<"dark" | "light">("dark");
  useEffect(() => {
    saveAppearance(look);
    setResolved(applyAppearance(look));
    if (look.theme !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setResolved(applyAppearance(look, mq.matches));
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [look]);

  const fail = (e: unknown) => setError(String(e));

  const active = projects.find((p) => p.id === activeId) ?? null;
  const snap = activeId ? snaps[activeId] : undefined;
  const handle = () => (activeId ? handles.current[activeId] : null);

  const remember = (r: string, isDraft: boolean) => {
    const next = [{ path: r, name: isDraft ? "Neues Projekt" : folderName(r), draft: isDraft, at: Date.now() }, ...loadRecent().filter((x) => x.path !== r)].slice(0, 10);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    setRecent(next);
  };
  const persistOpen = (list: OpenProject[]) => saveOpenProjects(list.map((p) => p.root));

  /** Projekt öffnen oder, wenn es schon offen ist, nach vorne holen. Gibt den Ordner zurück, oder wirft. */
  const openRoot = async (dir: string, newProject: boolean, wanted = ""): Promise<string> => {
    // Wurde vorher ein Agent angeklickt (ohne offenes Projekt), öffnet sich sein Chat im gewählten Projekt
    const agent = wanted || pendingAgent;
    setPendingAgent("");
    const r = await invoke<string>("set_root", { path: dir });
    if (newProject) localStorage.setItem(`lenzo.new:${r}`, "1");
    const isDraft = await invoke<boolean>("is_draft", { path: r }).catch(() => false);
    remember(r, isDraft);
    setTeams((t) => ({ ...t, [r]: loadTeam(r) }));
    const existing = projects.find((p) => p.root === r);
    if (existing) {
      setActiveId(existing.id);
      if (agent) handles.current[existing.id]?.openChat(agent);
    } else {
      const p = { id: newId(), root: r, initialAgent: agent || undefined };
      setProjects((list) => { const next = [...list, p]; persistOpen(next); return next; });
      setActiveId(p.id);
    }
    setPage("project");
    setError("");
    return r;
  };
  const openPath = async (dir: string, newProject: boolean, wanted = "") => { try { await openRoot(dir, newProject, wanted); } catch (e) { fail(e); } };
  const activate = (p: OpenProject) => {
    setActiveId(p.id);
    setPage("project");
    void invoke("set_root", { path: p.root }).catch(fail);
  };

  // Beim Start die zuletzt offenen Projekte wieder öffnen
  const restored = useRef(false);
  const [restoring, setRestoring] = useState(() => loadOpenProjects().length > 0);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    (async () => {
      const list: OpenProject[] = [];
      for (const root of loadOpenProjects()) {
        try { list.push({ id: newId(), root: await invoke<string>("set_root", { path: root }) }); } catch { /* Ordner gibt es nicht mehr */ }
      }
      setRestoring(false);
      if (!list.length) return;
      setProjects(list);
      setTeams(Object.fromEntries(list.map((p) => [p.root, loadTeam(p.root)])));
      setActiveId(list[list.length - 1].id);
    })();
  }, []);

  // Neues Projekt: sofort loslegen, ohne Ordner zu wählen. Der Ort kommt beim Speichern.
  const newProject = async () => {
    try { await openPath(await invoke<string>("create_draft"), true); } catch (e) { fail(e); }
  };
  const pickFolder = async (fresh: boolean) => {
    if (fresh) return newProject();
    const dir = await chooseFolder();
    if (typeof dir === "string") await openPath(dir, false);
  };
  const closeProject = async (id: string) => {
    const p = projects.find((x) => x.id === id);
    if (!p || (await handles.current[id]?.confirmClose()) === false) return;
    const rest = projects.filter((x) => x.id !== id);
    setProjects(rest);
    persistOpen(rest);
    setSnaps((s) => { const { [id]: _, ...r } = s; return r; });
    setInbox((list) => dropProject(list, p.root));
    void invoke("close_root", { path: p.root }).catch(() => {});
    if (activeId === id) {
      const next = rest[rest.length - 1];
      if (next) activate(next); else setActiveId(null);
    }
  };
  const moved = (id: string, newRoot: string) => {
    const p = projects.find((x) => x.id === id);
    if (!p) return;
    moveProject(p.root, newRoot);
    setTeams((t) => ({ ...t, [newRoot]: loadTeam(newRoot) }));
    const next = projects.map((x) => (x.id === id ? { ...x, root: newRoot } : x));
    setProjects(next);
    persistOpen(next);
    const list = [{ path: newRoot, name: folderName(newRoot) }, ...loadRecent().filter((x) => x.path !== p.root && x.path !== newRoot)].slice(0, 10);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
    setRecent(list);
  };
  const forgetRecent = (path: string) => {
    const next = loadRecent().filter((x) => x.path !== path);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    setRecent(next);
  };

  // Team des aktiven Projekts. Der Buddy gehört zu keinem Team, er ist überall dabei.
  const teamIds = active ? teams[active.root] ?? [] : [];
  const managerFor = (root: string) => managerOf(root, profiles, teams[root] ?? []);
  const managerName = (root: string) => { const id = managerFor(root); return id ? profiles.find((p) => p.id === id)?.name ?? null : null; };
  notifyRef.current = { activeRoot: active?.root, page, managerName };
  const setManager = (root: string, id: string | null) => { saveManager(root, id); setManagerVersion((v) => v + 1); };
  const joinTeam = (root: string, id: string) => setTeams((t) => ({ ...t, [root]: addToTeam(root, id) }));
  const leaveTeam = (p: OpenProject, id: string) => {
    handles.current[p.id]?.closeChat(id);
    setTeams((t) => ({ ...t, [p.root]: removeFromTeam(p.root, id) }));
  };

  const chatName = (id: string) => (id ? profiles.find((p) => p.id === id)?.name ?? t("Agent") : t("Allgemein"));
  // Ohne Projekt: erst einen Ordner wählen, danach öffnet sich der Chat des Agenten
  const pickAgent = (id: string) => {
    if (!active) { setPendingAgent(id); setPage("project"); return; }
    if (!profiles.find((p) => p.id === id)?.personal && !teamIds.includes(id)) joinTeam(active.root, id);
    handle()?.openChat(id);
    setPage("project");
  };
  const removeAgent = async (id: string) => {
    const p = profiles.find((x) => x.id === id);
    if (!p || !(await ask(t("«{name}» entfernen? Seine Chats in allen Projekten werden beendet.", { name: p.name }), { danger: true, ok: t("Entfernen") }))) return;
    for (const h of Object.values(handles.current)) h?.closeChat(id);
    const next = loadProfiles().filter((x) => x.id !== id);
    saveProfiles(next);
    setProfiles(next);
  };
  const makePersonal = (id: string) => {
    const next = loadProfiles().map((p) => ({ ...p, personal: p.id === id ? true : undefined }));
    saveProfiles(next);
    setProfiles(next);
  };
  /** Chat eines Agenten in einem bestimmten Projekt öffnen ("" = allgemeiner Chat) */
  const openPerson = (p: OpenProject, id: string) => { activate(p); if (id) handles.current[p.id]?.openChat(id); else handles.current[p.id]?.showStart(); };
  const agentMenu = (id: string, project: OpenProject | null): MenuItem[] => {
    const h = project ? handles.current[project.id] : null;
    const isOpen = !!project && !!snaps[project.id]?.chats.includes(id);
    const p = profiles.find((x) => x.id === id);
    const inTeam = !!project && (teams[project.root] ?? []).includes(id);
    const manages = !!project && managerFor(project.root) === id;
    return [
      { label: t("Chat öffnen"), icon: MessageSquare, onClick: () => (project ? openPerson(project, id) : pickAgent(id)) },
      { label: t("Neuer Chat"), icon: MessageSquarePlus, disabled: !project, onClick: () => { if (project) activate(project); h?.newChat(id); } },
      { label: t("Stoppen"), icon: Square, disabled: !isOpen, onClick: () => h?.stop(id) },
      { label: t("Chat beenden"), icon: X, disabled: !isOpen, onClick: () => h?.closeChat(id) },
      "sep",
      ...(project && !p?.personal ? [inTeam
        ? { label: t("Aus dem Projekt-Team nehmen"), icon: UserMinus, onClick: () => leaveTeam(project, id) }
        : { label: t("Ins Projekt-Team holen"), icon: UserPlus, onClick: () => joinTeam(project.root, id) }] : []),
      ...(project && (inTeam || p?.personal) ? [manages
        ? { label: t("Nicht mehr Manager dieses Projekts"), icon: Crown, onClick: () => setManager(project.root, null) }
        : { label: t("Zum Manager dieses Projekts machen"), icon: Crown, onClick: () => setManager(project.root, id) }] : []),
      ...(p?.personal ? [] : [{ label: t("Zu deinem Buddy machen"), icon: Star, onClick: () => makePersonal(id) }]),
      { label: t("Bearbeiten"), icon: Pencil, onClick: () => { const x = loadProfiles().find((y) => y.id === id); if (x) setWizard({ edit: x }); } },
      { label: t("Entfernen"), icon: Trash2, danger: true, onClick: () => removeAgent(id) },
    ];
  };
  /** Menü «…» eines Projekts: Manager, wer dazukommt, neue Agenten, schliessen */
  const projectMenu = (p: OpenProject): MenuItem[] => {
    const ids = teams[p.root] ?? [];
    const buddy = profiles.find((x) => x.personal);
    const inTeam = profiles.filter((x) => !x.personal && ids.includes(x.id));
    const rest = profiles.filter((x) => !x.personal && !ids.includes(x.id));
    const leads = [...(buddy ? [buddy] : []), ...inTeam];
    const boss = managerFor(p.root);
    return [
      ...(leads.length ? [{ heading: t("Manager") }, ...leads.map((x) => ({ label: x.name, checked: boss === x.id, onClick: () => setManager(p.root, x.id) })), "sep" as const] : []),
      ...(rest.length ? [{ heading: t("Ins Team holen") }, ...rest.map((x) => ({ label: x.name, icon: UserPlus, onClick: () => joinTeam(p.root, x.id) })), "sep" as const] : []),
      ...(buddy ? [] : [{ label: t("Buddy einrichten…"), icon: Star, onClick: () => { activate(p); setWizard({ personal: true }); } }]),
      { label: t("Neuer Agent…"), icon: Plus, onClick: () => { activate(p); setWizard({}); } },
      ...((snaps[p.id]?.remote.length ?? 0) > 0 ? [{ label: t("Änderungen im Live-Team"), icon: Users, onClick: () => { activate(p); handles.current[p.id]?.openChanges(); } }] : []),
      "sep",
      { label: t("Projekt schliessen"), icon: X, onClick: () => closeProject(p.id) },
    ];
  };

  // Strg+N neues Projekt, Strg+O lokaler Ordner, Strg+Tab nächstes offenes Projekt. Im Terminal nicht: dort gehören die Tasten der Shell.
  const keyRef = useRef({ pickFolder, projects, activeId, activate, sidebarOpen, setSidebarOpen, toggleSplit: () => {} });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if ((document.activeElement as HTMLElement | null)?.closest(".xterm")) return;
      const k = e.key.toLowerCase();
      const { pickFolder: pf, projects: list, activeId: cur, activate: act } = keyRef.current;
      // Strg K / Strg Umschalt P: Befehle, Strg B: Seitenleiste, Strg \: Wissen daneben (auch im Code-Editor)
      if ((k === "k" && !e.shiftKey) || (k === "p" && e.shiftKey)) { e.preventDefault(); e.stopPropagation(); setPaletteOpen((o) => !o); return; }
      if (k === "," && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); setSettingsOpen(true); return; }
      if (k === "b" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); keyRef.current.setSidebarOpen(!keyRef.current.sidebarOpen); return; }
      if (k === "\\" && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); keyRef.current.toggleSplit(); return; }
      if (k === "tab" && list.length > 1) {
        e.preventDefault();
        const i = list.findIndex((p) => p.id === cur);
        act(list[(i + (e.shiftKey ? -1 : 1) + list.length) % list.length]);
        return;
      }
      if (e.shiftKey || (k !== "n" && k !== "o")) return;
      e.preventDefault();
      void pf(k === "n");
    };
    // In der Capture-Phase, damit der Code-Editor Strg K und Strg B nicht vorher schluckt
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, []);

  // Lenzo vom Handy (phone.ts): was offen ist und wer gerade was tut
  const tgRef = useRef({ projects, activeId, snaps, profiles, inbox });
  tgRef.current = { projects, activeId, snaps, profiles, inbox };
  useTelegram({
    inbox: () => tgRef.current.inbox,
    known: () => recent.filter((r) => !projects.some((p) => p.root === r.path)).map((r) => ({ path: r.path, name: r.draft ? t("Neues Projekt") : r.name, at: r.at })),
    open: (path) => openRoot(path, false),
    // Umgezogenes Gespräch: gibt es denselben Mitarbeiter hier auch, führt er es weiter, sonst der allgemeine Chat
    arrive: async (path, agent) => {
      const known = tgRef.current.profiles.some((p) => p.id === agent) ? agent : "";
      localStorage.setItem(`lenzo.introSkip:${path}`, "1");
      if (known) addToTeam(path, known);
      return known;
    },
    show: async (path, agent) => {
      const root = await openRoot(path, false, agent);
      setSettingsOpen(false);
      for (let i = 0; !agent && i < 100; i++) {
        const p = tgRef.current.projects.find((x) => x.root === root), h = p && handles.current[p.id];
        if (h) { h.showGeneral(); return; }
        await new Promise((r) => setTimeout(r, 50));
      }
    },
    projects: () => tgRef.current.projects.flatMap((p) => {
      const handle = handles.current[p.id], sn = tgRef.current.snaps[p.id];
      return handle ? [{
        root: p.root, name: sn?.name ?? folderName(p.root), active: p.id === tgRef.current.activeId, locked: !!sn?.locked, handle,
        agents: [{ id: "", name: "" }, ...tgRef.current.profiles].map((a) => ({ id: a.id, name: a.name, status: sn?.statuses[a.id] ?? ("bereit" as const) })),
      }] : [];
    }),
  });

  const openRoots = new Set(projects.map((p) => p.root));
  const recentClosed = recent.filter((r) => !openRoots.has(r.path));

  // Links im Arbeitsbereich: was die Seite zeigt. Mit «daneben» steht rechts das Wissen und links das Projekt.
  const leftPage: Page | null = page === "wissen" ? (split ? "project" : null) : page;
  const wissenShown = page === "wissen" || split;
  const openWissen = () => { setPage("wissen"); setWissenSeen(true); setSplit(false); };
  const toggleSplit = () => { if (!wissenOn()) return; setWissenSeen(true); if (split) { setSplit(false); } else { setSplit(true); if (page === "wissen") setPage("project"); } };
  keyRef.current = { pickFolder, projects, activeId, activate, sidebarOpen, setSidebarOpen, toggleSplit };
  const flipTheme = () => setLook({ ...look, theme: resolved === "dark" ? "hell" : "dunkel" });

  // Heute und Welt: pro offenem Projekt Manager, offene Chats mit Zustand und offene Fragen
  const openByRoot = countByRoot(inbox);
  const [visits, setVisits] = useState<Record<string, Visit[]>>({});
  const lastLinks = useRef(new Map<string, { id: string; open: boolean; workingFor?: string }[]>());
  const visitN = useRef(0);
  const dashProjects: TodayProject[] = projects.map((p) => {
    const sn = snaps[p.id];
    const mId = managerFor(p.root);
    const mName = mId ? profiles.find((x) => x.id === mId)?.name : undefined;
    return {
      id: p.id, root: p.root, name: sn?.name ?? folderName(p.root), draft: sn?.draft, locked: sn?.locked,
      manager: mId && mName ? { id: mId, name: mName } : null,
      agents: (sn?.chats ?? []).map((c) => ({ id: c, name: chatName(c), status: sn?.statuses[c] ?? "bereit" })),
      questions: openByRoot[p.root] ?? 0,
      people: [...new Set([...(sn?.chats ?? [""]), ...(mId ? [mId] : []), ...(teams[p.root] ?? [])])].flatMap((id) => {
        const pr = profiles.find((x) => x.id === id);
        if (id && !pr) return [];
        const name = chatName(id);
        return [{ id, name, title: pr?.title, role: pr?.role, color: resolveAvatar(name, pr?.avatar).color, manager: !!id && id === mId, open: !!sn?.chats.includes(id), status: sn?.statuses[id] ?? "bereit" as const, workingFor: sn?.workingFor[id] }];
      }),
      asks: inbox.filter((x) => x.root === p.root).map((x) => ({ id: x.id, agentId: x.agentId, kind: x.kind, text: x.text })).reverse(),
      visits: visits[p.root] ?? [],
    };
  });
  // Wer wem einen Auftrag oder ein Ergebnis bringt: immer mitschreiben, die Welt zeigt das der letzten Minute
  const links = JSON.stringify(dashProjects.map((p) => [p.root, p.people.map(({ id, open, workingFor }) => ({ id, open, workingFor }))]));
  useEffect(() => {
    const now = Date.now(), next = new Map(JSON.parse(links) as [string, { id: string; open: boolean; workingFor?: string }[]][]);
    const fresh = [...next].map(([root, people]) => [root, errandsBetween(lastLinks.current.get(root), people).map((e) => ({ ...e, id: ++visitN.current, at: now }))] as const).filter(([, v]) => v.length);
    lastLinks.current = next;
    if (fresh.length) setVisits((old) => ({ ...old, ...Object.fromEntries(fresh.map(([root, v]) => [root, [...(old[root] ?? []).filter((x) => now - x.at < VISIT_MS), ...v]])) }));
  }, [links]);
  const openFromDash = (id: string, then?: (h: ProjectHandle | null | undefined) => void) => {
    const p = projects.find((x) => x.id === id);
    if (!p) return;
    activate(p);
    setPage("project");
    then?.(handles.current[p.id]);
  };

  // Die Welt zeichnet nur neu, wenn sich an ihr etwas geändert hat
  const worldSig = JSON.stringify(dashProjects.map((p) => [p.id, p.root, p.name, p.people, p.asks, p.visits]));
  const world = useMemo(() => dashProjects.map((p) => ({ id: p.id, root: p.root, name: p.name, people: p.people, asks: p.asks, visits: p.visits })), [worldSig]);

  // Seitenleiste: jedes Projekt mit seinen Leuten und was sie gerade tun
  const sideProjects: SideProject[] = projects.map((p) => {
    const sn = snaps[p.id];
    const boss = managerFor(p.root);
    const mine = inbox.filter((x) => x.root === p.root);
    return {
      id: p.id, root: p.root, name: sn?.name ?? folderName(p.root), draft: sn?.draft, remote: sn?.remote ?? [], remoteWin: sn?.remoteWin ?? null,
      people: peopleOf(profiles, teams[p.root] ?? [], sn?.chats ?? []).map((id) => {
        const from = sn?.workingFor[id];
        const on = Object.entries(sn?.workingFor ?? {}).filter(([, f]) => f === id).map(([a]) => chatName(a));
        return {
          id, name: id ? chatName(id) : t("Loslegen"), title: profiles.find((x) => x.id === id)?.title, status: sn?.statuses[id], asks: mine.filter((x) => x.agentId === id).length,
          manager: !!id && id === boss, open: !!sn?.chats.includes(id), note: from ? t("für {name}", { name: chatName(from) }) : on.length ? t("wartet auf {names}", { names: on.join(", ") }) : undefined,
        };
      }),
    };
  });
  const byId = (id: string) => projects.find((p) => p.id === id);

  // Offene Fragen und Freigaben: antworten, entscheiden oder zum Chat springen
  const inboxProject = (it: InboxItem) => projects.find((p) => p.root === it.root);
  const openInboxItem = (it: InboxItem) => {
    const p = inboxProject(it);
    if (!p) { setInbox((list) => list.filter((x) => x.id !== it.id)); return; }
    activate(p);
    setPage("project");
    if (it.agentId) handles.current[p.id]?.openChat(it.agentId); else handles.current[p.id]?.showGeneral();
  };
  const answerInbox = (it: InboxItem, text: string) => {
    const p = inboxProject(it);
    if (p) handles.current[p.id]?.ask(it.agentId, text, "Du");
    closeQuestion(it.id);
  };
  const decideInbox = (it: InboxItem, allow: boolean) => {
    if (!resolveRemote(it.id, allow)) setInbox((list) => list.filter((x) => x.id !== it.id));
  };

  // Alles, was die Befehlspalette anbietet. Wird nur gebaut, solange sie offen ist.
  const commands = (): Command<LucideIcon>[] => {
    const list: Command<LucideIcon>[] = [];
    for (const p of projects) list.push({ id: `p:${p.id}`, group: t("Offene Projekte"), label: snaps[p.id]?.name ?? folderName(p.root), detail: p.root, icon: Folder, run: () => activate(p) });
    for (const r of recentClosed.slice(0, 8)) list.push({ id: `r:${r.path}`, group: t("Zuletzt geöffnet"), label: r.name, detail: r.path, icon: History, run: () => void openPath(r.path, false) });
    list.push(
      { id: "new", group: t("Projekt"), label: t("Neues Projekt"), keys: "Strg N", icon: Sparkles, run: () => void pickFolder(true) },
      { id: "open", group: t("Projekt"), label: t("Lokalen Ordner öffnen…"), keys: "Strg O", icon: FolderOpen, run: () => void pickFolder(false) },
      { id: "clone", group: t("Projekt"), label: t("Von GitHub klonen…"), icon: Github, run: () => setCloneOpen(true) },
    );
    if (active) {
      for (const [area, label, Icon] of AREA_COMMANDS) list.push({ id: `a:${area}`, group: t("Bereiche"), label: t("Gehe zu: {label}", { label }), icon: Icon, words: snap?.name, run: () => { setPage("project"); handle()?.setTab(area); } });
      list.push({ id: "close", group: t("Projekt"), label: t("Projekt schliessen"), detail: snap?.name, icon: X, run: () => closeProject(active.id) });
    }
    for (const p of profiles) list.push({ id: `ag:${p.id}`, group: t("Agenten"), label: t("Chat mit {name}", { name: p.name }), detail: p.personal ? t("Dein Buddy") : p.title, icon: MessageSquare, run: () => pickAgent(p.id) });
    if (active) list.push({ id: "start", group: t("Agenten"), label: t("Loslegen"), icon: Sparkles, run: () => { setPage("project"); handle()?.showStart(); } });
    if (active) list.push({ id: "general", group: t("Agenten"), label: t("Allgemeiner Chat"), icon: MessageSquare, run: () => { setPage("project"); handle()?.showGeneral(); } });
    if (active) list.push({ id: "intro", group: t("Projekt"), label: t("Projekt kennenlernen"), detail: t("Übersicht und Gedächtnis anlegen lassen"), icon: Sparkles, words: "einlesen verstehen memory gedächtnis übersicht", run: () => { setPage("project"); handle()?.introduce(); } });
    list.push(
      { id: "agent-new", group: t("Agenten"), label: t("Teamkollegen einrichten…"), icon: Plus, run: () => setWizard({}) },
      { id: "agents", group: t("Agenten"), label: t("Alle Agenten verwalten"), icon: Bot, run: () => setPage("agenten") },
    );
    list.push(
      { id: "today", group: t("Ansicht"), label: t("Heute öffnen"), detail: inbox.length ? t("{n} offen", { n: inbox.length }) : t("Was dich braucht, alle Projekte"), icon: Sun, words: "posteingang fragen freigaben übersicht projekte dashboard", run: () => setPage("heute") },
    );
    if (weltOn()) list.push({ id: "world", group: t("Ansicht"), label: t("Welt öffnen"), detail: t("Deine Agenten in 3D"), icon: Earth, words: "3d karte dorf", run: () => setPage("welt") });
    if (wissenOn()) list.push(
      { id: "wissen", group: t("Ansicht"), label: t("Wissen öffnen"), detail: t("Wiki, Tickets, Roadmap"), icon: BookOpen, run: openWissen },
      { id: "split", group: t("Ansicht"), label: split ? t("Wissen daneben schliessen") : t("Wissen daneben öffnen"), keys: "Strg \\", icon: Columns2, run: toggleSplit },
    );
    list.push(
      { id: "sideside", group: t("Ansicht"), label: side === "rechts" ? t("Seitenleiste nach links") : t("Seitenleiste nach rechts"), icon: PanelRight, run: () => setSide(side === "rechts" ? "links" : "rechts") },
      { id: "sidebar", group: t("Ansicht"), label: sidebarOpen ? t("Seitenleiste ausblenden") : t("Seitenleiste einblenden"), keys: "Strg B", icon: PanelLeft, run: () => setSidebarOpen(!sidebarOpen) },
      { id: "theme", group: t("Ansicht"), label: resolved === "dark" ? t("Helles Erscheinungsbild") : t("Dunkles Erscheinungsbild"), icon: resolved === "dark" ? Sun : Moon, run: flipTheme },
    );
    for (const [id, label, Icon] of SECTIONS) list.push({ id: `s:${id}`, group: t("Einstellungen"), label: `${t("Einstellungen")}: ${label}`, icon: Icon, run: () => openSettings(id) });
    return list;
  };

  // Ohne offenes Projekt: drei Karten zum Loslegen
  const start = (
    <div className="start">
      <LogoMark size={56} />
      <h2>{t("Woran arbeitest du heute?")}</h2>
      {pendingAgent && <p className="muted start-note">{t("Wähl ein Projekt, dann öffnet sich der Chat mit «{name}».", { name: chatName(pendingAgent) })}</p>}
      <div className="start-cards">
        <button className="start-card" onClick={() => void pickFolder(true)}>
          <SparkArt /><b>{t("Neues Projekt")}</b><span className="muted">{t("Sofort loslegen: erst planen, dann baut dein Agent. Wo es gespeichert wird, wählst du später.")}</span>
        </button>
        <button className="start-card start-card-folder" onMouseEnter={() => setFolderHover(true)} onMouseLeave={() => { setFolderHover(false); setFolderOpen(false); }} onFocus={() => setFolderHover(true)} onBlur={() => setFolderHover(false)} onClick={() => { setFolderOpen(true); setTimeout(() => { void pickFolder(false); setFolderOpen(false); }, 420); }}>
          <RareFolder scale={0.22} hovered={folderHover} open={folderOpen} /><b>{t("Lokaler Ordner")}</b><span className="muted">{t("Einen Ordner auf deinem Rechner öffnen und direkt weiterarbeiten.")}</span>
        </button>
        <button className="start-card" onClick={() => setCloneOpen(true)}>
          <GithubArt /><b>{t("Von GitHub")}</b><span className="muted">{t("Eins deiner Repos klonen und gleich damit arbeiten.")}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className={`shell${sidebarOpen ? "" : " no-sidebar"}${side === "rechts" ? " side-right" : ""}`} style={sideW ? ({ "--sidebar-w": `${sideW}px` } as React.CSSProperties) : undefined}>
      <aside className="sidebar" hidden={!sidebarOpen} ref={sideRef}>
        <Boundary part="Seitenleiste" label={t("Die Seitenleiste")}><Sidebar page={page === "heute" || page === "welt" || page === "wissen" ? page : null} inbox={inbox.length} asks={inbox} onAsk={openInboxItem} projects={sideProjects}
          current={page === "project" && activeId ? { project: activeId, person: snap?.win ?? "" } : null}
          recent={recentClosed} side={side} dark={resolved === "dark"} showWissen={wissenOn()} showWelt={weltOn()}
          limits={<LimitsMini onOpen={() => openSettings("abo")} />} update={<UpdateButton compact />}
          onPage={(p) => (p === "wissen" ? openWissen() : setPage(p))}
          onProject={(id) => { const p = byId(id); if (p) activate(p); }} onPerson={(id, person) => { const p = byId(id); if (p) openPerson(p, person); }}
          onCloseChat={(id, person) => handles.current[id]?.closeChat(person)}
          onProjectMenu={(x, y, project) => setMenu({ x, y, project })} onPersonMenu={(x, y, project, id) => setMenu({ x, y, project, id })}
          onCloseProject={closeProject} onNew={() => void pickFolder(true)} onFolder={() => void pickFolder(false)} onClone={() => setCloneOpen(true)}
          onRecent={(path) => void openPath(path, false)} onForget={forgetRecent}
          onRemote={(id, member, agent) => openFromDash(id, (h) => h?.openRemote(member, agent))} onChanges={(id) => openFromDash(id, (h) => h?.openChanges())} onJoinDoc={(id, doc) => openFromDash(id, (h) => h?.joinCo(doc))}
          onSearch={() => setPaletteOpen(true)} onSettings={openSettings} onAgents={() => setPage("agenten")} onTheme={flipTheme} onHide={() => setSidebarOpen(false)}
          onNewSession={() => {
            const p = activeId ? byId(activeId) : projects[0];
            if (!p) return void pickFolder(false);
            const who = p.id === activeId ? snap?.win ?? "" : "";
            handles.current[p.id]?.newChat(who);
            openPerson(p, who);
          }}
          onAutomation={() => {
            const p = activeId ? byId(activeId) : projects[0];
            if (!p) return void pickFolder(false);
            activate(p);
            handles.current[p.id]?.setTab("jobs");
          }} /></Boundary>
      </aside>

      <main className="main" ref={mainRef}>
        {sidebarOpen && <Resizer label={t("Breite der Seitenleiste")} min={180} max={480} invert={side === "rechts"} style={side === "rechts" ? { right: -4 } : { left: -4 }}
          get={() => sideRef.current?.getBoundingClientRect().width ?? 240} set={setSideW} onReset={() => setSideW(null)} />}
        {outdated && (
          <div className="outdated" role="alert">
            <b>{t("Lenzo braucht einen Neustart.")}</b> {t("Die Oberfläche ist neuer als die laufende App, deshalb fehlen ihr ein paar Befehle. Schliess Lenzo und starte es neu.")}
            <button className="icon-btn" aria-label={t("Hinweis schliessen")} onClick={() => setOutdated(false)}><X size={14} /></button>
          </div>
        )}
        {error && !(outdated && /^Command \S+ not found$/.test(error)) && <div className="error" role="alert">{error}<button className="icon-btn" aria-label={t("Meldung schliessen")} onClick={() => setError("")}><X size={14} /></button></div>}

        {!sidebarOpen && <button className="icon-btn side-show" title={t("Seitenleiste einblenden (Strg B)")} aria-label={t("Seitenleiste einblenden")} onClick={() => setSidebarOpen(true)}>{side === "rechts" ? <PanelRight size={16} aria-hidden="true" /> : <PanelLeft size={16} aria-hidden="true" />}{inbox.length > 0 && <span className="side-show-dot" aria-label={`${inbox.length} offen`} />}</button>}

        <div className={`workbench${split ? " split" : ""}`}>
        <div className="workbench-pane" hidden={leftPage === null}>
        {weltOn() && (leftPage === "heute" || leftPage === "welt") && (
          <div className="view-switch" role="group" aria-label={t("Ansicht")}>
            <button aria-pressed={leftPage === "heute"} className={leftPage === "heute" ? "on" : ""} onClick={() => setPage("heute")}><LayoutDashboard size={14} aria-hidden="true" />Dashboard</button>
            <button aria-pressed={leftPage === "welt"} className={leftPage === "welt" ? "on" : ""} onClick={() => setPage("welt")}><Earth size={14} aria-hidden="true" />{t("Welt")}</button>
          </div>
        )}
        {leftPage === "heute" && <Boundary part="Heute" label={t("Die Seite «{name}»", { name: t("Heute") })}><Today projects={dashProjects} inbox={inbox} managerName={managerName} start={restoring ? null : start} onAnswer={answerInbox} onDecide={decideInbox} onOpenItem={openInboxItem}
          onOpen={(id) => openFromDash(id)} onOpenAgent={(id, agent) => { const p = byId(id); if (p) openPerson(p, agent); }} onManager={(project, x, y) => setMenu({ x, y, project })}
          onTask={(id, agent, text) => handles.current[id]?.ask(agent, text, "Dashboard")} /></Boundary>}
        {leftPage === "welt" && (projects.length === 0 ? <div className="world-fail"><p>{t("Noch ist die Welt leer. Öffne ein Projekt, dann bekommt es hier seinen Ort.")}</p></div> : (
          <div className="world-page">
            <Boundary part="Welt" label={t("Die Seite «{name}»", { name: t("Welt") })}><Suspense fallback={<div className="world-load muted">{t("Die Welt wird aufgebaut…")}</div>}>
              <WorldView projects={world} night={resolved === "dark"} visible onOpen={(id) => openFromDash(id)} onOpenAgent={(id, agent) => { const p = byId(id); if (p) openPerson(p, agent); }}
                onAnswer={(id, text) => { const it = inbox.find((x) => x.id === id); if (it) answerInbox(it, text); }} onCards={() => setPage("heute")} />
            </Suspense></Boundary>
          </div>
        ))}
        {leftPage === "agenten" && <Boundary part="Agenten" label={t("Die Seite «{name}»", { name: t("Agenten") })}><AgentsView version={profilesVersion} onNew={() => setWizard({})} onEdit={(p) => setWizard({ edit: p })} onChange={setProfiles} /></Boundary>}

        {leftPage === "project" && !active && start}
        {leftPage === "project" && active && (() => {
          const sp = sideProjects.find((x) => x.id === active.id);
          return sp && <Boundary part="Projektleiste" label={t("Die Projektleiste")} kind="leiste" resetKey={active.id}><ProjectBar project={sp} projects={sideProjects} person={snap?.win ?? ""} branch={snap?.branch} changed={snap?.changed}
            onPerson={(id) => openPerson(active, id)} onProject={(id) => { const p = byId(id); if (p) activate(p); }} /></Boundary>;
        })()}

        {projects.map((p) => (
          <div key={p.id} className="project-slot" hidden={!(p.id === activeId && leftPage === "project")}>
          <Boundary part="Projekt" label={t("Das Projekt «{name}»", { name: snaps[p.id]?.name ?? folderName(p.root) })} kind="projekt"
            onCrash={() => setSnaps((m) => (m[p.id] ? { ...m, [p.id]: { ...m[p.id], statuses: {} } } : m))}>
          <ProjectView ref={(h) => { handles.current[p.id] = h; }}
            root={p.root} active={p.id === activeId && leftPage === "project"} initialAgent={p.initialAgent}
            profiles={profiles} profilesVersion={profilesVersion} team={teams[p.root] ?? []} manager={managerFor(p.root)} onJoinTeam={(ids) => setTeams((t) => { let list = t[p.root] ?? []; for (const id of ids) list = addToTeam(p.root, id); return { ...t, [p.root]: list }; })} theme={resolved} usage={usage}
            asks={inbox.filter((x) => x.root === p.root).map((x) => x.agentId ?? "")}
            onSnapshot={(s) => setSnaps((m) => ({ ...m, [p.id]: s }))}
            onMenu={(x, y, id) => setMenu({ x, y, project: p.id, id })} onClose={() => closeProject(p.id)} onNewProject={() => void newProject()}
            onMoved={(r) => moved(p.id, r)} onError={setError} onOpenSettings={openSettings} />
          </Boundary>
          </div>
        ))}
        </div>
        {/* Wissen bleibt geladen, wenn man kurz wegwechselt (Seite, Suche, offene Ordner) */}
        {wissenSeen && (
          <div className="wissen-wrap" hidden={!wissenShown} ref={wissenRef} style={split && wissenW ? { flex: `0 0 ${wissenW}px` } : undefined}>
            {split && <Resizer label={t("Breite des Wissens")} min={320} max={Math.max(360, (mainRef.current?.getBoundingClientRect().width ?? 1200) - 320)} invert style={{ left: -4 }}
              get={() => wissenRef.current?.getBoundingClientRect().width ?? 500} set={setWissenW} onReset={() => setWissenW(null)} />}
            <Boundary part="Wissen" label={t("Die Seite «{name}»", { name: t("Wissen") })}><WissenView visible={wissenShown} /></Boundary>
          </div>
        )}
        </div>
      </main>

      <Boundary key={askGen} part="Rückfrage" label={t("Die Rückfrage")} onClose={(m) => { setError(m); setAskGen((n) => n + 1); }}><AskHost /></Boundary>
      {paletteOpen && <Boundary part="Suche" label={t("Die Suche")} onClose={(m) => { setPaletteOpen(false); setError(m); }}><CommandPalette commands={commands()} onClose={() => setPaletteOpen(false)} /></Boundary>}

      {settingsOpen && (
        <div className="agent-layer open settings-layer">
          <div className="agent-backdrop" onClick={() => setSettingsOpen(false)} />
          <section className="agent-window settings-window" role="dialog" aria-modal="true" aria-label={t("Einstellungen")}>
            <button className="icon-btn settings-close" title={t("Schliessen (Esc)")} aria-label={t("Einstellungen schliessen")} onClick={() => setSettingsOpen(false)}><X size={16} /></button>
            <Boundary part="Einstellungen" label={t("Die Seite «{name}»", { name: t("Einstellungen") })}><Settings look={look} onLook={setLook} usage={usage} onUsage={changeUsage}
              onWelcome={() => { setSettingsOpen(false); setSetup(true); }} /></Boundary>
          </section>
        </div>
      )}
      {cloneOpen && <Boundary part="Klonen" label={t("Das Fenster")} onClose={(m) => { setCloneOpen(false); setError(m); }}><CloneDialog onClose={() => setCloneOpen(false)} onCloned={(path) => { setCloneOpen(false); void openPath(path, false); }} /></Boundary>}
      {wizard && (
        <Boundary part="Teamkollege" label={t("Das Fenster")} onClose={(m) => { setWizard(null); setError(m); }}><TeammateWizard welcome={wizard.welcome} personal={wizard.personal} edit={wizard.edit}
          onClose={() => { if (wizard.welcome) setOnboarded(); setWizard(null); }}
          onDone={(p) => {
            if (wizard.welcome) setOnboarded();
            setProfiles(loadProfiles());
            setProfilesVersion((v) => v + 1);
            setWizard(null);
            if (!wizard.edit) pickAgent(p.id);
          }} /></Boundary>
      )}
      {setup && (
        <Boundary part="Start" label={t("Das Fenster")} onClose={(m) => { setSetup(false); setError(m); }}><Onboarding look={look} onLook={setLook} onFinish={(r) => {
          setOnboarded();
          setSetup(false);
          setUsage(r.usage);
          setProfiles(loadProfiles());
          setProfilesVersion((v) => v + 1);
        }} /></Boundary>
      )}
      {menu && (() => {
        const p = menu.project ? byId(menu.project) ?? null : null;
        const items = menu.id ? agentMenu(menu.id, p) : p ? projectMenu(p) : null;
        return items && <Boundary part="Menü" label={t("Das Menü")} onClose={(m) => { setMenu(null); setError(m); }}><ContextMenu x={menu.x} y={menu.y} items={items} onClose={() => setMenu(null)} /></Boundary>;
      })()}
    </div>
  );
}
