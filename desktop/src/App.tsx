// Aufbau wie ein schlichter Agent-Harness: links Projekte, Buddy, Chats, Team und das Konto, in der Mitte das Projekt.
// Mehrere Projekte können gleichzeitig offen sein (ProjectView), jedes mit eigenem Team und eigenen laufenden Agenten.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Inbox, LayoutGrid, Bot, Crown, ChevronDown, Github, ChevronRight, Folder, FolderOpen, History, MessageSquare, MessageSquarePlus, Pencil, Plus, Sparkles, Square, Star, Trash2, UserMinus, UserPlus, X, Users, BookOpen,
  ClipboardList, Code2, Globe, ListChecks, PackageCheck, GitBranch, SquareTerminal, ScrollText, Brain, PanelLeft, PanelRight, Columns2, Sun, Moon, type LucideIcon } from "lucide-react";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { TeammateWizard } from "./TeammateWizard";
import { isOnboarded, setOnboarded } from "./teammate";
import { STATUS_LABEL, type ChatStatus } from "./Chat";
import { AgentsView } from "./AgentsView";
import { Settings, SECTIONS } from "./Settings";
import { ActivityBar, StatusBar, TabStrip, type Activity, type WorkTab } from "./Workbench";
import { gridOf, loadLayout, saveLayout, type Layout } from "./layout";
import { CommandPalette } from "./CommandPalette";
import { Resizer, useWidth } from "./Resizer";
import type { Command } from "./commands";
import type { Area } from "./usage";
import { AgentAvatar } from "./AgentAvatar";
import { LogoMark } from "./LogoMark";
import type { AvatarIcon } from "./avatar";
import { Onboarding } from "./Onboarding";
import { WissenView } from "./WissenView";
import { wissenOn } from "./wissenFlag";
import { loadUsage, saveUsage, type Usage } from "./usage";
import { UpdateButton } from "./UpdateButton";
import { LimitsMini } from "./AboLimits";
import { applySleepless } from "./Sleepless";
import { applyAppearance, loadAppearance, saveAppearance, type Appearance } from "./appearance";
import { loadProfiles, saveProfiles, type AgentProfile } from "./agentProfiles";
import { CloneDialog } from "./CloneDialog";
import { ProjectView, folderName, type ProjectHandle, type ProjectSnapshot } from "./ProjectView";
import { useTelegram } from "./useTelegram";
import { addToTeam, loadOpenProjects, loadTeam, managerOf, moveProject, removeFromTeam, saveManager, saveOpenProjects } from "./projects";
import { InboxView } from "./InboxView";
import { Folder as RareFolder } from "./rare/Folder";
import { GithubArt, SparkArt } from "./StartArt";
import { Dashboard, type DashboardProject } from "./Dashboard";
import { countByRoot } from "./inbox";
import { applyEvent, dropProject, type InboxItem } from "./inbox";
import { resolveAvatar } from "./avatar";
import { VISIT_MS, errandsBetween, type Visit } from "./world/model";
import { closeQuestion, onRemote, resolveRemote } from "./remote";
import { notificationFor, notify } from "./notify";

interface Recent { path: string; name: string; draft?: boolean }
interface OpenProject { id: string; root: string; initialAgent?: string }
type Page = "project" | "agenten" | "wissen" | "posteingang" | "uebersicht";

const RECENT_KEY = "lenzo.recent";
const AREA_COMMANDS: [Area, string, LucideIcon][] = [
  ["chat", "Chat", MessageSquare], ["plan", "Plan", ClipboardList], ["code", "Code", Code2], ["browser", "Browser", Globe], ["jobs", "Jobs", ListChecks], ["managen", "Managen", PackageCheck],
  ["git", "Git", GitBranch], ["terminal", "Terminal", SquareTerminal], ["protokoll", "Protokoll", ScrollText], ["gedaechtnis", "Gedächtnis", Brain],
];
/** Kleine Vorlieben der Oberfläche (Seitenleiste offen, Chat angedockt), gemerkt pro Rechner */
const pref = (key: string, fallback: boolean) => { try { const v = localStorage.getItem(key); return v === null ? fallback : v === "1"; } catch { return fallback; } };
const setPref = (key: string, v: boolean) => { try { localStorage.setItem(key, v ? "1" : "0"); } catch { /* egal */ } };
const BUSY: ChatStatus[] = ["denkt", "schreibt", "arbeitet"];
const newId = () => Math.random().toString(36).slice(2, 10);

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
  // Waren beim letzten Mal Projekte offen, startet Lenzo mit der Übersicht
  const [page, setPage] = useState<Page>(() => (loadOpenProjects().length > 0 ? "uebersicht" : "project"));
  const [wissenSeen, setWissenSeen] = useState(false);
  // IDE-Rahmen: Seitenleiste ein/aus (Strg B), Agenten-Chats rechts angedockt, Wissen daneben, Befehlspalette (Strg K)
  const [sidebarOpen, setSidebarOpenRaw] = useState(() => pref("lenzo.sidebar", true));
  const setSidebarOpen = (v: boolean) => { setPref("lenzo.sidebar", v); setSidebarOpenRaw(v); };
  const [dock, setDockRaw] = useState(() => pref("lenzo.dock", true));
  const setDock = (v: boolean) => { setPref("lenzo.dock", v); setDockRaw(v); };
  const [split, setSplit] = useState(false);
  // Was die Seitenleiste zeigt: Projekte oder Team (eigenes Symbol in der Aktivitätsleiste)
  const [sideView, setSideView] = useState<"projekte" | "team">("projekte");
  // Leisten per Rechtsklick einstellbar (layout.ts): was wo steht, welche Seite
  const [layout, setLayoutRaw] = useState<Layout>(() => loadLayout());
  const setLayout = (l: Layout) => { saveLayout(l); setLayoutRaw(l); };
  const [barMenu, setBarMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const onBarMenu = (x: number, y: number, items: MenuItem[]) => setBarMenu({ x, y, items });
  // Gezogene Breiten: Seitenleiste und Wissen daneben (null = Standard)
  const [sideW, setSideW] = useWidth("lenzo.sidebarW");
  const [wissenW, setWissenW] = useWidth("lenzo.splitW");
  const mainRef = useRef<HTMLElement>(null);
  const sideRef = useRef<HTMLElement>(null);
  const wissenRef = useRef<HTMLDivElement>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [recent, setRecent] = useState<Recent[]>(() => loadRecent());
  const [showRecent, setShowRecent] = useState(true);
  const [showOthers, setShowOthers] = useState(false);
  const [profiles, setProfiles] = useState<AgentProfile[]>(() => loadProfiles());
  const [lenzo, setLenzo] = useState<boolean | null>(null);
  const [pendingAgent, setPendingAgent] = useState("");
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  // Teamkollegen-Assistent: beim ersten Start mit «Wer bist du?», sonst zum Einrichten oder Bearbeiten eines Agenten
  const [wizard, setWizard] = useState<{ welcome?: boolean; personal?: boolean; edit?: AgentProfile } | null>(null);
  // Erster Start: Einrichtung im Vollbild (Onboarding.tsx), danach passt sich Lenzo der Nutzungsart an
  const [setup, setSetup] = useState(() => !isOnboarded());
  const [usage, setUsage] = useState<Usage>(() => loadUsage());
  const changeUsage = (u: Usage) => { saveUsage(u); setUsage(u); };
  const [profilesVersion, setProfilesVersion] = useState(0);
  // Einstellungen: eigenes Fenster über Lenzo
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cloneOpen, setCloneOpen] = useState(false);
  // Startkarte «Lokaler Ordner»: der Ordner fächert sich beim Darüberfahren auf und öffnet sich beim Klick (rare/Folder.tsx)
  const [folderHover, setFolderHover] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  // «+» neben dem Logo: ein Menü statt drei grosser Knöpfe (Neu, Lokaler Ordner, Von GitHub)
  const [newMenu, setNewMenu] = useState(false);
  const newRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!newMenu) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !newRef.current?.contains(e.target as Node)) setNewMenu(false); };
    addEventListener("mousedown", close);
    addEventListener("keydown", close);
    return () => { removeEventListener("mousedown", close); removeEventListener("keydown", close); };
  }, [newMenu]);
  const openSettings = (section?: string) => { if (section) localStorage.setItem("lenzo.settingsSection", section); setSettingsOpen(true); };
  useEffect(() => {
    if (!settingsOpen) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !wizard) setSettingsOpen(false); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [settingsOpen, wizard]);
  // Aussehen: wird gesetzt, gemerkt und bei «Wie das System» an das Betriebssystem angepasst
  useEffect(() => { void applySleepless(); }, []);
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
  const loadAccount = () => invoke<boolean>("lenzo_connected").then(setLenzo, () => setLenzo(false));
  useEffect(() => { void loadAccount(); }, []);

  const active = projects.find((p) => p.id === activeId) ?? null;
  const snap = activeId ? snaps[activeId] : undefined;
  const handle = () => (activeId ? handles.current[activeId] : null);

  const remember = (r: string, isDraft: boolean) => {
    const next = [{ path: r, name: isDraft ? "Neues Projekt" : folderName(r), draft: isDraft }, ...loadRecent().filter((x) => x.path !== r)].slice(0, 10);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    setRecent(next);
  };
  const persistOpen = (list: OpenProject[]) => saveOpenProjects(list.map((p) => p.root));

  /** Projekt öffnen oder, wenn es schon offen ist, nach vorne holen */
  const openPath = async (dir: string, newProject: boolean, wanted = "") => {
    // Wurde vorher ein Agent angeklickt (ohne offenes Projekt), öffnet sich sein Chat im gewählten Projekt
    const agent = wanted || pendingAgent;
    setPendingAgent("");
    try {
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
    } catch (e) { fail(e); }
  };
  const activate = (p: OpenProject) => {
    setActiveId(p.id);
    setPage("project");
    void invoke("set_root", { path: p.root }).catch(fail);
  };

  // Beim Start die zuletzt offenen Projekte wieder öffnen
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    (async () => {
      const list: OpenProject[] = [];
      for (const root of loadOpenProjects()) {
        try { list.push({ id: newId(), root: await invoke<string>("set_root", { path: root }) }); } catch { /* Ordner gibt es nicht mehr */ }
      }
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
    const dir = await open({ directory: true });
    if (typeof dir === "string") await openPath(dir, false);
  };
  const closeProject = (id: string) => {
    const p = projects.find((x) => x.id === id);
    if (!p || handles.current[id]?.confirmClose() === false) return;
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
  const personal = profiles.find((p) => p.personal);
  const teamIds = active ? teams[active.root] ?? [] : [];
  const team = profiles.filter((p) => !p.personal && teamIds.includes(p.id));
  const others = profiles.filter((p) => !p.personal && !teamIds.includes(p.id));
  const managerFor = (root: string) => managerOf(root, profiles, teams[root] ?? []);
  const managerName = (root: string) => { const id = managerFor(root); return id ? profiles.find((p) => p.id === id)?.name ?? null : null; };
  const currentManager = active ? managerFor(active.root) : null;
  notifyRef.current = { activeRoot: active?.root, page, managerName };
  const setManager = (id: string | null) => { if (!active) return; saveManager(active.root, id); setManagerVersion((v) => v + 1); };
  const joinTeam = (id: string) => { if (active) setTeams((t) => ({ ...t, [active.root]: addToTeam(active.root, id) })); };
  const leaveTeam = (id: string) => {
    if (!active) return;
    handles.current[active.id]?.closeChat(id);
    setTeams((t) => ({ ...t, [active.root]: removeFromTeam(active.root, id) }));
  };

  const chatName = (id: string) => (id ? profiles.find((p) => p.id === id)?.name ?? "Agent" : "Allgemein");
  // Ohne Projekt: erst einen Ordner wählen, danach öffnet sich der Chat des Agenten
  const pickAgent = (id: string) => {
    if (!active) { setPendingAgent(id); setPage("project"); return; }
    if (!profiles.find((p) => p.id === id)?.personal && !teamIds.includes(id)) joinTeam(id);
    handle()?.openChat(id);
    setPage("project");
  };
  const removeAgent = (id: string) => {
    const p = profiles.find((x) => x.id === id);
    if (!p || !confirm(`«${p.name}» entfernen? Seine Chats in allen Projekten werden beendet.`)) return;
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
  const agentMenu = (id: string): MenuItem[] => {
    const isOpen = !!snap?.chats.includes(id);
    const p = profiles.find((x) => x.id === id);
    const inTeam = teamIds.includes(id);
    return [
      { label: "Chat öffnen", icon: MessageSquare, onClick: () => pickAgent(id) },
      { label: "Neuer Chat", icon: MessageSquarePlus, disabled: !active, onClick: () => handle()?.newChat(id) },
      { label: "Stoppen", icon: Square, disabled: !isOpen, onClick: () => handle()?.stop(id) },
      { label: "Chat beenden", icon: X, disabled: !isOpen, onClick: () => handle()?.closeChat(id) },
      "sep",
      ...(active && !p?.personal ? [inTeam
        ? { label: "Aus dem Projekt-Team nehmen", icon: UserMinus, onClick: () => leaveTeam(id) }
        : { label: "Ins Projekt-Team holen", icon: UserPlus, onClick: () => joinTeam(id) }] : []),
      ...(active && (inTeam || p?.personal) ? [currentManager === id
        ? { label: "Nicht mehr Manager dieses Projekts", icon: Crown, onClick: () => setManager(null) }
        : { label: "Zum Manager dieses Projekts machen", icon: Crown, onClick: () => { if (!inTeam && !p?.personal) joinTeam(id); setManager(id); } }] : []),
      ...(p?.personal ? [] : [{ label: "Zu deinem Buddy machen", icon: Star, onClick: () => makePersonal(id) }]),
      { label: "Bearbeiten", icon: Pencil, onClick: () => { const x = loadProfiles().find((y) => y.id === id); if (x) setWizard({ edit: x }); } },
      { label: "Entfernen", icon: Trash2, danger: true, onClick: () => removeAgent(id) },
    ];
  };

  // Freigaben aus allen offenen Projekten
  const waiting = projects.flatMap((p) => (snaps[p.id]?.chats ?? []).filter((c) => snaps[p.id]?.statuses[c] === "freigabe").map((c) => ({ project: p, chat: c })));
  const waitingOn = (id: string) => Object.entries(snap?.workingFor ?? {}).filter(([, from]) => from === id).map(([a]) => chatName(a));
  const projectState = (id: string) => {
    const st = Object.values(snaps[id]?.statuses ?? {});
    return st.includes("freigabe") ? "freigabe" : st.some((s) => BUSY.includes(s)) ? "arbeitet" : st.includes("fertig") ? "fertig" : "bereit";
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

  // Lenzo vom Handy: Aufträge gehen an deinen Buddy im aktiven Projekt (sonst an den allgemeinen Chat)
  const tgRef = useRef({ projects, activeId, snaps, profiles });
  tgRef.current = { projects, activeId, snaps, profiles };
  useTelegram({
    ask: (text) => {
      const { projects: list, activeId: cur, profiles: ps } = tgRef.current;
      const p = list.find((x) => x.id === cur) ?? list[list.length - 1];
      if (!p) return null;
      // Der Manager des Projekts übernimmt (ohne eigenen Manager der Buddy)
      const lead = ps.find((x) => x.id === managerOf(p.root, ps, loadTeam(p.root)));
      handles.current[p.id]?.ask(lead?.id ?? "", text, "Handy");
      return `${lead?.name ?? "Der allgemeine Chat"} in ${tgRef.current.snaps[p.id]?.name ?? folderName(p.root)}`;
    },
    status: () => {
      const { projects: list, snaps: s, profiles: ps } = tgRef.current;
      if (!list.length) return "Kein Projekt offen.";
      const name = (id: string) => (id ? ps.find((x) => x.id === id)?.name ?? "Agent" : "Allgemein");
      return list.map((p) => {
        const sn = s[p.id];
        const rows = (sn?.chats ?? [""]).map((c) => `  - ${name(c)}: ${STATUS_LABEL[sn?.statuses[c] ?? "bereit"]}`);
        return `${sn?.name ?? folderName(p.root)}\n${rows.join("\n")}`;
      }).join("\n\n");
    },
  });

  const openRoots = new Set(projects.map((p) => p.root));
  const recentClosed = recent.filter((r) => !openRoots.has(r.path));

  // Links im Arbeitsbereich: was die Seite zeigt. Mit «daneben» steht rechts das Wissen und links das Projekt.
  const leftPage: Page | null = page === "wissen" ? (split ? "project" : null) : page;
  const wissenShown = page === "wissen" || split;
  const toggleSplit = () => { if (!wissenOn()) return; setWissenSeen(true); if (split) { setSplit(false); } else { setSplit(true); if (page === "wissen") setPage("project"); } };
  keyRef.current = { pickFolder, projects, activeId, activate, sidebarOpen, setSidebarOpen, toggleSplit };
  const activity: Activity = page === "project" ? sideView : page;
  const pickActivity = (a: Activity) => {
    if (a === "projekte" || a === "team") {
      // Gleiches Symbol nochmal: Seitenleiste zu (wie VS Code), sonst diese Ansicht zeigen
      if (page === "project" && sideView === a && sidebarOpen) setSidebarOpen(false);
      else { setSideView(a); setPage("project"); setSidebarOpen(true); }
    }
    else if (a === "wissen") { setPage("wissen"); setWissenSeen(true); setSplit(false); }
    else if (a === "posteingang") setPage("posteingang");
    else if (a === "uebersicht") setPage("uebersicht");
    else setPage("agenten");
  };
  const openApproval = (w: (typeof waiting)[number]) => { activate(w.project); if (w.chat) handles.current[w.project.id]?.openChat(w.chat); else handles.current[w.project.id]?.showGeneral(); };
  const tabsList: WorkTab[] = [
    ...projects.map((p) => ({ id: p.id, label: snaps[p.id]?.name ?? folderName(p.root), kind: "projekt" as const, state: projectState(p.id), draft: snaps[p.id]?.draft })),
    ...(wissenSeen ? [{ id: "wissen", label: "Wissen", kind: "wissen" as const }] : []),
    ...(page === "agenten" ? [{ id: "agenten", label: "Agenten", kind: "agenten" as const }] : []),
    ...(page === "posteingang" ? [{ id: "posteingang", label: "Posteingang", kind: "posteingang" as const }] : []),
    ...(page === "uebersicht" ? [{ id: "uebersicht", label: "Übersicht", kind: "uebersicht" as const }] : []),
  ];
  const activeTab = page === "wissen" || page === "agenten" || page === "posteingang" || page === "uebersicht" ? page : activeId ?? "";
  const pickTab = (id: string) => {
    if (id === "wissen") { if (split) setSplit(false); setPage("wissen"); return; }
    if (id === "agenten") { setPage("agenten"); return; }
    if (id === "posteingang" || id === "uebersicht") { setPage(id); return; }
    const p = projects.find((x) => x.id === id);
    if (p) activate(p);
  };
  const closeTab = (id: string) => {
    if (id === "wissen") { setWissenSeen(false); setSplit(false); if (page === "wissen") setPage("project"); return; }
    if (id === "agenten" || id === "posteingang" || id === "uebersicht") { setPage("project"); return; }
    closeProject(id);
  };
  const working = projects.reduce((n, p) => n + Object.values(snaps[p.id]?.statuses ?? {}).filter((st) => BUSY.includes(st)).length, 0);
  const flipTheme = () => setLook({ ...look, theme: resolved === "dark" ? "hell" : "dunkel" });

  // Übersicht: pro offenem Projekt Manager, offene Chats mit Zustand und offene Fragen
  const openByRoot = countByRoot(inbox);
  const [visits, setVisits] = useState<Record<string, Visit[]>>({});
  const lastLinks = useRef(new Map<string, { id: string; open: boolean; workingFor?: string }[]>());
  const visitN = useRef(0);
  const dashProjects: DashboardProject[] = projects.map((p) => {
    const sn = snaps[p.id];
    const mId = managerFor(p.root);
    const mName = mId ? profiles.find((x) => x.id === mId)?.name : undefined;
    return {
      id: p.id, root: p.root, name: sn?.name ?? folderName(p.root), draft: sn?.draft,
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

  // Posteingang: antworten, entscheiden oder zum Chat springen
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
    for (const p of projects) list.push({ id: `p:${p.id}`, group: "Offene Projekte", label: snaps[p.id]?.name ?? folderName(p.root), detail: p.root, icon: Folder, run: () => activate(p) });
    for (const r of recentClosed.slice(0, 8)) list.push({ id: `r:${r.path}`, group: "Zuletzt geöffnet", label: r.name, detail: r.path, icon: History, run: () => void openPath(r.path, false) });
    list.push(
      { id: "new", group: "Projekt", label: "Neues Projekt", keys: "Strg N", icon: Sparkles, run: () => void pickFolder(true) },
      { id: "open", group: "Projekt", label: "Lokalen Ordner öffnen…", keys: "Strg O", icon: FolderOpen, run: () => void pickFolder(false) },
      { id: "clone", group: "Projekt", label: "Von GitHub klonen…", icon: Github, run: () => setCloneOpen(true) },
    );
    if (active) {
      for (const [area, label, Icon] of AREA_COMMANDS) list.push({ id: `a:${area}`, group: "Bereiche", label: `Gehe zu: ${label}`, icon: Icon, words: snap?.name, run: () => { setPage("project"); handle()?.setTab(area); } });
      list.push({ id: "close", group: "Projekt", label: "Projekt schliessen", detail: snap?.name, icon: X, run: () => closeProject(active.id) });
    }
    for (const p of profiles) list.push({ id: `ag:${p.id}`, group: "Agenten", label: `Chat mit ${p.name}`, detail: p.personal ? "Dein Buddy" : p.title, icon: MessageSquare, run: () => pickAgent(p.id) });
    if (active) list.push({ id: "general", group: "Agenten", label: "Allgemeiner Chat", icon: MessageSquare, run: () => { setPage("project"); handle()?.showGeneral(); } });
    if (active) list.push({ id: "intro", group: "Projekt", label: "Projekt kennenlernen", detail: "Übersicht und Gedächtnis anlegen lassen", icon: Sparkles, words: "einlesen verstehen memory gedächtnis übersicht", run: () => { setPage("project"); handle()?.introduce(); } });
    list.push(
      { id: "agent-new", group: "Agenten", label: "Teamkollegen einrichten…", icon: Plus, run: () => setWizard({}) },
      { id: "agents", group: "Agenten", label: "Alle Agenten verwalten", icon: Bot, run: () => setPage("agenten") },
    );
    list.push(
      { id: "overview", group: "Ansicht", label: "Übersicht öffnen", detail: "Alle Projekte auf einen Blick", icon: LayoutGrid, words: "dashboard projekte", run: () => setPage("uebersicht") },
      { id: "inbox", group: "Ansicht", label: "Posteingang öffnen", detail: inbox.length ? `${inbox.length} offen` : "Fragen und Freigaben", icon: Inbox, words: "fragen freigaben nachrichten", run: () => setPage("posteingang") },
    );
    if (wissenOn()) list.push(
      { id: "wissen", group: "Ansicht", label: "Wissen öffnen", detail: "Wiki, Tickets, Roadmap", icon: BookOpen, run: () => pickActivity("wissen") },
      { id: "split", group: "Ansicht", label: split ? "Wissen daneben schliessen" : "Wissen daneben öffnen", keys: "Strg \\", icon: Columns2, run: toggleSplit },
    );
    list.push(
      { id: "actbar", group: "Ansicht", label: layout.actShow ? "Aktivitätsleiste ausblenden" : "Aktivitätsleiste einblenden", icon: PanelLeft, run: () => setLayout({ ...layout, actShow: !layout.actShow }) },
      { id: "sbbar", group: "Ansicht", label: layout.sbShow ? "Statusleiste ausblenden" : "Statusleiste einblenden", icon: PanelLeft, run: () => setLayout({ ...layout, sbShow: !layout.sbShow }) },
      { id: "sideside", group: "Ansicht", label: layout.sidebarSide === "rechts" ? "Seitenleiste nach links" : "Seitenleiste nach rechts", icon: PanelRight, run: () => setLayout({ ...layout, sidebarSide: layout.sidebarSide === "rechts" ? "links" : "rechts" }) },
      { id: "sidebar", group: "Ansicht", label: sidebarOpen ? "Seitenleiste ausblenden" : "Seitenleiste einblenden", keys: "Strg B", icon: PanelLeft, run: () => setSidebarOpen(!sidebarOpen) },
      { id: "dock", group: "Ansicht", label: dock ? "Agenten-Chats als Fenster in der Mitte" : "Agenten-Chats rechts andocken", icon: PanelRight, run: () => setDock(!dock) },
      { id: "theme", group: "Ansicht", label: resolved === "dark" ? "Helles Erscheinungsbild" : "Dunkles Erscheinungsbild", icon: resolved === "dark" ? Sun : Moon, run: flipTheme },
    );
    for (const [id, label, Icon] of SECTIONS) list.push({ id: `s:${id}`, group: "Einstellungen", label: `Einstellungen: ${label}`, icon: Icon, run: () => openSettings(id) });
    return list;
  };

  return (
    <div className={`shell${sidebarOpen ? "" : " no-sidebar"}${layout.sidebarSide === "rechts" ? " side-right" : ""}${layout.actSide === "rechts" ? " act-right" : ""}`}
      style={(() => { const g = gridOf(layout, sidebarOpen); return { gridTemplateAreas: g.areas, gridTemplateColumns: g.columns, gridTemplateRows: g.rows, ...(sideW ? { "--sidebar-w": `${sideW}px` } : {}) } as React.CSSProperties; })()}>
      {layout.actShow && <ActivityBar inbox={inbox.length} current={activity} sidebar={sidebarOpen} onPick={pickActivity} onPalette={() => setPaletteOpen(true)} onSettings={(s) => openSettings(s)} connected={lenzo} showWissen={wissenOn()}
        layout={layout} onLayout={setLayout} onMenu={onBarMenu} />}
      <aside className="sidebar" hidden={!sidebarOpen} ref={sideRef}>
        {/* Zwei Ansichten wie in VS Code: Projekte (mit Chats und Freigaben) und Team (Buddy, Agenten, Live) */}
        {sideView === "team" && <div className="brand"><span>Team</span></div>}
        {sideView === "projekte" && <div className="brand">
          <LogoMark size={24} /><span>Lenzo</span>
          <button ref={newRef} className="icon-btn brand-new" aria-haspopup="menu" aria-expanded={newMenu} title="Neues Projekt oder Ordner öffnen" aria-label="Neu" onClick={() => setNewMenu(!newMenu)}><Plus size={18} aria-hidden="true" /></button>
        </div>}
        {/* Ins body gehängt: in Glasflächen (backdrop-filter) würde «fixed» sonst an der Fläche kleben und abgeschnitten */}
        {newMenu && createPortal(
          <div className="more-menu" role="menu" onMouseDown={(e) => e.stopPropagation()}
            style={(() => { const r = newRef.current?.getBoundingClientRect(); return r ? { top: r.bottom + 6, left: Math.max(8, r.right - 220) } : {}; })()}>
            <button role="menuitem" onClick={() => { setNewMenu(false); void pickFolder(true); }}><Sparkles size={15} aria-hidden="true" />Neues Projekt<kbd>Strg N</kbd></button>
            <button role="menuitem" onClick={() => { setNewMenu(false); void pickFolder(false); }}><FolderOpen size={15} aria-hidden="true" />Lokaler Ordner…<kbd>Strg O</kbd></button>
            <button role="menuitem" onClick={() => { setNewMenu(false); setCloneOpen(true); }}><Github size={15} aria-hidden="true" />Von GitHub…</button>
          </div>, document.body)}

        {sideView === "projekte" && (<>
        <nav className="side-section" aria-label="Offene Projekte">
          <div className="side-title"><span>Projekte</span></div>
          {projects.length === 0 && <p className="muted side-empty">Keins offen.</p>}
          {projects.map((p) => {
            const s = snaps[p.id];
            const st = projectState(p.id);
            return (
              <div key={p.id} title={p.root} role="button" tabIndex={0} className={`side-item side-chat ${p.id === activeId && page === "project" ? "on" : ""}`}
                onClick={() => activate(p)} onKeyDown={(e) => { if (e.key === "Enter") activate(p); }}>
                <Folder size={15} aria-hidden="true" className="side-icon" />
                <span className="side-label side-two">{s?.name ?? folderName(p.root)}{(s?.chats.length ?? 1) > 1 && <small>{s!.chats.length - 1} Agent(en)</small>}</span>
                {s?.draft && <span className="draft-badge small">Entwurf</span>}
                {st !== "bereit" && <span className={`status-mark st-${st}`} title={STATUS_LABEL[st as ChatStatus]} />}
                <button className="side-x" title="Projekt schliessen" aria-label={`${s?.name ?? folderName(p.root)} schliessen`} onClick={(e) => { e.stopPropagation(); closeProject(p.id); }}><X size={12} aria-hidden="true" /></button>
              </div>
            );
          })}
          {recentClosed.length > 0 && (
            <>
              <button className="side-toggle" aria-expanded={showRecent} onClick={() => setShowRecent(!showRecent)}>
                {showRecent ? <ChevronDown size={12} /> : <ChevronRight size={12} />}<History size={12} aria-hidden="true" />Zuletzt
              </button>
              {showRecent && recentClosed.slice(0, 6).map((r) => (
                <div key={r.path} title={r.path} role="button" tabIndex={0} className="side-item side-chat side-recent"
                  onClick={() => void openPath(r.path, false)} onKeyDown={(e) => { if (e.key === "Enter") void openPath(r.path, false); }}>
                  <span className="side-label">{r.name}</span>{r.draft && <span className="draft-badge small">Entwurf</span>}
                  <button className="side-x" title="Aus der Liste entfernen" aria-label={`${r.name} aus der Liste entfernen`} onClick={(e) => { e.stopPropagation(); forgetRecent(r.path); }}><X size={12} aria-hidden="true" /></button>
                </div>
              ))}
            </>
          )}
        </nav>

        </>)}

        {sideView === "team" && (
        <section className="personal" aria-label="Dein Buddy">
          {personal ? (
            <button className={`personal-card ${snap?.win === personal.id ? "on" : ""}`} onClick={() => pickAgent(personal.id)}
              onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, id: personal.id }); }} title={`Mit ${personal.name} sprechen · Rechtsklick für mehr`}>
              <AgentAvatar name={personal.name} size={38} />
              <span className="personal-text"><small>{waitingOn(personal.id).length ? `wartet auf ${waitingOn(personal.id).join(", ")}` : "Dein Buddy"}</small><b>{personal.name}</b></span>
              {snap?.chats.includes(personal.id) && <StatusMark st={snap.statuses[personal.id] ?? "bereit"} />}
            </button>
          ) : (
            <button className="personal-card empty" onClick={() => setWizard({ personal: true })}>
              <span className="personal-plus"><Plus size={18} aria-hidden="true" /></span>
              <span className="personal-text"><small>Dein Buddy</small><b>Jetzt einrichten</b></span>
            </button>
          )}
        </section>
        )}

        {sideView === "projekte" && (<>
        {waiting.length > 0 && (
          <nav className="side-section approvals-box" aria-label="Freigaben">
            <div className="side-title"><span>Freigaben</span><span className="badge">{waiting.length}</span></div>
            {waiting.map(({ project, chat }) => (
              <button key={`${project.id}:${chat}`} className="side-item" title="Öffnen und entscheiden"
                onClick={() => openApproval({ project, chat })}>
                {chat ? <AgentAvatar name={chatName(chat)} size={20} /> : <MessageSquare size={15} aria-hidden="true" className="side-icon" />}
                <span className="side-label side-two">{chatName(chat)} wartet auf dich{projects.length > 1 && <small>{snaps[project.id]?.name}</small>}</span>
              </button>
            ))}
          </nav>
        )}

        {active && (
          <nav className="side-section" aria-label="Chats">
            <div className="side-title"><span>Chats</span></div>
            <button className={`side-item ${!snap?.win && page === "project" && snap?.tab === "chat" ? "on" : ""}`} onClick={() => { setPage("project"); handle()?.showGeneral(); }}>
              <MessageSquare size={15} aria-hidden="true" className="side-icon" /><span className="side-label">Allgemein</span>
              <StatusMark st={snap?.statuses[""] ?? "bereit"} />
            </button>
            {(snap?.chats ?? []).filter(Boolean).map((id) => (
              <div key={id} className={`side-item side-chat ${snap?.win === id ? "on" : ""}`} role="button" tabIndex={0} title={`Fenster von ${chatName(id)} öffnen`}
                onClick={() => handle()?.setWin(id)} onKeyDown={(e) => { if (e.key === "Enter") handle()?.setWin(id); }}
                onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, id }); }}>
                <AgentAvatar name={chatName(id)} size={20} />
                <span className="side-label side-two">
                  {chatName(id)}
                  {snap?.workingFor[id] ? <small>arbeitet für {chatName(snap.workingFor[id])}</small>
                    : waitingOn(id).length > 0 ? <small>wartet auf {waitingOn(id).join(", ")}</small> : null}
                </span>
                <StatusMark st={snap?.statuses[id] ?? "bereit"} />
                <button className="side-x" aria-label={`Chat mit ${chatName(id)} beenden`} title="Chat beenden" onClick={(e) => { e.stopPropagation(); handle()?.closeChat(id); }}><X size={12} aria-hidden="true" /></button>
              </div>
            ))}
          </nav>
        )}

        </>)}

        {sideView === "team" && (<>
        {/* Live-Team: Agenten der anderen, Klick öffnet ihren Chat zum Mitlesen */}
        {active && (snap?.remote.length ?? 0) > 0 && (
          <nav className="side-section" aria-label="Live-Team">
            <div className="side-title"><span>Live</span></div>
            {snap!.remote.map((r) => (
              <div key={r.member}>
                <button className={`side-member ${r.conflicts ? "hot" : ""}`} title="Änderungen im Team ansehen" onClick={() => handle()?.openChanges()}>
                  <span className={`live-online-dot ${r.online ? "on" : ""}`} aria-hidden="true" />{r.name}{r.online ? "" : " · offline"}
                  {r.files > 0 && <span className="side-member-files">{r.files} {r.files === 1 ? "Datei" : "Dateien"}{r.conflicts ? ` · ${r.conflicts} gleich` : ""}</span>}
                </button>
                {r.agents.map((a) => (
                  <button key={a.id} className={`side-item ${snap!.remoteWin?.member === r.member && snap!.remoteWin.agent === a.id ? "on" : ""}`}
                    title={`Chat von ${a.name} mitlesen`} onClick={() => handle()?.openRemote(r.member, a.id)}>
                    <AgentAvatar name={a.name} avatar={a.avatar ? { icon: a.avatar.icon as AvatarIcon | undefined, color: a.avatar.color } : undefined} size={20} />
                    <span className="side-label side-two">{a.name}{a.workingFor ? <small>arbeitet für {a.workingFor}</small> : a.title ? <small className="muted-small">{a.title}</small> : null}</span>
                    <StatusMark st={a.status} />
                  </button>
                ))}
                {r.sessions.map((s) => (
                  <button key={s.doc} className="side-item side-co" title={`${r.name} bearbeitet «${s.title}» gemeinsam. Klick zum Mitmachen.`} onClick={() => handle()?.joinCo(s.doc)}>
                    <Users size={15} aria-hidden="true" className="side-icon" /><span className="side-label side-two">{s.title}<small>gemeinsam bearbeiten · mitmachen</small></span>
                  </button>
                ))}
                {r.agents.length === 0 && r.sessions.length === 0 && <p className="muted side-empty">Keine Agenten offen.</p>}
              </div>
            ))}
          </nav>
        )}

        <nav className="side-section" aria-label="Team" onMouseEnter={() => setProfiles(loadProfiles())}>
          <div className="side-title">
            <span>{active ? "Team" : "Agenten"}</span>
            <button className="icon-btn" title="Teamkollegen einrichten" aria-label="Teamkollegen einrichten" onClick={() => setWizard({})}><Plus size={15} /></button>
          </div>
          {/* Manager dieses Projekts: verteilt Aufträge, schlägt Agenten vor, sammelt Fragen (projects.ts) */}
          {active && (personal || team.length > 0) && (
            <label className="manager-pick">
              <span>Manager</span>
              <select id="manager-select" value={currentManager ?? ""} onChange={(e) => setManager(e.target.value || null)}>
                {personal ? <option value={personal.id}>{personal.name} (Buddy)</option> : <option value="">Keiner</option>}
                {team.map((p) => <option key={p.id} value={p.id}>{p.name}{p.title ? ` · ${p.title}` : ""}</option>)}
              </select>
            </label>
          )}
          {(active ? team : profiles.filter((p) => !p.personal)).map((p) => (
            <button key={p.id} className={`side-item ${snap?.win === p.id ? "on" : ""}`}
              title={`Fenster von ${p.name} öffnen · Rechtsklick für mehr`} onClick={() => pickAgent(p.id)}
              onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, id: p.id }); }}>
              <AgentAvatar name={p.name} size={22} /><span className="side-label side-two">{p.name}{p.title && <small className="muted-small">{p.title}</small>}</span>
              {active && currentManager === p.id && <span className="side-tag" title="Manager dieses Projekts">Manager</span>}
            </button>
          ))}
          {active && team.length === 0 && <p className="muted side-empty">Noch niemand im Team. Hol unten jemanden dazu.</p>}
          {active && others.length > 0 && (
            <>
              <button className="side-toggle" aria-expanded={showOthers} onClick={() => setShowOthers(!showOthers)}>
                {showOthers ? <ChevronDown size={12} /> : <ChevronRight size={12} />}<UserPlus size={12} aria-hidden="true" />Weitere Agenten ({others.length})
              </button>
              {showOthers && others.map((p) => (
                <button key={p.id} className="side-item side-other" title={`${p.name} ins Team dieses Projekts holen`} onClick={() => joinTeam(p.id)}
                  onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, id: p.id }); }}>
                  <AgentAvatar name={p.name} size={20} /><span className="side-label">{p.name}</span><Plus size={13} aria-hidden="true" className="side-add" />
                </button>
              ))}
            </>
          )}
          {!active && profiles.filter((p) => !p.personal).length === 0 && <button className="side-item muted" onClick={() => setWizard({})}><Plus size={15} aria-hidden="true" className="side-icon" />Teamkollegen einrichten</button>}
        </nav>
        </>)}

      </aside>

      <main className="main" ref={mainRef}>
        {sidebarOpen && <Resizer label="Breite der Seitenleiste" min={180} max={480} invert={layout.sidebarSide === "rechts"} style={layout.sidebarSide === "rechts" ? { right: -4 } : { left: -4 }}
          get={() => sideRef.current?.getBoundingClientRect().width ?? 240} set={setSideW} onReset={() => setSideW(null)} />}
        {outdated && (
          <div className="outdated" role="alert">
            <b>Lenzo braucht einen Neustart.</b> Die Oberfläche ist neuer als die laufende App, deshalb fehlen ihr ein paar Befehle. Schliess Lenzo und starte es neu.
            <button className="icon-btn" aria-label="Hinweis schliessen" onClick={() => setOutdated(false)}><X size={14} /></button>
          </div>
        )}
        {error && !(outdated && /^Command \S+ not found$/.test(error)) && <div className="error" role="alert">{error}<button className="icon-btn" aria-label="Meldung schliessen" onClick={() => setError("")}><X size={14} /></button></div>}

        <TabStrip tabs={tabsList} active={activeTab} onPick={pickTab} onClose={closeTab}
          split={split} canSplit={wissenOn() && (!!active || split)} onSplit={toggleSplit} dock={dock} onDock={() => setDock(!dock)}
          sidebar={sidebarOpen} onSidebar={() => setSidebarOpen(!sidebarOpen)} layout={layout} onLayout={setLayout} onMenu={onBarMenu} />

        <div className={`workbench${split ? " split" : ""}`}>
        <div className="workbench-pane" hidden={leftPage === null}>
        {leftPage === "uebersicht" && <Dashboard projects={dashProjects} visible={page === "uebersicht"} night={resolved === "dark"} onAnswer={(id, text) => { const it = inbox.find((x) => x.id === id); if (it) answerInbox(it, text); }}
          onOpen={(id) => openFromDash(id)} onOpenAgent={(id, agent) => openFromDash(id, (h) => (agent ? h?.openChat(agent) : h?.showGeneral()))} onInbox={() => setPage("posteingang")}
          onManager={(id) => { openFromDash(id); setSideView("team"); setSidebarOpen(true); setTimeout(() => document.getElementById("manager-select")?.focus(), 50); }}
          onNew={() => void pickFolder(true)} onFolder={() => void pickFolder(false)} onClone={() => setCloneOpen(true)} />}
        {leftPage === "posteingang" && <InboxView items={inbox} managerName={managerName} onAnswer={answerInbox} onDecide={decideInbox} onOpen={openInboxItem} />}
        {leftPage === "agenten" && <AgentsView version={profilesVersion} onNew={() => setWizard({})} onEdit={(p) => setWizard({ edit: p })} onChange={setProfiles} />}

        {leftPage === "project" && !active && (
          <div className="start">
            <LogoMark size={56} />
            <h1>Woran arbeitest du heute?</h1>
            {pendingAgent && <p className="muted start-note">Wähl ein Projekt, dann öffnet sich der Chat mit «{chatName(pendingAgent)}».</p>}
            <div className="start-cards">
              <button className="start-card" onClick={() => void pickFolder(true)}>
                <SparkArt /><b>Neues Projekt</b><span className="muted">Sofort loslegen: erst planen, dann baut dein Agent. Wo es gespeichert wird, wählst du später.</span>
              </button>
              <button className="start-card start-card-folder" onMouseEnter={() => setFolderHover(true)} onMouseLeave={() => { setFolderHover(false); setFolderOpen(false); }} onFocus={() => setFolderHover(true)} onBlur={() => setFolderHover(false)} onClick={() => { setFolderOpen(true); setTimeout(() => { void pickFolder(false); setFolderOpen(false); }, 420); }}>
                <RareFolder scale={0.22} hovered={folderHover} open={folderOpen} /><b>Lokaler Ordner</b><span className="muted">Einen Ordner auf deinem Rechner öffnen und direkt weiterarbeiten.</span>
              </button>
              <button className="start-card" onClick={() => setCloneOpen(true)}>
                <GithubArt /><b>Von GitHub</b><span className="muted">Eins deiner Repos klonen und gleich damit arbeiten.</span>
              </button>
            </div>
          </div>
        )}

        {projects.map((p) => (
          <ProjectView key={p.id} ref={(h) => { handles.current[p.id] = h; }}
            root={p.root} active={p.id === activeId && leftPage === "project"} initialAgent={p.initialAgent} dock={dock}
            profiles={profiles} profilesVersion={profilesVersion} team={teams[p.root] ?? []} manager={managerFor(p.root)} onJoinTeam={(ids) => setTeams((t) => { let list = t[p.root] ?? []; for (const id of ids) list = addToTeam(p.root, id); return { ...t, [p.root]: list }; })} theme={resolved} usage={usage}
            onSnapshot={(s) => setSnaps((m) => ({ ...m, [p.id]: s }))}
            onMenu={(x, y, id) => setMenu({ x, y, id })} onClose={() => closeProject(p.id)} onNewProject={() => void newProject()}
            onMoved={(r) => moved(p.id, r)} onError={setError} onOpenSettings={openSettings} />
        ))}
        </div>
        {/* Wissen bleibt geladen, wenn man kurz wegwechselt (Seite, Suche, offene Ordner) */}
        {wissenSeen && (
          <div className="wissen-wrap" hidden={!wissenShown} ref={wissenRef} style={split && wissenW ? { flex: `0 0 ${wissenW}px` } : undefined}>
            {split && <Resizer label="Breite des Wissens" min={320} max={Math.max(360, (mainRef.current?.getBoundingClientRect().width ?? 1200) - 320)} invert style={{ left: -4 }}
              get={() => wissenRef.current?.getBoundingClientRect().width ?? 500} set={setWissenW} onReset={() => setWissenW(null)} />}
            <WissenView visible={wissenShown} />
          </div>
        )}
        </div>
      </main>

      {layout.sbShow && <StatusBar layout={layout} onLayout={setLayout} onMenu={onBarMenu} project={leftPage === "project" ? snap?.name : undefined} branch={snap?.branch} changed={snap?.changed} approvals={waiting.length} working={working}
        online={snap?.remote.filter((r) => r.online).length ?? 0} dark={resolved === "dark"}
        abo={<LimitsMini compact onOpen={() => openSettings("abo")} />} update={<UpdateButton compact connected={lenzo} />}
        onBranch={() => { setPage("project"); handle()?.setTab("git"); }} onApprovals={() => waiting[0] && openApproval(waiting[0])}
        onLive={() => handle()?.openChanges()} onPalette={() => setPaletteOpen(true)} onTheme={flipTheme} />}
      {paletteOpen && <CommandPalette commands={commands()} onClose={() => setPaletteOpen(false)} />}

      {settingsOpen && (
        <div className="agent-layer open settings-layer">
          <div className="agent-backdrop" onClick={() => setSettingsOpen(false)} />
          <section className="agent-window settings-window" role="dialog" aria-modal="true" aria-label="Einstellungen">
            <button className="icon-btn settings-close" title="Schliessen (Esc)" aria-label="Einstellungen schliessen" onClick={() => setSettingsOpen(false)}><X size={16} /></button>
            <Settings onAccountChange={() => void loadAccount()} look={look} onLook={setLook} usage={usage} onUsage={changeUsage}
              onWelcome={() => { setSettingsOpen(false); setSetup(true); }} />
          </section>
        </div>
      )}
      {cloneOpen && <CloneDialog onClose={() => setCloneOpen(false)} onCloned={(path) => { setCloneOpen(false); void openPath(path, false); }} />}
      {wizard && (
        <TeammateWizard welcome={wizard.welcome} personal={wizard.personal} edit={wizard.edit}
          onClose={() => { if (wizard.welcome) setOnboarded(); setWizard(null); }}
          onDone={(p) => {
            if (wizard.welcome) setOnboarded();
            setProfiles(loadProfiles());
            setProfilesVersion((v) => v + 1);
            setWizard(null);
            if (!wizard.edit) pickAgent(p.id);
          }} />
      )}
      {setup && (
        <Onboarding look={look} onLook={setLook} onFinish={(r) => {
          setOnboarded();
          setSetup(false);
          setUsage(r.usage);
          setProfiles(loadProfiles());
          setProfilesVersion((v) => v + 1);
        }} />
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={agentMenu(menu.id)} onClose={() => setMenu(null)} />}
      {barMenu && <ContextMenu x={barMenu.x} y={barMenu.y} items={barMenu.items} onClose={() => setBarMenu(null)} />}
    </div>
  );
}

/** Kleiner Punkt mit dem Zustand eines Agenten: pulsiert beim Arbeiten */
function StatusMark({ st }: { st: ChatStatus }) {
  return <span className={`status-mark st-${st}`} title={STATUS_LABEL[st]} aria-label={STATUS_LABEL[st]} />;
}
