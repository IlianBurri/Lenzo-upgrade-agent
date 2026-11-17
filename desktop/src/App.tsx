// Aufbau wie ein schlichter Agent-Harness: links Projekte, Agenten und das Konto, in der Mitte der Chat.
// Alles, was zu einem Projekt gehört (Plan, Jobs, Code), liegt als Reiter im Projekt.
import { useCallback, useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Bot, ClipboardList, Code2, FileCode2, Folder, FolderOpen, FolderTree, ListChecks, MessageSquare, Plus, RefreshCw, Save, Settings as SettingsIcon, Sparkles, SquareTerminal, X, type LucideIcon } from "lucide-react";
import { fileIcon } from "./fileIcons";
import { Chat } from "./Chat";
import { BauplanForm } from "./BauplanForm";
import { Jobs } from "./Jobs";
import { AgentsView } from "./AgentsView";
import { Settings } from "./Settings";
import { AgentAvatar } from "./AgentAvatar";
import { applyAppearance, loadAppearance, saveAppearance, type Appearance } from "./appearance";
import { loadProfiles, type AgentProfile } from "./agentProfiles";
import { BAUPLAN_PATH, emptyBauplan, isComplete, parse, serialize, type Bauplan } from "./bauplan";
import { Terminal } from "./Terminal";
import { Tree, type Entry } from "./Tree";

interface Tab { path: string; name: string; content: string; dirty: boolean }
interface Recent { path: string; name: string }
type Page = "project" | "agenten" | "einstellungen";
type ProjectTab = "chat" | "plan" | "jobs" | "code";

const PROJECT_TABS: [ProjectTab, string, LucideIcon][] = [["chat", "Chat", MessageSquare], ["plan", "Plan", ClipboardList], ["jobs", "Jobs", ListChecks], ["code", "Code", Code2]];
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
  const [bauplan, setBauplan] = useState<Bauplan | null>(null);
  const [page, setPage] = useState<Page>("project");
  const [projectTab, setProjectTab] = useState<ProjectTab>("chat");
  const [recent, setRecent] = useState<Recent[]>(() => loadRecent());
  const [profiles, setProfiles] = useState<AgentProfile[]>(() => loadProfiles());
  const [activeProfile, setActiveProfile] = useState(() => localStorage.getItem("lenzo.profile") ?? "");
  const [lenzo, setLenzo] = useState<boolean | null>(null);
  // Ein Job oder ein Klick auf einen Agenten schickt etwas an den Chat (n zählt, damit gleiche Werte wieder wirken)
  const [jobRun, setJobRun] = useState<{ text: string; n: number }>({ text: "", n: 0 });
  const [profilePick, setProfilePick] = useState<{ id: string; n: number }>({ id: "", n: 0 });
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
      setRoot(r);
      setPage("project");
      setProjectTab("chat");
      const next = [{ path: r, name: folderName(r) }, ...loadRecent().filter((x) => x.path !== r)].slice(0, 8);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      setRecent(next);
    } catch (e) { fail(e); }
  };

  const pickFolder = async (newProject: boolean) => {
    const dir = await open({ directory: true });
    if (typeof dir === "string") await openPath(dir, newProject);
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

  const pickAgent = (id: string) => {
    setActiveProfile(id);
    setProfilePick((p) => ({ id, n: p.n + 1 }));
    setPage("project");
    setProjectTab("chat");
  };

  const tab = tabs.find((t) => t.path === active);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">Lenzo</div>
        <button className="new-btn" onClick={() => void pickFolder(true)}><Plus size={16} /> Neues Projekt</button>

        <nav className="side-section" aria-label="Projekte">
          <div className="side-title">
            <span><Folder size={13} aria-hidden="true" /> Projekte</span>
            <button className="icon-btn" title="Ordner öffnen" aria-label="Ordner öffnen" onClick={() => void pickFolder(false)}><FolderOpen size={15} /></button>
          </div>
          {recent.length === 0 && <p className="muted side-empty">Noch keine Projekte.</p>}
          {recent.map((r) => (
            <button key={r.path} title={r.path} className={`side-item ${root === r.path && page === "project" ? "on" : ""}`} onClick={() => void openPath(r.path, false)}>
              <Folder size={15} aria-hidden="true" className="side-icon" />{r.name}
            </button>
          ))}
        </nav>

        <nav className="side-section" aria-label="Agenten" onMouseEnter={() => setProfiles(loadProfiles())}>
          <div className="side-title">
            <span><Bot size={13} aria-hidden="true" /> Agenten</span>
            <button className="icon-btn" title="Agenten verwalten" aria-label="Agenten verwalten" onClick={() => setPage("agenten")}><Plus size={15} /></button>
          </div>
          {profiles.length === 0 && <button className="side-item muted" onClick={() => setPage("agenten")}>Agenten auswählen…</button>}
          {profiles.map((p) => (
            <button key={p.id} className={`side-item ${activeProfile === p.id ? "on" : ""}`} disabled={!root || p.provider.endsWith("-api")}
              title={!root ? "Erst ein Projekt öffnen" : p.provider.endsWith("-api") ? "API-Agenten folgen" : `${p.name} im Chat verwenden`} onClick={() => pickAgent(p.id)}>
              <AgentAvatar name={p.name} size={22} />{p.name}
            </button>
          ))}
        </nav>

        <button className={`account ${page === "einstellungen" ? "on" : ""}`} onClick={() => setPage("einstellungen")} title="Konto und Einstellungen">
          <span className="avatar" aria-hidden="true">L</span>
          <span className="account-text"><b>Lenzo-Konto</b><small>{lenzo === null ? "" : lenzo ? "verbunden" : "nicht angemeldet"}</small></span>
          <SettingsIcon size={15} aria-hidden="true" />
        </button>
      </aside>

      <main className="main">
        {error && <div className="error">{error}</div>}

        {page === "agenten" && <AgentsView />}
        {page === "einstellungen" && <Settings onAccountChange={() => void loadAccount()} look={look} onLook={setLook} />}

        {page === "project" && !root && (
          <div className="start">
            <h1>Woran arbeitest du heute?</h1>
            <div className="start-cards">
              <button className="start-card" onClick={() => void pickFolder(true)}>
                <Sparkles size={22} className="start-icon" aria-hidden="true" /><b>Neues Projekt</b><span className="muted">Erst planen: Idee, Kunden, Plattform, Stack. Dann baut dein Agent.</span>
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
              <b title={root}>{folderName(root)}</b>
              <div className="project-tabs" role="tablist">
                {PROJECT_TABS.map(([id, label, Icon]) => (
                  <button key={id} role="tab" aria-selected={projectTab === id} className={projectTab === id ? "on" : ""} onClick={() => setProjectTab(id)}>
                    <Icon size={15} aria-hidden="true" />{label}{id === "plan" && planMissing && <span className="tab-dot" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </header>

            {/* Der Chat bleibt offen, auch wenn ein anderer Reiter aktiv ist: so läuft die Sitzung weiter */}
            <div className="project-body" hidden={projectTab !== "chat"}>
              {planMissing
                ? <BauplanForm initial={bauplan ?? emptyBauplan()} onSave={saveBauplan} />
                : null}
              <div className="chat-wrap" hidden={planMissing}>
                <Chat root={root} onDone={refresh} locked={planMissing} hasBauplan={!!bauplan} runRequest={jobRun} profileRequest={profilePick} />
              </div>
            </div>

            {projectTab === "plan" && (
              <div className="project-body">
                <BauplanForm initial={bauplan ?? emptyBauplan()} onSave={async (bp) => { await saveBauplan(bp); setProjectTab("chat"); }} />
              </div>
            )}

            {projectTab === "jobs" && (
              <div className="project-body">
                <Jobs root={root} locked={planMissing} onRun={(text) => { setJobRun((r) => ({ text, n: r.n + 1 })); setProjectTab("chat"); }} />
              </div>
            )}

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
    </div>
  );
}
