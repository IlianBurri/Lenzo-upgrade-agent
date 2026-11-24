// Rahmen wie in einer IDE (VS Code, Cursor, IntelliJ), gestaltet wie eine Mac-App: die Aktivitätsleiste, oben die Reiter
// der offenen Projekte, unten die Statusleiste. Was in den Leisten steht, wo und in welcher Reihenfolge, stellt man per
// Rechtsklick ein (layout.ts). Alles Weitere bleibt in App und ProjectView.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowLeftRight, ArrowUp, BookOpen, Bot, CircleUserRound, Columns2, Command as CommandIcon, EyeOff, Folder, Gauge, GitBranch, Loader2, Moon, PanelLeft, PanelRight, RotateCcw, Settings as SettingsIcon, ShieldAlert, Sun, UserRound, Users, X } from "lucide-react";
import { LogoMark } from "./LogoMark";
import { loadUser } from "./teammate";
import type { MenuItem } from "./ContextMenu";
import {
  ACT_LABEL, DEFAULT_LAYOUT, SB_LABEL, TOOL_LABEL, moveAct, moveSb, swapActGroup, swapSbSide, toggleAct, toggleSb, toggleTool,
  type ActId, type Layout, type SbId, type ToolId,
} from "./layout";

export type Activity = "projekte" | "wissen" | "agenten";
type OnMenu = (x: number, y: number, items: MenuItem[]) => void;
type SetLayout = (l: Layout) => void;

// ---- Rechtsklick-Menüs ----

/** Was in jedem Leisten-Menü unten steht: welche Leisten, auf welcher Seite, Zurücksetzen */
function viewItems(l: Layout, set: SetLayout): MenuItem[] {
  return [
    "sep",
    { heading: "Ansicht" },
    { label: "Aktivitätsleiste", checked: l.actShow, onClick: () => set({ ...l, actShow: !l.actShow }) },
    { label: "Statusleiste", checked: l.sbShow, onClick: () => set({ ...l, sbShow: !l.sbShow }) },
    { label: "Aktivitätsleiste rechts", checked: l.actSide === "rechts", onClick: () => set({ ...l, actSide: l.actSide === "rechts" ? "links" : "rechts" }) },
    { label: "Seitenleiste rechts", checked: l.sidebarSide === "rechts", onClick: () => set({ ...l, sidebarSide: l.sidebarSide === "rechts" ? "links" : "rechts" }) },
    "sep",
    { label: "Leisten zurücksetzen", icon: RotateCcw, onClick: () => set({ ...DEFAULT_LAYOUT }) },
  ];
}

export function activityMenu(l: Layout, set: SetLayout, showWissen: boolean, item?: ActId): MenuItem[] {
  const ids = [...l.actTop, ...l.actBottom].filter((id) => id !== "wissen" || showWissen);
  const own: MenuItem[] = item ? [
    { heading: ACT_LABEL[item] },
    { label: "Nach oben", icon: ArrowUp, onClick: () => set(moveAct(l, item, -1)) },
    { label: "Nach unten", icon: ArrowDown, onClick: () => set(moveAct(l, item, 1)) },
    { label: l.actTop.includes(item) ? "In den unteren Bereich" : "In den oberen Bereich", icon: ArrowLeftRight, onClick: () => set(swapActGroup(l, item)) },
    { label: "Ausblenden", icon: EyeOff, onClick: () => set(toggleAct(l, item)) },
    "sep",
  ] : [];
  return [...own, { heading: "Aktivitätsleiste" }, ...ids.map((id): MenuItem => ({ label: ACT_LABEL[id], checked: !l.actHidden.includes(id), onClick: () => set(toggleAct(l, id)) })), ...viewItems(l, set)];
}

export function statusMenu(l: Layout, set: SetLayout, item?: SbId): MenuItem[] {
  const own: MenuItem[] = item ? [
    { heading: SB_LABEL[item] },
    { label: l.sbLeft.includes(item) ? "Nach rechts (andere Seite)" : "Nach links (andere Seite)", icon: ArrowLeftRight, onClick: () => set(swapSbSide(l, item)) },
    { label: "Weiter nach vorne", icon: ArrowUp, onClick: () => set(moveSb(l, item, -1)) },
    { label: "Weiter nach hinten", icon: ArrowDown, onClick: () => set(moveSb(l, item, 1)) },
    { label: "Ausblenden", icon: EyeOff, onClick: () => set(toggleSb(l, item)) },
    "sep",
  ] : [];
  return [...own, { heading: "Statusleiste" }, ...[...l.sbLeft, ...l.sbRight].map((id): MenuItem => ({ label: SB_LABEL[id], checked: !l.sbHidden.includes(id), onClick: () => set(toggleSb(l, id)) })), ...viewItems(l, set)];
}

export function tabsMenu(l: Layout, set: SetLayout): MenuItem[] {
  const tools: ToolId[] = ["sidebar", "split", "dock"];
  return [{ heading: "Knöpfe in der Reiterleiste" }, ...tools.map((id): MenuItem => ({ label: TOOL_LABEL[id], checked: !l.toolsHidden.includes(id), onClick: () => set(toggleTool(l, id)) })), ...viewItems(l, set)];
}

/** Rechtsklick: Menü an der Maus, ohne das Menü des Systems */
const ctx = (onMenu: OnMenu, items: () => MenuItem[]) => (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); onMenu(e.clientX, e.clientY, items()); };

// ---- Aktivitätsleiste ----

export function ActivityBar({ current, sidebar, onPick, onPalette, onSettings, connected, showWissen, layout, onLayout, onMenu }: {
  current: Activity; sidebar: boolean; onPick: (a: Activity) => void; onPalette: () => void; onSettings: (section?: string) => void; connected: boolean | null; showWissen: boolean;
  layout: Layout; onLayout: SetLayout; onMenu: OnMenu;
}) {
  const [menu, setMenu] = useState(false);
  const accountRef = useRef<HTMLButtonElement>(null);
  const name = loadUser().name?.trim() || "";
  const area = (id: Activity, label: string, Icon: typeof Folder, hint: string) => (
    <button key={id} className={`activity-item${current === id ? " on" : ""}${id === "projekte" && !sidebar ? " closed" : ""}`} aria-pressed={current === id} title={hint} aria-label={label}
      onClick={() => onPick(id)} onContextMenu={ctx(onMenu, () => activityMenu(layout, onLayout, showWissen, id))}>
      <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
    </button>
  );
  const render = (id: ActId): ReactNode => {
    if (layout.actHidden.includes(id)) return null;
    switch (id) {
      case "projekte": return area("projekte", "Projekte", Folder, "Projekte, Chats und Team (Strg B blendet die Seitenleiste ein und aus)");
      case "wissen": return showWissen ? area("wissen", "Wissen", BookOpen, "Wissen: Wiki, Tickets und Roadmap") : null;
      case "agenten": return area("agenten", "Agenten", Bot, "Alle Agenten verwalten");
      case "befehle": return (
        <button key={id} className="activity-item" title="Befehle (Strg K)" aria-label="Befehle" onClick={onPalette} onContextMenu={ctx(onMenu, () => activityMenu(layout, onLayout, showWissen, id))}>
          <CommandIcon size={19} strokeWidth={1.7} aria-hidden="true" />
        </button>
      );
      case "konto": return (
        <button key={id} ref={accountRef} className={`activity-item activity-account${menu ? " on" : ""}`} aria-haspopup="menu" aria-expanded={menu}
          title={`Lenzo-Konto · ${connected ? "verbunden" : "nicht angemeldet"}`} aria-label="Konto" onClick={() => setMenu(!menu)}
          onContextMenu={ctx(onMenu, () => activityMenu(layout, onLayout, showWissen, id))}>
          <CircleUserRound size={20} strokeWidth={1.7} aria-hidden="true" />
          {connected !== null && <span className={`activity-dot${connected ? " ok" : ""}`} aria-hidden="true" />}
        </button>
      );
      case "einstellungen": return (
        <button key={id} className="activity-item" title="Einstellungen (Strg ,)" aria-label="Einstellungen" onClick={() => onSettings()} onContextMenu={ctx(onMenu, () => activityMenu(layout, onLayout, showWissen, id))}>
          <SettingsIcon size={19} strokeWidth={1.7} aria-hidden="true" />
        </button>
      );
    }
  };
  return (
    <nav className={`activity${layout.actSide === "rechts" ? " right" : ""}`} aria-label="Bereiche" onContextMenu={ctx(onMenu, () => activityMenu(layout, onLayout, showWissen))}>
      <span className="activity-logo" aria-hidden="true"><LogoMark size={22} /></span>
      {layout.actTop.map(render)}
      <span className="activity-spacer" />
      {layout.actBottom.map(render)}
      {menu && <AccountMenu anchor={accountRef.current} right={layout.actSide === "rechts"} name={name} connected={connected} onClose={() => setMenu(false)} onSettings={(s) => { setMenu(false); onSettings(s); }} />}
    </nav>
  );
}

/** Kleines Menü am Konto: wer, ob verbunden, und die wichtigsten Einstellungen */
function AccountMenu({ anchor, right, name, connected, onClose, onSettings }: { anchor: HTMLElement | null; right: boolean; name: string; connected: boolean | null; onClose: () => void; onSettings: (section?: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose();
    };
    addEventListener("mousedown", close);
    addEventListener("keydown", close);
    return () => { removeEventListener("mousedown", close); removeEventListener("keydown", close); };
  }, [anchor, onClose]);
  const r = anchor?.getBoundingClientRect();
  const item = (label: string, Icon: typeof Folder, section?: string) => (
    <button role="menuitem" onClick={() => onSettings(section)}><Icon size={15} aria-hidden="true" />{label}</button>
  );
  const pos = r ? { bottom: Math.max(8, innerHeight - r.bottom), ...(right ? { right: innerWidth - r.left + 8 } : { left: r.right + 8 }) } : undefined;
  return createPortal(
    <div ref={box} className="more-menu account-menu" role="menu" style={pos}>
      <div className="account-menu-head">
        <CircleUserRound size={30} strokeWidth={1.5} aria-hidden="true" className="muted" />
        <span><b>{name || "Du"}</b><small className="muted"><span className={`sb-dot${connected ? " ok" : ""}`} aria-hidden="true" /> Lenzo-Konto {connected ? "verbunden" : "nicht angemeldet"}</small></span>
      </div>
      {/* Nur, was zum Konto gehört. Einstellungen hat das Zahnrad darunter. */}
      {item(connected ? "Konto verwalten" : "Anmelden", UserRound, "konto")}
      {item("Abo & Limits", Gauge, "abo")}
    </div>,
    document.body,
  );
}

// ---- Reiter ----

export interface WorkTab { id: string; label: string; kind: "projekt" | "wissen" | "agenten"; state?: string; draft?: boolean }

/** Reiter oben: offene Projekte und Wissen. Daneben die Knöpfe Seitenleiste, Wissen daneben und Chat andocken */
export function TabStrip({ tabs, active, onPick, onClose, split, canSplit, onSplit, dock, onDock, sidebar, onSidebar, layout, onLayout, onMenu }: {
  tabs: WorkTab[]; active: string; onPick: (id: string) => void; onClose: (id: string) => void;
  split: boolean; canSplit: boolean; onSplit: () => void; dock: boolean; onDock: () => void; sidebar: boolean; onSidebar: () => void;
  layout: Layout; onLayout: SetLayout; onMenu: OnMenu;
}) {
  const shows = (id: ToolId) => !layout.toolsHidden.includes(id);
  const SideIcon = layout.sidebarSide === "rechts" ? PanelRight : PanelLeft;
  return (
    <div className="tabstrip" role="tablist" aria-label="Offene Projekte" onContextMenu={ctx(onMenu, () => tabsMenu(layout, onLayout))}>
      {shows("sidebar") && layout.sidebarSide === "links" && <button className={`icon-btn tabstrip-tool${sidebar ? "" : " off"}`} title="Seitenleiste (Strg B)" aria-label="Seitenleiste ein- oder ausblenden" aria-pressed={sidebar} onClick={onSidebar}><SideIcon size={15} aria-hidden="true" /></button>}
      <div className="tabstrip-tabs" onWheel={(e) => { const el = e.currentTarget; if (el.scrollWidth > el.clientWidth) el.scrollLeft += e.deltaY; }}>
        {tabs.map((t) => {
          const Icon = t.kind === "wissen" ? BookOpen : t.kind === "agenten" ? Bot : Folder;
          return (
            <div key={t.id} role="tab" tabIndex={0} aria-selected={t.id === active} className={`worktab${t.id === active ? " on" : ""}`} title={t.label}
              onClick={() => onPick(t.id)} onKeyDown={(e) => { if (e.key === "Enter") onPick(t.id); }}
              onMouseDown={(e) => { if (e.button === 1) { e.preventDefault(); onClose(t.id); } }}
              onContextMenu={ctx(onMenu, () => [{ label: "Schliessen", icon: X, onClick: () => onClose(t.id) }, ...tabsMenu(layout, onLayout)])}>
              <Icon size={14} aria-hidden="true" />
              <span className="worktab-label">{t.label}</span>
              {t.draft && <span className="draft-badge small">Entwurf</span>}
              {t.state && t.state !== "bereit" && <span className={`status-mark st-${t.state}`} aria-hidden="true" />}
              <button className="worktab-x" aria-label={`${t.label} schliessen`} title="Schliessen" onClick={(e) => { e.stopPropagation(); onClose(t.id); }}><X size={12} aria-hidden="true" /></button>
            </div>
          );
        })}
      </div>
      {shows("split") && canSplit && <button className={`icon-btn tabstrip-tool${split ? " on" : ""}`} title="Wissen daneben (Strg \)" aria-label="Wissen daneben anzeigen" aria-pressed={split} onClick={onSplit}><Columns2 size={15} aria-hidden="true" /></button>}
      {shows("dock") && <button className={`icon-btn tabstrip-tool${dock ? " on" : ""}`} title={dock ? "Agenten-Chats rechts angedockt. Klick: als Fenster in der Mitte" : "Agenten-Chats als Fenster. Klick: rechts andocken"} aria-label="Agenten-Chats andocken" aria-pressed={dock} onClick={onDock}><PanelRight size={15} aria-hidden="true" /></button>}
      {shows("sidebar") && layout.sidebarSide === "rechts" && <button className={`icon-btn tabstrip-tool${sidebar ? "" : " off"}`} title="Seitenleiste (Strg B)" aria-label="Seitenleiste ein- oder ausblenden" aria-pressed={sidebar} onClick={onSidebar}><SideIcon size={15} aria-hidden="true" /></button>}
    </div>
  );
}

// ---- Statusleiste ----

export function StatusBar({ project, branch, changed, approvals, working, online, dark, abo, update, onBranch, onApprovals, onLive, onPalette, onTheme, layout, onLayout, onMenu }: {
  project?: string; branch?: string; changed?: number; approvals: number; working: number; online: number; dark: boolean;
  /** Abo-Limits und Update-Knopf (aus AboLimits und UpdateButton), zeigen sich nur, wenn es etwas zu zeigen gibt */
  abo?: ReactNode; update?: ReactNode;
  onBranch: () => void; onApprovals: () => void; onLive: () => void; onPalette: () => void; onTheme: () => void;
  layout: Layout; onLayout: SetLayout; onMenu: OnMenu;
}) {
  const item = (id: SbId): ReactNode => {
    if (layout.sbHidden.includes(id)) return null;
    const menu = ctx(onMenu, () => statusMenu(layout, onLayout, id));
    switch (id) {
      case "branch": return project && branch ? <button key={id} className="sb-item" title="Git öffnen" onClick={onBranch} onContextMenu={menu}><GitBranch size={13} aria-hidden="true" />{branch}{changed ? <span className="sb-count">{changed}</span> : null}</button> : null;
      case "freigaben": return approvals > 0 ? <button key={id} className="sb-item sb-alert" title="Freigabe öffnen" onClick={onApprovals} onContextMenu={menu}><ShieldAlert size={13} aria-hidden="true" />{approvals} {approvals === 1 ? "Freigabe" : "Freigaben"}</button> : null;
      case "agenten": return working > 0 ? <span key={id} className="sb-item sb-static" onContextMenu={menu}><Loader2 size={13} aria-hidden="true" className="spin" />{working} {working === 1 ? "Agent arbeitet" : "Agenten arbeiten"}</span> : null;
      case "team": return online > 0 ? <button key={id} className="sb-item" title="Änderungen im Team" onClick={onLive} onContextMenu={menu}><Users size={13} aria-hidden="true" />{online} im Team online</button> : null;
      case "abo": return abo ? <span key={id} className="sb-slot" onContextMenu={menu}>{abo}</span> : null;
      case "update": return update ? <span key={id} className="sb-slot" onContextMenu={menu}>{update}</span> : null;
      case "befehle": return <button key={id} className="sb-item" title="Befehle" onClick={onPalette} onContextMenu={menu}><CommandIcon size={12} aria-hidden="true" />Befehle <kbd>Strg K</kbd></button>;
      case "theme": return <button key={id} className="sb-item" title={dark ? "Hell" : "Dunkel"} aria-label={dark ? "Hell" : "Dunkel"} onClick={onTheme} onContextMenu={menu}>{dark ? <Sun size={13} aria-hidden="true" /> : <Moon size={13} aria-hidden="true" />}</button>;
    }
  };
  return (
    <footer className="statusbar" aria-label="Status" onContextMenu={ctx(onMenu, () => statusMenu(layout, onLayout))}>
      {layout.sbLeft.map(item)}
      <span className="sb-spacer" />
      {layout.sbRight.map(item)}
    </footer>
  );
}
