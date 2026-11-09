import { Component, lazy, StrictMode, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@fontsource/instrument-serif/400-italic.css";
import "./tokens.css";
import "./styles.css";
import { CLOUD, DataContext, isActive, useAppData, useRoute } from "./api";
import { Empty, Icon, showLoading, Skeletons, ToastProvider } from "./ui";
import { Overview } from "./pages/Overview";
import { Runs } from "./pages/Runs";
import { RunDetail } from "./pages/RunDetail";
import { Jobs } from "./pages/Jobs";
import { Repos } from "./pages/Repos";
import { Agents } from "./pages/Agents";
import { SettingsPage } from "./pages/Settings";
import { NewRunDialog } from "./pages/NewRun";
import { NewTaskDialog } from "./pages/NewTask";
import { Legal, type LegalPage } from "./legal/Legal";
import { CreditsBadge } from "./ai";
import { rememberTheme, revealTheme } from "./theme";
import { LogoMark } from "./landing/art";
import { readDraft } from "./draft";
import { Usage } from "./pages/Usage";
import { BuilderList, BuilderProject } from "./pages/Builder";
import { Skills } from "./pages/Skills";
import { useMe } from "./me";
import { Loader } from "./Loader";
import { addDict, setLang, t } from "./i18n";
import { en } from "./locales/en";
import { landingEn } from "./locales/landing-en";
import { builderEn } from "./locales/builder-en";
import { fr } from "./locales/fr";
import { it } from "./locales/it";
import { Login } from "./pages/Login";
import { api } from "./api";
import type { Settings } from "./api";

/** Impressum und Datenschutz sind eigene Seiten neben Startseite und Dashboard */
const LEGAL_PAGE = ({ "/impressum": "impressum", "/datenschutz": "datenschutz", "/nutzungsbedingungen": "nutzungsbedingungen" } as Record<string, LegalPage>)[window.location.pathname.replace(/\/$/, "")];

addDict("en", { ...landingEn, ...builderEn, ...en });
addDict("fr", fr);
addDict("it", it);

// Vier Bereiche in der Leiste, die übrigen Seiten sind Reiter darin (SubNav)
const GROUP: Record<string, string> = {
  builder: "build", upgrades: "upgrades", runs: "upgrades", jobs: "upgrades", repos: "upgrades",
  skills: "skills", settings: "settings", agents: "settings", usage: "settings",
};
const TITLES: Record<string, string> = {
  "": "Übersicht", upgrades: "Übersicht", runs: "Läufe", jobs: "Jobs & Zeitplan", repos: "Repos",
  skills: "Skills", settings: "Allgemein", agents: "Agents", usage: "Nutzung", builder: "Bauen",
};

/** Reiter oben in «Upgrades» und «Einstellungen» */
function SubNav({ tabs, current }: { tabs: [string, string][]; current: string }) {
  return (
    <nav className="subnav" aria-label={t("Bereich")}>
      {tabs.map(([path, label]) => (
        <a key={path} href={`#/${path}`} className={current === path ? "active" : ""} aria-current={current === path ? "page" : undefined}>{t(label)}</a>
      ))}
    </nav>
  );
}

/** Setzt Farbschema und Dichte auf <html>. «System» folgt der Einstellung des Betriebssystems. */
function useAppearance({ theme, density }: Settings) {
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const fn = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", fn);
    return () => mq.removeEventListener("change", fn);
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme === "system" ? (systemDark ? "dark" : "light") : theme;
    // Startseite und Anmeldung übernehmen dieselbe Wahl
    rememberTheme(theme);
    root.dataset.density = density;
  }, [theme, density, systemDark]);
}

function App() {
  const data = useAppData();
  const route = useRoute();
  useAppearance(data.settings);
  // Sprache vor dem Rendern setzen: t() liest sie global
  setLang(data.settings.language);
  const [section, id, sub] = route;
  const active = data.runs.filter(isActive).length;
  const [newRun, setNewRun] = useState(false);
  // Auftrag von der Startseite: nach der Anmeldung sofort im Dialog
  const [newTask, setNewTask] = useState<string | null>(null);
  // Einmal nach dem Laden, und noch einmal, sobald das erste Repo da ist. Nicht bei jedem
  // Seitenwechsel, sonst ginge der Dialog auf der Repos-Seite immer wieder auf.
  const draftShownAt = useRef<number | null>(null);
  // Builder vorerst nur für den Admin (docs/chat-builder-plan.md)
  const me = useMe();
  const showBuilder = CLOUD && !!me?.admin;
  useEffect(() => {
    if (!CLOUD || !data.loaded || !me || me.admin) return;
    const draft = readDraft();
    const repos = data.repos.length;
    const first = draftShownAt.current === null;
    const firstRepo = draftShownAt.current === 0 && repos > 0;
    if ((draft || (first && section === "auftrag")) && (first || firstRepo)) {
      draftShownAt.current = repos;
      setNewTask(draft ?? "");
    }
  }, [data.loaded, data.repos.length, me]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = section ?? "";
  const runPkg = section === "runs" && id ? data.runs.find((r) => r.id === id)?.pkg ?? id : null;

  let page;
  if (section === "runs" && id) page = <RunDetail id={id} tab={sub} />;
  else if (section === "runs") page = <Runs />;
  else if (section === "jobs") page = <Jobs />;
  else if (section === "repos") page = <Repos />;
  else if (section === "agents") page = <Agents />;
  else if (section === "settings") page = <SettingsPage />;
  else if (section === "usage") page = <Usage />;
  else if (section === "builder" && id) page = <BuilderProject id={id} />;
  else if (section === "builder") page = <BuilderList />;
  else if (section === "upgrades") page = <Overview />;
  else if (section === "skills") page = <Skills />;
  else if (section && section !== "auftrag") page = (
    <div className="card"><Empty title={t("Diese Seite gibt es im Dashboard nicht")}
      action={<a className="btn primary" href="#/">{t("Zur Übersicht")}</a>}>{t("Vielleicht ist der Link alt. Links in der Navigation findest du alle Bereiche.")}</Empty></div>
  );
  // Startseite: für den Admin «Was willst du bauen?», sonst die Übersicht der Upgrades
  else if (CLOUD && !me) page = <Skeletons head />;
  else page = showBuilder ? <BuilderList /> : <Overview />;

  // Ohne Builder ist die Startseite die Upgrade-Übersicht
  const group = GROUP[current] ?? (showBuilder ? "build" : "upgrades");
  const overview = showBuilder ? "upgrades" : "";
  const rail: [string, string, string, string][] = [
    ...(showBuilder ? [["build", "", "Bauen", "spark"] as [string, string, string, string]] : []),
    ["upgrades", overview, "Upgrades", "runs"],
    ...(showBuilder ? [["skills", "skills", "Skills", "agents"] as [string, string, string, string]] : []),
    ["settings", "settings", "Einstellungen", "settings"],
  ];
  const tabs: [string, string][] | null = group === "upgrades" ? [[overview, "Übersicht"], ["runs", "Läufe"], ["jobs", "Jobs & Zeitplan"], ["repos", "Repos"]]
    : group === "settings" ? [["settings", "Allgemein"], ["agents", "Agents"], ["usage", "Nutzung"]] : null;
  // Im Projekt zählt jeder Pixel für Chat und Vorschau: keine Kopfzeile
  const flush = section === "builder" && !!id;
  const dark = document.documentElement.dataset.theme === "dark";

  return (
    <DataContext.Provider value={data}>
      <div className="app">
        <nav className="rail" aria-label={t("Hauptnavigation")}>
          {/* In der Cloud führt das Logo zurück zur Startseite, lokal gibt es keine */}
          <a className="rail-logo" href={CLOUD ? "/" : "#/"} aria-label={CLOUD ? t("Zur Startseite") : t("Übersicht")}><LogoMark size={26} /></a>
          {rail.map(([key, path, label, icon]) => (
            <a key={key} href={`#/${path}`} className={`rail-item ${group === key ? "active" : ""}`} aria-current={group === key ? "page" : undefined} data-label={t(label)}>
              <Icon name={icon} size={19} /><span className="rail-label">{t(label)}</span>
              {key === "upgrades" && active > 0 && <span className="count" aria-label={`${active} aktiv`}>{active}</span>}
            </a>
          ))}
          <div className="rail-foot">
            <button className="rail-item" onClick={(e) => revealTheme(dark ? "light" : "dark", () => data.saveSettings({ theme: dark ? "light" : "dark" }), e)} data-label={t("Hell oder dunkel")} aria-label={t("Hell oder dunkel")}>
              <Icon name={dark ? "sun" : "moon"} size={18} />
            </button>
            {CLOUD && <Suspense fallback={null}><CloudUser /></Suspense>}
          </div>
        </nav>
        <div className="content">
          {!flush && (
            <header className="topbar">
              {/* Nur auf dem Handy: dort sitzt das Logo in der Kopfzeile, die Leiste ist unten */}
              <a className="topbar-logo" href={CLOUD ? "/" : "#/"}><LogoMark size={24} /><span>Lenzo</span></a>
              <span className="topbar-title">
                {runPkg ? <><a href="#/runs">{t("Läufe")}</a><span className="sep">/</span>{runPkg}</> : group === "build" ? "" : t(TITLES[current] ?? "Übersicht")}
              </span>
              <div className="actions">
                {!data.connected && <span className="conn-lost small">{t("Verbindung zum Server unterbrochen")}</span>}
                {data.settings.schedulerPaused && <a href="#/settings" className="paused-note small">{t("Zeitplan pausiert")}</a>}
                {CLOUD && <CreditsBadge />}
                {group === "upgrades" && CLOUD && <button className="btn" aria-label={t("Neuer Auftrag")} onClick={() => setNewTask("")}><Icon name="plus" /> <span className="btn-label">{t("Neuer Auftrag")}</span></button>}
                {group === "upgrades" && <button className="btn primary" aria-label={t("Neuer Lauf")} onClick={() => setNewRun(true)}><Icon name="play" /> <span className="btn-label">{t("Neuer Lauf")}</span></button>}
                {CLOUD && <span className="topbar-user"><Suspense fallback={null}><CloudUser /></Suspense></span>}
              </div>
            </header>
          )}
          <main className={`main ${flush ? "main--flush" : ""}`}>
            {tabs && !runPkg && <SubNav tabs={tabs} current={current} />}
            {data.loaded ? page : data.loadError ? (
            <div className="error-box stack" role="alert" style={{ gap: 8 }}>
              <strong>{t("Das hat nicht geklappt")}</strong><span>{data.loadError}</span>
              <button className="btn" style={{ alignSelf: "flex-start" }} onClick={(e) => void showLoading(e.currentTarget, data.reload())}>{t("Erneut versuchen")}</button>
            </div>
          ) : <Skeletons head label={t("Lade deine Projekte …")} />}</main>
        </div>
      </div>
      {newRun && <NewRunDialog onClose={() => setNewRun(false)} />}
      {newTask !== null && <NewTaskDialog initialTask={newTask} onClose={() => { setNewTask(null); if (section === "auftrag") window.location.hash = "/"; }} />}
    </DataContext.Provider>
  );
}

const CloudRoot = lazy(() => import("./cloud").then((m) => ({ default: m.CloudRoot })));
const CloudUser = lazy(() => import("./cloud").then((m) => ({ default: m.UserButton })));

/** Prüft zuerst, ob der Server eine Anmeldung verlangt (nur im Fernbetrieb) */
function Root() {
  const [state, setState] = useState<"checking" | "login" | "app">("checking");
  const check = () => api.get<{ authRequired: boolean; authenticated: boolean }>("/api/session")
    .then((s) => setState(s.authenticated ? "app" : "login"), () => setState("login"));
  useEffect(() => {
    void check();
    const onLogout = () => setState("login");
    window.addEventListener("relvo:logout", onLogout);
    return () => window.removeEventListener("relvo:logout", onLogout);
  }, []);
  if (state === "checking") return null;
  if (state === "login") return <Login onDone={() => setState("app")} />;
  return <App />;
}

/** Stürzt die Oberfläche ab, zeigt sie eine verständliche Seite statt eines weissen Bildschirms */
class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err: unknown) { console.error(err); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="crash" role="alert">
        <h1>{t("Hier ist etwas abgestürzt")}</h1>
        <p>{t("Das ist unser Fehler, nicht deiner. Lade die Seite neu. Deine Repos, Läufe und Einstellungen sind gespeichert.")}</p>
        <div className="row" style={{ justifyContent: "center" }}>
          <button className="btn primary" onClick={() => window.location.reload()}>{t("Neu laden")}</button>
          <a className="btn" href="/">{t("Zur Startseite")}</a>
        </div>
        <p className="faint small">{t("Passiert es wieder? Schreib an lenzoupgrade.ai@gmail.com.")}</p>
      </main>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><Crash><ToastProvider>{CLOUD && LEGAL_PAGE ? <Legal page={LEGAL_PAGE} />
    : CLOUD ? <Suspense fallback={<Loader />}><CloudRoot><App /></CloudRoot></Suspense> : <Root />}</ToastProvider></Crash></StrictMode>,
);
