import { useCallback, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Chat } from "./Chat";
import { BauplanForm } from "./BauplanForm";
import { Jobs } from "./Jobs";
import { Providers } from "./Providers";
import { AgentsView } from "./AgentsView";
import { Bot, ClipboardList, Files, KeyRound, ListChecks, type LucideIcon } from "lucide-react";

type View = "files" | "plan" | "jobs" | "agenten" | "anbieter";
// Aktivitätsleiste links, wie in VS Code: ein Symbol pro Bereich
const AREAS: [View, string, LucideIcon][] = [
  ["files", "Dateien", Files],
  ["plan", "Plan", ClipboardList],
  ["jobs", "Jobs", ListChecks],
  ["agenten", "Agenten", Bot],
  ["anbieter", "Anbieter", KeyRound],
];
import { BAUPLAN_PATH, emptyBauplan, isComplete, parse, serialize, type Bauplan } from "./bauplan";
import { Terminal } from "./Terminal";
import { Tree, type Entry } from "./Tree";

interface Tab { path: string; name: string; content: string; dirty: boolean }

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
  const [view, setView] = useState<View>("files");
  // Ein Job schickt seinen Auftrag an den Chat (n zählt die Aufträge, damit gleiche Texte wieder laufen)
  const [jobRun, setJobRun] = useState<{ text: string; n: number }>({ text: "", n: 0 });
  const tabsRef = useRef<Tab[]>([]);
  tabsRef.current = tabs;

  const fail = (e: unknown) => setError(String(e));

  const readBauplan = async (dir: string) => {
    try { return parse(await invoke<string>("read_file", { path: `${dir}/${BAUPLAN_PATH}` })); }
    catch { return null; }
  };

  const openFolder = async (newProject: boolean) => {
    const dir = await open({ directory: true });
    if (typeof dir !== "string") return;
    try {
      const r = await invoke<string>("set_root", { path: dir });
      setTabs([]); setActive(null); setError("");
      setEntries(await invoke<Entry[]>("list_dir", { path: r }));
      const saved = localStorage.getItem(`lenzo.new:${r}`) === "1";
      const isNewProject = newProject || saved;
      if (newProject) localStorage.setItem(`lenzo.new:${r}`, "1");
      setIsNew(isNewProject);
      setBauplan(await readBauplan(r));
      setRoot(r);
    } catch (e) { fail(e); }
  };

  const saveBauplan = async (bp: Bauplan) => {
    if (!root) return;
    const name = root.split(/[\\/]/).pop() ?? "Mein Projekt";
    await invoke("create_dir", { path: `${root}/.lenzo` });
    await invoke("write_file", { path: `${root}/${BAUPLAN_PATH}`, content: serialize(bp, name) });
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

  // Nach einer Claude-Antwort: unveränderte Tabs neu lesen und den Dateibaum auffrischen.
  const refresh = useCallback(async () => {
    for (const t of tabsRef.current.filter((x) => !x.dirty)) {
      try {
        const content = await invoke<string>("read_file", { path: t.path });
        setTabs((p) => p.map((x) => (x.path === t.path && !x.dirty ? { ...x, content } : x)));
      } catch { /* Datei gelöscht oder nicht mehr lesbar, Tab bleibt */ }
    }
    if (root) setEntries(await invoke<Entry[]>("list_dir", { path: root }));
  }, [root]);

  const tab = tabs.find((t) => t.path === active);

  if (!root) {
    return (
      <div className="welcome">
        <h1>Lenzo</h1>
        <p className="muted">Starte ein neues Projekt mit Planung, oder öffne ein bestehendes Repo und arbeite direkt weiter.</p>
        <div className="welcome-actions">
          <button onClick={() => openFolder(true)}>Neues Projekt</button>
          <button onClick={() => openFolder(false)}>Bestehendes Repo öffnen</button>
        </div>
        {error && <p className="error">{error}</p>}
      </div>
    );
  }

  return (
    <div className={`app ${view === "files" ? "" : "no-side"}`}>
      <nav className="activity" aria-label="Bereiche">
        {AREAS.map(([id, label, Icon]) => (
          <button key={id} className={view === id ? "on" : ""} title={label} aria-label={label} aria-current={view === id ? "page" : undefined} onClick={() => setView(id)}>
            <Icon size={18} strokeWidth={1.8} />
            {id === "plan" && planMissing && <span className="activity-dot" aria-hidden="true" />}
          </button>
        ))}
      </nav>
      {view === "files" && (
      <aside className="side">
        <div className="side-head" title={root}>
          <span>{root.split(/[\\/]/).pop()}</span>
          <button onClick={() => openFolder(false)}>Ordner…</button>
        </div>
        <Tree key={root} entries={entries} onOpen={openFile} />
      </aside>
      )}
      <main className="center">
        <div className="tabs">
          {tabs.map((t) => (
            <div key={t.path} className={`tab ${t.path === active ? "on" : ""}`} onClick={() => setActive(t.path)}>
              {t.name}{t.dirty ? " ●" : ""}
              <span className="x" onClick={(e) => { e.stopPropagation(); close(t.path); }}>×</span>
            </div>
          ))}
        </div>
        {error && <div className="error">{error}</div>}
        {view === "plan" ? (
          <BauplanForm initial={bauplan ?? emptyBauplan()} onSave={async (bp) => { await saveBauplan(bp); setView("files"); }} />
        ) : view === "agenten" ? (
          <AgentsView />
        ) : view === "anbieter" ? (
          <Providers />
        ) : view === "jobs" ? (
          <Jobs root={root} locked={planMissing} onRun={(text) => setJobRun((r) => ({ text, n: r.n + 1 }))} />
        ) : planMissing ? (
          <BauplanForm initial={bauplan ?? emptyBauplan()} onSave={saveBauplan} />
        ) : (
        <div className="editor">
          {tab ? (
            <Editor
              key={tab.path}
              path={tab.path}
              theme="vs-dark"
              value={tab.content}
              options={{ minimap: { enabled: false }, fontSize: 13, automaticLayout: true }}
              onChange={(v) => setTabs((p) => p.map((t) => (t.path === tab.path ? { ...t, content: v ?? "", dirty: true } : t)))}
              onMount={(ed, m) => ed.addCommand(m.KeyMod.CtrlCmd | m.KeyCode.KeyS, () => save(tab.path))}
            />
          ) : (
            <div className="empty muted">Datei links auswählen</div>
          )}
        </div>
        )}
        <div className="term-bar">
          <button onClick={() => setShowTerm(!showTerm)}>{showTerm ? "Terminal schliessen" : "Terminal öffnen"}</button>
        </div>
        {showTerm && <Terminal root={root} />}
      </main>
      <Chat root={root} onDone={refresh} locked={planMissing} hasBauplan={!!bauplan} runRequest={jobRun} />
    </div>
  );
}
