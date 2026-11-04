import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { DataContext, isActive, useAppData, useRoute } from "./api";
import { Icon, ToastProvider } from "./ui";
import { Overview } from "./pages/Overview";
import { Runs } from "./pages/Runs";
import { RunDetail } from "./pages/RunDetail";
import { Jobs } from "./pages/Jobs";
import { Repos } from "./pages/Repos";
import { Agents } from "./pages/Agents";

const NAV = [
  ["", "Übersicht", "home"],
  ["runs", "Läufe", "runs"],
  ["jobs", "Jobs & Zeitplan", "jobs"],
  ["repos", "Repos", "repos"],
  ["agents", "Agents", "agents"],
] as const;

function useTheme() {
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try { return (localStorage.getItem("theme") as "dark" | "light") ?? "dark"; } catch { return "dark"; }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("theme", theme); } catch { /* egal */ }
  }, [theme]);
  return [theme, () => setTheme(theme === "dark" ? "light" : "dark")] as const;
}

function App() {
  const data = useAppData();
  const route = useRoute();
  const [theme, toggleTheme] = useTheme();
  const [section, id] = route;
  const active = data.runs.filter(isActive).length;

  let page;
  if (section === "runs" && id) page = <RunDetail id={id} />;
  else if (section === "runs") page = <Runs />;
  else if (section === "jobs") page = <Jobs />;
  else if (section === "repos") page = <Repos />;
  else if (section === "agents") page = <Agents />;
  else page = <Overview />;

  return (
    <DataContext.Provider value={data}>
      <div className="app">
        <nav className="sidebar" aria-label="Hauptnavigation">
          <div className="brand"><span className="brand-mark"><Icon name="arrow" size={14} /></span><span>upgrade-agent</span></div>
          {NAV.map(([path, label, icon]) => (
            <a key={path} href={`#/${path}`} className={`nav-item ${(section ?? "") === path ? "active" : ""}`}>
              <Icon name={icon} /> {label}
              {path === "runs" && active > 0 && <span className="count">{active}</span>}
            </a>
          ))}
          <div className="sidebar-foot">
            <span className="conn">
              <span className={`dot ${data.connected ? "on" : "off"}`} />
              {data.connected ? "Server verbunden" : "Keine Verbindung"}
            </span>
            <button className="btn ghost sm" onClick={toggleTheme} style={{ alignSelf: "flex-start", marginLeft: -8 }}>
              <Icon name={theme === "dark" ? "sun" : "moon"} /> {theme === "dark" ? "Hell" : "Dunkel"}
            </button>
          </div>
        </nav>
        <main className="main">{data.loaded ? page : <div className="row muted"><span className="spinner" /> Lade …</div>}</main>
      </div>
    </DataContext.Provider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode><ToastProvider><App /></ToastProvider></StrictMode>,
);
