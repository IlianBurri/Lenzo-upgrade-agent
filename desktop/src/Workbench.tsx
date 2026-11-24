// Rahmen wie in einer IDE (VS Code, Cursor, IntelliJ), gestaltet wie eine Mac-App: ganz links die Aktivitätsleiste,
// oben die Reiter der offenen Projekte, unten die Statusleiste. Alles Weitere bleibt in App und ProjectView.
import { BookOpen, Bot, Columns2, Command as CommandIcon, Folder, GitBranch, Loader2, Moon, PanelLeft, PanelRight, Settings as SettingsIcon, ShieldAlert, Sun, Users, X } from "lucide-react";
import { LogoMark } from "./LogoMark";

export type Activity = "projekte" | "wissen" | "agenten";

export function ActivityBar({ current, sidebar, onPick, onPalette, onSettings, connected, showWissen }: {
  current: Activity; sidebar: boolean; onPick: (a: Activity) => void; onPalette: () => void; onSettings: () => void; connected: boolean | null; showWissen: boolean;
}) {
  const item = (id: Activity, label: string, Icon: typeof Folder, hint: string) => (
    <button className={`activity-item${current === id ? " on" : ""}${id === "projekte" && !sidebar ? " closed" : ""}`} aria-pressed={current === id} title={hint} aria-label={label} onClick={() => onPick(id)}>
      <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
    </button>
  );
  return (
    <nav className="activity" aria-label="Bereiche">
      <span className="activity-logo" aria-hidden="true"><LogoMark size={22} /></span>
      {item("projekte", "Projekte", Folder, "Projekte, Chats und Team (Strg B blendet die Seitenleiste ein und aus)")}
      {showWissen && item("wissen", "Wissen", BookOpen, "Wissen: Wiki, Tickets und Roadmap")}
      {item("agenten", "Agenten", Bot, "Alle Agenten verwalten")}
      <button className="activity-item" title="Befehle (Strg K)" aria-label="Befehle" onClick={onPalette}><CommandIcon size={19} strokeWidth={1.7} aria-hidden="true" /></button>
      <span className="activity-spacer" />
      <button className="activity-item activity-account" title={`Einstellungen · Lenzo-Konto ${connected ? "verbunden" : "nicht angemeldet"}`} aria-label="Einstellungen" onClick={onSettings}>
        <SettingsIcon size={19} strokeWidth={1.7} aria-hidden="true" />
        {connected !== null && <span className={`activity-dot${connected ? " ok" : ""}`} aria-hidden="true" />}
      </button>
    </nav>
  );
}

export interface WorkTab { id: string; label: string; kind: "projekt" | "wissen" | "agenten"; state?: string; draft?: boolean }

/** Reiter oben: offene Projekte und Wissen. Rechts: nebeneinander und Chat-Platz */
export function TabStrip({ tabs, active, onPick, onClose, split, canSplit, onSplit, dock, onDock, sidebar, onSidebar }: {
  tabs: WorkTab[]; active: string; onPick: (id: string) => void; onClose: (id: string) => void;
  split: boolean; canSplit: boolean; onSplit: () => void; dock: boolean; onDock: () => void; sidebar: boolean; onSidebar: () => void;
}) {
  return (
    <div className="tabstrip" role="tablist" aria-label="Offene Projekte">
      <button className={`icon-btn tabstrip-tool${sidebar ? "" : " off"}`} title="Seitenleiste (Strg B)" aria-label="Seitenleiste ein- oder ausblenden" aria-pressed={sidebar} onClick={onSidebar}><PanelLeft size={15} aria-hidden="true" /></button>
      <div className="tabstrip-tabs" onWheel={(e) => { const el = e.currentTarget; if (el.scrollWidth > el.clientWidth) el.scrollLeft += e.deltaY; }}>
        {tabs.map((t) => {
          const Icon = t.kind === "wissen" ? BookOpen : t.kind === "agenten" ? Bot : Folder;
          return (
            <div key={t.id} role="tab" tabIndex={0} aria-selected={t.id === active} className={`worktab${t.id === active ? " on" : ""}`} title={t.label}
              onClick={() => onPick(t.id)} onKeyDown={(e) => { if (e.key === "Enter") onPick(t.id); }}
              onMouseDown={(e) => { if (e.button === 1) { e.preventDefault(); onClose(t.id); } }}>
              <Icon size={14} aria-hidden="true" />
              <span className="worktab-label">{t.label}</span>
              {t.draft && <span className="draft-badge small">Entwurf</span>}
              {t.state && t.state !== "bereit" && <span className={`status-mark st-${t.state}`} aria-hidden="true" />}
              <button className="worktab-x" aria-label={`${t.label} schliessen`} title="Schliessen" onClick={(e) => { e.stopPropagation(); onClose(t.id); }}><X size={12} aria-hidden="true" /></button>
            </div>
          );
        })}
      </div>
      {canSplit && <button className={`icon-btn tabstrip-tool${split ? " on" : ""}`} title="Wissen daneben (Strg \)" aria-label="Wissen daneben anzeigen" aria-pressed={split} onClick={onSplit}><Columns2 size={15} aria-hidden="true" /></button>}
      <button className={`icon-btn tabstrip-tool${dock ? " on" : ""}`} title={dock ? "Agenten-Chats rechts angedockt. Klick: als Fenster in der Mitte" : "Agenten-Chats als Fenster. Klick: rechts andocken"} aria-label="Agenten-Chats andocken" aria-pressed={dock} onClick={onDock}><PanelRight size={15} aria-hidden="true" /></button>
    </div>
  );
}

export function StatusBar({ project, branch, changed, approvals, working, online, connected, dark, onBranch, onApprovals, onLive, onPalette, onTheme, onAccount }: {
  project?: string; branch?: string; changed?: number; approvals: number; working: number; online: number; connected: boolean | null; dark: boolean;
  onBranch: () => void; onApprovals: () => void; onLive: () => void; onPalette: () => void; onTheme: () => void; onAccount: () => void;
}) {
  return (
    <footer className="statusbar" aria-label="Status">
      {project && branch && (
        <button className="sb-item" title="Git öffnen" onClick={onBranch}><GitBranch size={13} aria-hidden="true" />{branch}{changed ? <span className="sb-count">{changed}</span> : null}</button>
      )}
      {approvals > 0 && <button className="sb-item sb-alert" title="Freigabe öffnen" onClick={onApprovals}><ShieldAlert size={13} aria-hidden="true" />{approvals} {approvals === 1 ? "Freigabe" : "Freigaben"}</button>}
      {working > 0 && <span className="sb-item sb-static"><Loader2 size={13} aria-hidden="true" className="spin" />{working} {working === 1 ? "Agent arbeitet" : "Agenten arbeiten"}</span>}
      {online > 0 && <button className="sb-item" title="Änderungen im Team" onClick={onLive}><Users size={13} aria-hidden="true" />{online} im Team online</button>}
      <span className="sb-spacer" />
      <button className="sb-item" title="Befehle" onClick={onPalette}><CommandIcon size={12} aria-hidden="true" />Befehle <kbd>Strg K</kbd></button>
      <button className="sb-item" title={dark ? "Hell" : "Dunkel"} aria-label={dark ? "Hell" : "Dunkel"} onClick={onTheme}>{dark ? <Sun size={13} aria-hidden="true" /> : <Moon size={13} aria-hidden="true" />}</button>
      <button className="sb-item" title="Lenzo-Konto" onClick={onAccount}><span className={`sb-dot${connected ? " ok" : ""}`} aria-hidden="true" />{connected === null ? "Konto" : connected ? "Verbunden" : "Nicht angemeldet"}</button>
    </footer>
  );
}
