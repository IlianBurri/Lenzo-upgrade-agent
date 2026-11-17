// Aufbau wie ein schlichter Agent-Harness: links Projekte, Agenten und das Konto, in der Mitte der Chat.
// Alles, was zu einem Projekt gehört (Plan, Jobs, Code), liegt als Reiter im Projekt.
import { useCallback, useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import { invoke } from "@tauri-apps/api/core";
import { open, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Browser } from "./Browser";
import { Bot, ClipboardList, Globe, Code2, FileCode2, Folder, FolderOpen, FolderTree, ListChecks, MessageSquare, MessageSquarePlus, Minus, Pencil, ShieldAlert, Star, Plus, RefreshCw, Save, Settings as SettingsIcon, Sparkles, Square, SquareTerminal, Trash2, X, type LucideIcon } from "lucide-react";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { TeammateWizard } from "./TeammateWizard";
import { isOnboarded, setOnboarded } from "./teammate";
import { fileIcon } from "./fileIcons";
import { Chat, STATUS_LABEL, type ChatStatus } from "./Chat";
import { BauplanForm } from "./BauplanForm";
import { Jobs } from "./Jobs";
import { AgentsView } from "./AgentsView";
import { Settings } from "./Settings";
import { AgentAvatar } from "./AgentAvatar";
import { applyAppearance, loadAppearance, saveAppearance, type Appearance } from "./appearance";
import { loadProfiles, saveProfiles, type AgentProfile } from "./agentProfiles";
import { BAUPLAN_PATH, emptyBauplan, isComplete, parse, serialize, type Bauplan } from "./bauplan";
import { Terminal } from "./Terminal";
import { Tree, type Entry } from "./Tree";
import { PlanDoc } from "./PlanDoc";

interface Tab { path: string; name: string; content: string; dirty: boolean }
interface Recent { path: string; name: string; draft?: boolean }
type Page = "project" | "agenten";
type ProjectTab = "chat" | "plan" | "jobs" | "code" | "browser";

const PROJECT_TABS: [ProjectTab, string, LucideIcon][] = [["chat", "Chat", MessageSquare], ["plan", "Plan", ClipboardList], ["jobs", "Jobs", ListChecks], ["code", "Code", Code2], ["browser", "Browser", Globe]];
const RECENT_KEY = "lenzo.recent";
const folderName = (p: string) => p.split(/[\\/]/).pop() || p;

const loadRecent = (): Recent[] => {
  try { const r = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); return Array.isArray(r) ? r : []; }
  catch { return []; }
};

export function App() {
  const [root, setRoot] = useState<string | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [showTerm, setShowTerm] = useState(false);
  // Neues Projekt: Planung ist Pflicht, bevor der Agent arbeitet. Bestehende Repos öffnen ohne Sperre.
  const [isNew, setIsNew] = useState(false);
  // Entwurf: neues Projekt im Datenordner der App, bis du es mit «Speichern unter» ablegst
  const [draft, setDraft] = useState(false);
  // Plan-Reiter: nach dem ersten Ausfüllen das freie Dokument, sonst die Knöpfe. `planFresh` zeigt den Hinweis «Dein Plan steht».
  const [planView, setPlanView] = useState<"doc" | "form">("doc");
  const [planFresh, setPlanFresh] = useState(false);
  const [bauplan, setBauplan] = useState<Bauplan | null>(null);
  const [page, setPage] = useState<Page>("project");
  const [projectTab, setProjectTab] = useState<ProjectTab>("chat");
  const [recent, setRecent] = useState<Recent[]>(() => loadRecent());
  const [profiles, setProfiles] = useState<AgentProfile[]>(() => loadProfiles());
  const [activeProfile, setActiveProfile] = useState(() => localStorage.getItem("lenzo.profile") ?? "");
  const [lenzo, setLenzo] = useState<boolean | null>(null);
  // Jobs laufen im allgemeinen Chat des Projekts
  const [jobRun, setJobRun] = useState<{ text: string; n: number }>({ text: "", n: 0 });
  // Ein Agent hat eine Webseite abgerufen: der Browser-Reiter zeigt sie mit
  const [follow, setFollow] = useState<{ url: string; by: string; n: number }>({ url: "", by: "", n: 0 });
  const [statuses, setStatuses] = useState<Record<string, ChatStatus>>({});
  const setStatus = useCallback((id: string, st: ChatStatus) => setStatuses((m) => (m[id] === st ? m : { ...m, [id]: st })), []);
  // Offene Chats: "" ist der allgemeine Chat im Projekt, sonst die ID eines Agenten.
  // Jeder Agent hat sein eigenes kleines Fenster über Lenzo; `win` ist das gerade sichtbare (null = keins).
  const [chats, setChats] = useState<string[]>([""]);
  const [win, setWin] = useState<string | null>(null);
  const [chatGen, setChatGen] = useState<Record<string, number>>({});
  const [stops, setStops] = useState<Record<string, number>>({});
  const [pendingAgent, setPendingAgent] = useState("");
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);
  const [editReq] = useState<{ id: string; n: number }>({ id: "", n: 0 });
  // Teamkollegen-Assistent: beim ersten Start mit «Wer bist du?», sonst zum Einrichten oder Bearbeiten eines Agenten
  const [wizard, setWizard] = useState<{ welcome?: boolean; personal?: boolean; edit?: AgentProfile } | null>(() => (isOnboarded() ? null : { welcome: true }));
  const [profilesVersion, setProfilesVersion] = useState(0);
  // Einstellungen: eigenes Fenster über Lenzo
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    if (!settingsOpen) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !wizard) setSettingsOpen(false); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [settingsOpen, wizard]);
  // Aussehen: wird gesetzt, gemerkt und bei «Wie das System» an das Betriebssystem angepasst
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
  const tabsRef = useRef<Tab[]>([]);
  tabsRef.current = tabs;

  const fail = (e: unknown) => setError(String(e));
  const loadAccount = () => invoke<boolean>("lenzo_connected").then(setLenzo, () => setLenzo(false));
  useEffect(() => { void loadAccount(); }, []);

  const readBauplan = async (dir: string) => {
    try { return parse(await invoke<string>("read_file", { path: `${dir}/${BAUPLAN_PATH}` })); }
    catch { return null; }
  };

  const openPath = async (dir: string, newProject: boolean) => {
    try {
      const r = await invoke<string>("set_root", { path: dir });
      setTabs([]); setActive(null); setError("");
      setEntries(await invoke<Entry[]>("list_dir", { path: r }));
      if (newProject) localStorage.setItem(`lenzo.new:${r}`, "1");
      setIsNew(newProject || localStorage.getItem(`lenzo.new:${r}`) === "1");
      setBauplan(await readBauplan(r));
      const isDraft = await invoke<boolean>("is_draft", { path: r }).catch(() => false);
      setDraft(isDraft);
      setPlanView("doc");
      setPlanFresh(false);
      setRoot(r);
      setPage("project");
      setProjectTab("chat");
      if (pendingAgent) { openChat(pendingAgent); setPendingAgent(""); }
      const next = [{ path: r, name: isDraft ? "Neues Projekt" : folderName(r), draft: isDraft }, ...loadRecent().filter((x) => x.path !== r)].slice(0, 8);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      setRecent(next);
    } catch (e) { fail(e); }
  };

  // Neues Projekt: sofort loslegen, ohne Ordner zu wählen. Der Ort kommt beim Speichern.
  const newProject = async () => {
    try { await openPath(await invoke<string>("create_draft"), true); } catch (e) { fail(e); }
  };
  const pickFolder = async (newProject_: boolean) => {
    if (newProject_) return newProject();
    const dir = await open({ directory: true });
    if (typeof dir === "string") await openPath(dir, false);
  };
  const saveAs = async () => {
    if (!root) return;
    const dest = await saveDialog({ title: "Projekt speichern unter", defaultPath: bauplan?.idee ? bauplan.idee.toLowerCase().replace(/[^a-z0-9äöü]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "mein-projekt" : "mein-projekt" });
    if (!dest) return;
    try {
      const old = root;
      const r = await invoke<string>("save_project_as", { dest });
      if (localStorage.getItem(`lenzo.new:${old}`) === "1") { localStorage.removeItem(`lenzo.new:${old}`); localStorage.setItem(`lenzo.new:${r}`, "1"); }
      const next = [{ path: r, name: folderName(r) }, ...loadRecent().filter((x) => x.path !== old && x.path !== r)].slice(0, 8);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      setRecent(next);
      setTabs([]); setActive(null);
      setEntries(await invoke<Entry[]>("list_dir", { path: r }));
      setDraft(false);
      setRoot(r);
    } catch (e) { fail(e); }
  };

  const saveBauplan = async (bp: Bauplan) => {
    if (!root) return;
    await invoke("create_dir", { path: `${root}/.lenzo` });
    await invoke("write_file", { path: `${root}/${BAUPLAN_PATH}`, content: serialize(bp, folderName(root)) });
    setBauplan(bp);
  };

  // Planung fehlt: Der Agent bleibt gesperrt, bis die Pflichtfelder ausgefüllt sind
  const planMissing = isNew && !(bauplan && isComplete(bauplan));

  const openFile = async (e: Entry) => {
    setActive(e.path);
    if (tabsRef.current.some((t) => t.path === e.path)) return;
    try {
      const content = await invoke<string>("read_file", { path: e.path });
      setTabs((p) => [...p, { path: e.path, name: e.name, content, dirty: false }]);
      setError("");
    } catch (err) { fail(err); setActive(null); }
  };

  const save = async (path: string) => {
    const t = tabsRef.current.find((x) => x.path === path);
    if (!t) return;
    try {
      await invoke("write_file", { path, content: t.content });
      setTabs((p) => p.map((x) => (x.path === path ? { ...x, dirty: false } : x)));
    } catch (err) { fail(err); }
  };

  const close = (path: string) => {
    setTabs((p) => p.filter((t) => t.path !== path));
    if (active === path) setActive(tabsRef.current.find((t) => t.path !== path)?.path ?? null);
  };

  // Nach einer Antwort des Agenten: unveränderte Tabs neu lesen und den Dateibaum auffrischen.
  const refresh = useCallback(async () => {
    for (const t of tabsRef.current.filter((x) => !x.dirty)) {
      try {
        const content = await invoke<string>("read_file", { path: t.path });
        setTabs((p) => p.map((x) => (x.path === t.path && !x.dirty ? { ...x, content } : x)));
      } catch { /* Datei gelöscht oder nicht mehr lesbar, Tab bleibt */ }
    }
    if (root) setEntries(await invoke<Entry[]>("list_dir", { path: root }));
  }, [root]);

  const openChat = (id: string) => {
    setChats((c) => (c.includes(id) ? c : [...c, id]));
    setActiveProfile(id);
    setWin(id);
  };
  const showGeneral = () => { setWin(null); setPage("project"); setProjectTab("chat"); };
  // Ohne Projekt: erst einen Ordner wählen, danach öffnet sich der Chat des Agenten
  const pickAgent = (id: string) => {
    if (root) openChat(id);
    else { setPendingAgent(id); setPage("project"); }
  };
  const closeChat = (id: string) => {
    setChats((c) => c.filter((x) => x !== id));
    setStatuses((m) => { const { [id]: _, ...rest } = m; return rest; });
    if (activeProfile === id) setActiveProfile("");
    setWin((w) => (w === id ? null : w));
  };
  const removeAgent = (id: string) => {
    const p = profiles.find((x) => x.id === id);
    if (!p || !confirm(`«${p.name}» entfernen? Der Chat des Agenten wird beendet.`)) return;
    closeChat(id);
    const next = loadProfiles().filter((x) => x.id !== id);
    saveProfiles(next);
    setProfiles(next);
  };
  const agentMenu = (id: string): MenuItem[] => {
    const isOpen = chats.includes(id);
    return [
      { label: "Chat öffnen", icon: MessageSquare, onClick: () => pickAgent(id) },
      { label: "Neuer Chat", icon: MessageSquarePlus, disabled: !root, onClick: () => { setChatGen((g) => ({ ...g, [id]: (g[id] ?? 0) + 1 })); openChat(id); } },
      { label: "Stoppen", icon: Square, disabled: !isOpen, onClick: () => setStops((s) => ({ ...s, [id]: (s[id] ?? 0) + 1 })) },
      { label: "Chat beenden", icon: X, disabled: !isOpen, onClick: () => closeChat(id) },
      "sep",
      ...(profiles.find((p) => p.id === id)?.personal ? [] : [{ label: "Zu deinem Buddy machen", icon: Star, onClick: () => makePersonal(id) }]),
      { label: "Bearbeiten", icon: Pencil, onClick: () => { const p = loadProfiles().find((x) => x.id === id); if (p) setWizard({ edit: p }); } },
      { label: "Entfernen", icon: Trash2, danger: true, onClick: () => removeAgent(id) },
    ];
  };
  const chatName = (id: string) => (id ? profiles.find((p) => p.id === id)?.name ?? "Agent" : "Allgemein");
  const agentChats = chats.filter(Boolean);
  // Dein Buddy steht oben für sich, das übrige Team darunter
  const personal = profiles.find((p) => p.personal);
  const team = profiles.filter((p) => !p.personal);
  const makePersonal = (id: string) => {
    const next = loadProfiles().map((p) => ({ ...p, personal: p.id === id ? true : undefined }));
    saveProfiles(next);
    setProfiles(next);
  };
  // Chats, in denen eine Freigabe auf dich wartet
  const waiting = chats.filter((id) => statuses[id] === "freigabe");

  // Esc legt das Agenten-Fenster weg, der Agent arbeitet weiter
  useEffect(() => {
    if (!win) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !menu) setWin(null); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [win, menu]);

  const tab = tabs.find((t) => t.path === active);

  // Strg+N neues Projekt, Strg+O Projekt öffnen. Im Terminal nicht: dort gehören die Tasten der Shell.
  const pickRef = useRef(pickFolder);
  pickRef.current = pickFolder;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if ((document.activeElement as HTMLElement | null)?.closest(".xterm")) return;
      const k = e.key.toLowerCase();
      if (k !== "n" && k !== "o") return;
      e.preventDefault();
      void pickRef.current(k === "n");
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Lenzo</div>
        <div className="new-actions">
          <button className="new-btn" onClick={() => void pickFolder(true)} title="Neues Projekt (Strg+N)"><Sparkles size={16} aria-hidden="true" /><span>Neues Projekt</span><kbd>Strg N</kbd></button>
          <button className="open-btn" onClick={() => void pickFolder(false)} title="Bestehendes Projekt öffnen (Strg+O)"><FolderOpen size={16} aria-hidden="true" /><span>Projekt öffnen</span><kbd>Strg O</kbd></button>
        </div>

        <nav className="side-section" aria-label="Projekte">
          <div className="side-title">
            <span><Folder size={13} aria-hidden="true" /> Projekte</span>
            <button className="icon-btn" title="Ordner öffnen" aria-label="Ordner öffnen" onClick={() => void pickFolder(false)}><FolderOpen size={15} /></button>
          </div>
          {recent.length === 0 && <p className="muted side-empty">Noch keine Projekte.</p>}
          {recent.map((r) => (
            <button key={r.path} title={r.path} className={`side-item ${root === r.path && page === "project" ? "on" : ""}`} onClick={() => void openPath(r.path, false)}>
              <Folder size={15} aria-hidden="true" className="side-icon" /><span className="side-label">{r.name}</span>{r.draft && <span className="draft-badge small">Entwurf</span>}
            </button>
          ))}
        </nav>

        <section className="personal" aria-label="Dein Buddy">
          {personal ? (
            <button className={`personal-card ${win === personal.id ? "on" : ""}`} disabled={personal.provider.endsWith("-api")} onClick={() => pickAgent(personal.id)}
              onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, id: personal.id }); }} title={`Mit ${personal.name} sprechen · Rechtsklick für mehr`}>
              <AgentAvatar name={personal.name} size={38} />
              <span className="personal-text"><small>Dein Buddy</small><b>{personal.name}</b></span>
              {chats.includes(personal.id) && <StatusMark st={statuses[personal.id] ?? "bereit"} />}
            </button>
          ) : (
            <button className="personal-card empty" onClick={() => setWizard({ personal: true })}>
              <span className="personal-plus"><Plus size={18} aria-hidden="true" /></span>
              <span className="personal-text"><small>Dein Buddy</small><b>Jetzt einrichten</b></span>
            </button>
          )}
        </section>

        {waiting.length > 0 && (
          <nav className="side-section approvals-box" aria-label="Freigaben">
            <div className="side-title"><span><ShieldAlert size={13} aria-hidden="true" /> Freigaben</span><span className="badge">{waiting.length}</span></div>
            {waiting.map((id) => (
              <button key={id || "allgemein"} className="side-item" onClick={() => (id ? setWin(id) : showGeneral())} title="Öffnen und entscheiden">
                {id ? <AgentAvatar name={chatName(id)} size={20} /> : <MessageSquare size={15} aria-hidden="true" className="side-icon" />}
                <span className="side-label">{chatName(id)} wartet auf dich</span>
              </button>
            ))}
          </nav>
        )}

        <nav className="side-section" aria-label="Chats">
          <div className="side-title"><span><MessageSquare size={13} aria-hidden="true" /> Chats</span></div>
          <button className={`side-item ${!win && page === "project" && projectTab === "chat" && root ? "on" : ""}`} disabled={!root} title={root ? "Chat im Projekt" : "Erst ein Projekt öffnen"} onClick={showGeneral}>
            <MessageSquare size={15} aria-hidden="true" className="side-icon" /><span className="side-label">Allgemein</span>
            {root && <StatusMark st={statuses[""] ?? "bereit"} />}
          </button>
          {agentChats.map((id) => (
            <div key={id} className={`side-item side-chat ${win === id ? "on" : ""}`} role="button" tabIndex={0} title={`Fenster von ${chatName(id)} öffnen`}
              onClick={() => setWin(id)} onKeyDown={(e) => { if (e.key === "Enter") setWin(id); }}
              onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, id }); }}>
              <AgentAvatar name={chatName(id)} size={20} /><span className="side-label">{chatName(id)}</span>
              <StatusMark st={statuses[id] ?? "bereit"} />
              <button className="side-x" aria-label={`Chat mit ${chatName(id)} beenden`} title="Chat beenden" onClick={(e) => { e.stopPropagation(); closeChat(id); }}><X size={12} aria-hidden="true" /></button>
            </div>
          ))}
        </nav>

        <nav className="side-section" aria-label="Agenten" onMouseEnter={() => setProfiles(loadProfiles())}>
          <div className="side-title">
            <span><Bot size={13} aria-hidden="true" /> Agenten</span>
            <button className="icon-btn" title="Teamkollegen einrichten" aria-label="Teamkollegen einrichten" onClick={() => setWizard({})}><Plus size={15} /></button>
          </div>
          {team.length === 0 && <button className="side-item muted" onClick={() => setWizard({})}><Plus size={15} aria-hidden="true" className="side-icon" />Teamkollegen einrichten</button>}
          {team.map((p) => (
            <button key={p.id} className={`side-item ${win === p.id ? "on" : ""}`} disabled={p.provider.endsWith("-api")}
              title={p.provider.endsWith("-api") ? "API-Agenten folgen" : `Fenster von ${p.name} öffnen · Rechtsklick für mehr`} onClick={() => pickAgent(p.id)}
              onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, id: p.id }); }}>
              <AgentAvatar name={p.name} size={22} /><span className="side-label">{p.name}</span>
            </button>
          ))}
        </nav>

        <button className={`account ${settingsOpen ? "on" : ""}`} onClick={() => setSettingsOpen(true)} title="Konto und Einstellungen">
          <span className="avatar" aria-hidden="true">L</span>
          <span className="account-text"><b>Lenzo-Konto</b><small>{lenzo === null ? "" : lenzo ? "verbunden" : "nicht angemeldet"}</small></span>
          <SettingsIcon size={15} aria-hidden="true" />
        </button>
      </aside>

      <main className="main">
        {error && <div className="error">{error}</div>}

        {page === "agenten" && <AgentsView editRequest={editReq} version={profilesVersion} onNew={() => setWizard({})} onEdit={(p) => setWizard({ edit: p })} onChange={(l) => { setProfiles(l); setChats((c) => c.filter((id) => !id || l.some((p) => p.id === id))); }} />}

        {page === "project" && !root && (
          <div className="start">
            <h1>Woran arbeitest du heute?</h1>
            {pendingAgent && <p className="muted start-note">Wähl ein Projekt, dann öffnet sich der Chat mit «{chatName(pendingAgent)}».</p>}
            <div className="start-cards">
              <button className="start-card" onClick={() => void pickFolder(true)}>
                <Sparkles size={22} className="start-icon" aria-hidden="true" /><b>Neues Projekt</b><span className="muted">Sofort loslegen: erst planen, dann baut dein Agent. Wo es gespeichert wird, wählst du später.</span>
              </button>
              <button className="start-card" onClick={() => void pickFolder(false)}>
                <FolderOpen size={22} className="start-icon" aria-hidden="true" /><b>Repo öffnen</b><span className="muted">An einem bestehenden Projekt direkt weiterarbeiten.</span>
              </button>
            </div>
          </div>
        )}

        {root && (
          <div className="project" hidden={page !== "project"}>
            <header className="project-head">
              <b title={draft ? "Noch nicht gespeichert" : root} className="project-name"><Folder size={15} aria-hidden="true" />{draft ? "Neues Projekt" : folderName(root)}</b>
              {draft && <span className="draft-badge" title="Liegt im Datenordner von Lenzo, bis du es speicherst">Entwurf</span>}
              <div className="project-tabs" role="tablist">
                {PROJECT_TABS.map(([id, label, Icon]) => (
                  <button key={id} role="tab" aria-selected={projectTab === id} className={projectTab === id ? "on" : ""} onClick={() => setProjectTab(id)}>
                    <Icon size={15} aria-hidden="true" />{label}{id === "plan" && planMissing && <span className="tab-dot" aria-hidden="true" />}
                  </button>
                ))}
              </div>
              {draft && <button className="primary-btn with-icon head-save" onClick={() => void saveAs()} title="Ordner wählen, in dem das Projekt liegen soll"><Save size={15} aria-hidden="true" />Speichern unter…</button>}
              <button className={`head-new ${draft ? "" : "push"}`} onClick={() => void newProject()} title="Neues Projekt (Strg+N)"><Plus size={15} aria-hidden="true" />Neues Projekt</button>
            </header>

            {/* Der Chat bleibt offen, auch wenn ein anderer Reiter aktiv ist: so läuft die Sitzung weiter */}
            <div className="project-body" hidden={projectTab !== "chat"}>
              <div key={`${root}:${chatGen[""] ?? 0}`} className="chat-wrap">
                <Chat root={root} onDone={refresh} locked={planMissing} hasBauplan={!!bauplan} runRequest={jobRun}
                  visible={!win && page === "project" && projectTab === "chat"} onStatus={(st) => setStatus("", st)}
                  onBrowse={(url) => setFollow((f) => ({ url, by: "Allgemein", n: f.n + 1 }))} onOpenPlan={() => setProjectTab("plan")} />
              </div>
            </div>

            {projectTab === "plan" && (
              <div className="project-body">
                {bauplan && isComplete(bauplan) && planView === "doc"
                  ? <PlanDoc key={root} root={root} theme={resolved} fresh={planFresh}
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
                <Jobs root={root} locked={planMissing} onRun={(text) => { setJobRun((r) => ({ text, n: r.n + 1 })); setProjectTab("chat"); }} />
              </div>
            )}

            {/* Bleibt geladen, damit der Verlauf beim Reiterwechsel erhalten bleibt */}
            <div className="project-body" hidden={projectTab !== "browser"}>
              <Browser follow={follow} />
            </div>

            {projectTab === "code" && (
              <div className="code">
                <aside className="code-tree">
                  <div className="code-tree-head">
                    <FolderTree size={14} aria-hidden="true" />
                    <span>{root.split(/[\\/]/).filter(Boolean).pop()}</span>
                    <button className="icon-btn" title="Dateibaum neu laden" aria-label="Dateibaum neu laden" onClick={() => void refresh()}><RefreshCw size={13} aria-hidden="true" /></button>
                  </div>
                  <Tree key={root} entries={entries} onOpen={openFile} active={active} />
                </aside>
                <section className="code-main">
                  <div className="tabs">
                    {tabs.map((t) => {
                      const { icon: Icon, color } = fileIcon(t.name);
                      return (
                        <div key={t.path} className={`tab ${t.path === active ? "on" : ""}`} onClick={() => setActive(t.path)} title={t.path}>
                          <Icon size={14} color={color} aria-hidden="true" />
                          {t.name}
                          {t.dirty && (
                            <button className="tab-save" title="Speichern (Strg+S)" aria-label="Speichern" onClick={(e) => { e.stopPropagation(); void save(t.path); }}><Save size={12} aria-hidden="true" /></button>
                          )}
                          <button className="x" title="Schliessen" aria-label={`${t.name} schliessen`} onClick={(e) => { e.stopPropagation(); close(t.path); }}><X size={13} aria-hidden="true" /></button>
                        </div>
                      );
                    })}
                  </div>
                  <div className="editor">
                    {tab ? (
                      <Editor
                        key={tab.path}
                        path={tab.path}
                        theme={resolved === "light" ? "vs" : "vs-dark"}
                        value={tab.content}
                        options={{ minimap: { enabled: false }, fontSize: 13, automaticLayout: true }}
                        onChange={(v) => setTabs((p) => p.map((t) => (t.path === tab.path ? { ...t, content: v ?? "", dirty: true } : t)))}
                        onMount={(ed, m) => ed.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyS, () => save(tab.path))}
                      />
                    ) : (
                      <div className="empty muted code-empty"><FileCode2 size={34} strokeWidth={1.4} aria-hidden="true" /><span>Datei links auswählen</span></div>
                    )}
                  </div>
                  <div className="term-bar">
                    <button className="with-icon" onClick={() => setShowTerm(!showTerm)}><SquareTerminal size={15} aria-hidden="true" />{showTerm ? "Terminal schliessen" : "Terminal öffnen"}</button>
                  </div>
                  {showTerm && <Terminal root={root} />}
                </section>
              </div>
            )}
          </div>
        )}
      </main>
      {/* Agenten-Fenster: klein über Lenzo, dahinter verschwommen. Weggelegte Fenster bleiben geladen und arbeiten weiter. */}
      {root && agentChats.length > 0 && (
        <div className={`agent-layer ${win ? "open" : ""}`} aria-hidden={!win}>
          <div className="agent-backdrop" onClick={() => setWin(null)} />
          {agentChats.map((id) => {
            const st = statuses[id] ?? "bereit";
            return (
              <section key={`${root}:${id}:${chatGen[id] ?? 0}`} className="agent-window" hidden={win !== id} role="dialog" aria-modal="true" aria-label={`Chat mit ${chatName(id)}`}>
                <header className="agent-window-head" onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, id }); }}>
                  <AgentAvatar name={chatName(id)} size={30} />
                  <span className="agent-window-title"><b>{chatName(id)}</b><small><StatusMark st={st} /> {STATUS_LABEL[st]} · {draft ? "Neues Projekt" : folderName(root)}</small></span>
                  <button className="icon-btn" title="Stoppen" aria-label="Stoppen" onClick={() => setStops((m) => ({ ...m, [id]: (m[id] ?? 0) + 1 }))}><Square size={14} aria-hidden="true" /></button>
                  <button className="icon-btn" title="Neuer Chat" aria-label="Neuer Chat" onClick={() => setChatGen((g) => ({ ...g, [id]: (g[id] ?? 0) + 1 }))}><MessageSquarePlus size={15} aria-hidden="true" /></button>
                  <button className="icon-btn" title="Weglegen (Esc), der Agent arbeitet weiter" aria-label="Weglegen" onClick={() => setWin(null)}><Minus size={16} aria-hidden="true" /></button>
                  <button className="icon-btn" title="Chat beenden" aria-label="Chat beenden" onClick={() => closeChat(id)}><X size={16} aria-hidden="true" /></button>
                </header>
                <Chat root={root} onDone={refresh} locked={planMissing} hasBauplan={!!bauplan}
                  visible={win === id} onStatus={(s2) => setStatus(id, s2)}
                  onBrowse={(url) => setFollow((f) => ({ url, by: chatName(id), n: f.n + 1 }))}
                  fixedProfile={id} profilesVersion={profilesVersion} stopRequest={stops[id] ?? 0} onOpenPlan={() => { setWin(null); setPage("project"); setProjectTab("plan"); }} />
              </section>
            );
          })}
        </div>
      )}
      {settingsOpen && (
        <div className="agent-layer open settings-layer">
          <div className="agent-backdrop" onClick={() => setSettingsOpen(false)} />
          <section className="agent-window settings-window" role="dialog" aria-modal="true" aria-label="Einstellungen">
            <button className="icon-btn settings-close" title="Schliessen (Esc)" aria-label="Einstellungen schliessen" onClick={() => setSettingsOpen(false)}><X size={16} /></button>
            <Settings onAccountChange={() => void loadAccount()} look={look} onLook={setLook} onWelcome={() => setWizard({ welcome: true })} />
          </section>
        </div>
      )}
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
      {menu && <ContextMenu x={menu.x} y={menu.y} items={agentMenu(menu.id)} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** Kleiner Punkt mit dem Zustand eines Agenten: pulsiert beim Arbeiten */
function StatusMark({ st }: { st: ChatStatus }) {
  return <span className={`status-mark st-${st}`} title={STATUS_LABEL[st]} aria-label={STATUS_LABEL[st]} />;
}
