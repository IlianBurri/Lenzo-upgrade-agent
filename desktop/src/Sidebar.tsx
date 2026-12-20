// Die einzige Navigation in Lenzo, schlicht wie bei DeepSeek Harness: oben «Neue Sitzung», Skills und Automationen, darunter
// jedes offene Projekt mit seinen Agenten, unten Suche und Konto. Heute, Welt und Wissen liegen im Menü des Kontos.
// Ganz oben «Braucht dich» (NeedsYou.tsx), Zustände als Punkt mit Wort neben dem Namen (MarkText.tsx), ruhige Agenten haben keins. Alles Seltene liegt im Menü «…» des Projekts.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BookOpen, Bot, ChevronRight, CircleUserRound, Clock, Earth, Ellipsis, FolderOpen, Gauge, Github, Inbox, MessageSquare, Moon, PanelLeft, PanelRight, Plus, Search, Settings as SettingsIcon, Sparkles, SquarePen, Sun, Users, X } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import { moodOf, type AvatarIcon } from "./avatar";
import type { ProjectSnapshot } from "./ProjectView";
import { loadFolded, markOf, saveFolded, topMark, type Side } from "./sideModel";
import { MarkText } from "./MarkText";
import { NeedsYou } from "./NeedsYou";
import type { InboxItem } from "./inbox";
import { loadUser } from "./teammate";
import type { ChatStatus } from "./Chat";
import { t } from "./i18n";

export type NavPage = "heute" | "welt" | "wissen";
export interface SideProject {
  id: string;
  root: string;
  name: string;
  draft?: boolean;
  people: { id: string; name: string; title?: string; status?: ChatStatus; asks: number; manager: boolean; open: boolean; note?: string }[];
  /** Live-Team: die anderen Mitglieder mit ihren Agenten */
  remote: ProjectSnapshot["remote"];
  remoteWin: ProjectSnapshot["remoteWin"];
}

/** Schliesst ein Menü bei Klick daneben oder Escape */
function useMenu() {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !anchor.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("mousedown", close);
    addEventListener("keydown", close);
    return () => { removeEventListener("mousedown", close); removeEventListener("keydown", close); };
  }, [open]);
  return { open, setOpen, anchor };
}

export function Sidebar({ page, inbox, asks, onAsk, projects, current, recent, side, dark, showWissen, limits, update, onPage, onProject, onPerson, onCloseChat, onProjectMenu, onPersonMenu, onCloseProject, onNew, onFolder, onClone, onRecent, onForget, onRemote, onChanges, onJoinDoc, onSearch, onSettings, showWelt, onAgents, onTheme, onHide, onNewSession, onAutomation }: {
  /** Welche Seite offen ist; null = ein Projekt */
  page: NavPage | null;
  inbox: number;
  /** Offene Fragen und Freigaben aus allen Projekten */
  asks: InboxItem[];
  onAsk: (it: InboxItem) => void;
  projects: SideProject[];
  /** Was im offenen Projekt gerade zu sehen ist ("" = allgemeiner Chat, null = keiner) */
  current: { project: string; person: string | null } | null;
  recent: { path: string; name: string; draft?: boolean }[];
  side: Side;
  dark: boolean;
  showWissen: boolean;
  showWelt: boolean;
  limits: ReactNode;
  update: ReactNode;
  onPage: (p: NavPage) => void;
  onProject: (id: string) => void;
  onPerson: (project: string, person: string) => void;
  onCloseChat: (project: string, person: string) => void;
  onProjectMenu: (x: number, y: number, project: string) => void;
  onPersonMenu: (x: number, y: number, project: string, person: string) => void;
  onCloseProject: (id: string) => void;
  onNew: () => void;
  onFolder: () => void;
  onClone: () => void;
  onRecent: (path: string) => void;
  onForget: (path: string) => void;
  onRemote: (project: string, member: string, agent: string) => void;
  onChanges: (project: string) => void;
  onJoinDoc: (project: string, doc: string) => void;
  onSearch: () => void;
  onSettings: (section?: string) => void;
  onAgents: () => void;
  onTheme: () => void;
  onHide: () => void;
  /** Neue Sitzung im offenen Projekt (ohne Projekt: Ordner wählen) */
  onNewSession: () => void;
  /** Jobs und Routinen des offenen Projekts */
  onAutomation: () => void;
}) {
  const [folded, setFoldedRaw] = useState(() => loadFolded());
  const fold = (root: string) => { const next = folded.includes(root) ? folded.filter((r) => r !== root) : [...folded, root]; saveFolded(next); setFoldedRaw(next); };
  const [showRecent, setShowRecent] = useState(false);
  const add = useMenu();
  const account = useMenu();
  const name = loadUser().name?.trim() || "Du";
  const HideIcon = side === "rechts" ? PanelRight : PanelLeft;

  const item = (label: string, Icon: typeof Sun, onClick: () => void, on = false, badge = 0) => (
    <button className={`side-item${on ? " on" : ""}`} aria-current={on ? "page" : undefined} onClick={onClick}>
      <Icon size={16} strokeWidth={1.8} aria-hidden="true" className="side-icon" /><span className="side-label">{label}</span>
      {badge > 0 && <span className="side-count" aria-label={`${badge} offen`}>{badge}</span>}
    </button>
  );
  const page$ = (id: NavPage, label: string, Icon: typeof Sun, badge = 0) => (
    <button role="menuitem" className={page === id ? "on" : ""} onClick={() => { account.setOpen(false); onPage(id); }}>
      <Icon size={15} aria-hidden="true" />{label}{badge > 0 && <kbd>{badge} offen</kbd>}
    </button>
  );
  const below = (el: HTMLElement | null) => { const r = el?.getBoundingClientRect(); return r ? { top: r.bottom + 6, left: Math.min(Math.max(8, r.right - 220), innerWidth - 240) } : {}; };
  const above = (el: HTMLElement | null) => { const r = el?.getBoundingClientRect(); return r ? { bottom: innerHeight - r.top + 6, left: Math.min(r.left, innerWidth - 260) } : {}; };

  return (
    <>
      <nav className="side-section" aria-label="Lenzo">
        <div className="side-top">
          <button className="icon-btn" title={t("Seitenleiste ausblenden (Strg B)")} aria-label={t("Seitenleiste ausblenden")} onClick={onHide}><HideIcon size={16} aria-hidden="true" /></button>
        </div>
        <button className="side-new" onClick={onNewSession}><SquarePen size={16} strokeWidth={1.8} aria-hidden="true" />{t("Neue Sitzung")}</button>
        {item(t("Skills"), Sparkles, () => onSettings("skills"))}
        {item(t("Automationen"), Clock, onAutomation)}
      </nav>

      <div className="side-scroll">
        <NeedsYou items={asks} onOpen={onAsk} onAll={() => onPage("heute")} />
        <nav className="side-section" aria-label={t("Offene Projekte")}>
          <div className="side-title">
            <span>{t("Projekte")}</span>
            <button ref={add.anchor} className="icon-btn" aria-haspopup="menu" aria-expanded={add.open} title={t("Neues Projekt oder Ordner öffnen")} aria-label={t("Projekt hinzufügen")} onClick={() => add.setOpen(!add.open)}><Plus size={15} aria-hidden="true" /></button>
          </div>
          {projects.length === 0 && <p className="muted side-empty">{t("Noch keins offen.")}</p>}
          {projects.map((p) => {
            const shut = folded.includes(p.root);
            const here = current?.project === p.id;
            return (
              <div key={p.id} className="side-project" role="group" aria-label={p.name}>
                <div className={`side-row${here && (shut || current.person === null) ? " on" : ""}`}
                  onContextMenu={(e) => { e.preventDefault(); onProjectMenu(e.clientX, e.clientY, p.id); }}
                  onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }} onAuxClick={(e) => { if (e.button === 1) onCloseProject(p.id); }}>
                  <button className={`side-fold${shut ? "" : " open"}`} aria-expanded={!shut} aria-label={shut ? t("Agenten von {name} zeigen", { name: p.name }) : t("Agenten von {name} ausblenden", { name: p.name })} onClick={() => fold(p.root)}><ChevronRight size={13} aria-hidden="true" /></button>
                  <button className="side-item side-name" title={p.root} onClick={() => onProject(p.id)}>
                    <span className="side-label">{p.name}</span>
                    {p.draft && <span className="draft-badge small">{t("Entwurf")}</span>}
                    {shut && <MarkText mark={topMark(p.people.map((x) => markOf(x.status, x.asks)))} />}
                  </button>
                  <button className="side-x" title={t("Team, Manager und mehr")} aria-label={t("Menü von {name}", { name: p.name })} aria-haspopup="menu"
                    onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onProjectMenu(r.left, r.bottom + 4, p.id); }}><Ellipsis size={15} aria-hidden="true" /></button>
                </div>
                {!shut && p.people.map((a) => (
                  <div key={a.id || "allgemein"} className={`side-row side-person${here && current.person === a.id ? " on" : ""}`}
                    onContextMenu={(e) => { e.preventDefault(); if (a.id) onPersonMenu(e.clientX, e.clientY, p.id, a.id); }}>
                    <button className="side-item" aria-current={here && current.person === a.id ? "true" : undefined} title={[a.name, a.title, a.manager ? t("Manager dieses Projekts") : ""].filter(Boolean).join(" · ")} onClick={() => onPerson(p.id, a.id)}>
                      {a.id ? <AgentAvatar name={a.name} size={18} mood={moodOf(markOf(a.status, a.asks))} /> : <MessageSquare size={15} aria-hidden="true" className="side-icon" />}
                      <span className="side-label side-two">{a.name}{a.note ? <small>{a.note}</small> : a.manager ? <small>{t("Manager")}</small> : null}</span>
                      <MarkText mark={markOf(a.status, a.asks)} />
                    </button>
                    {a.id && a.open && <button className="side-x" title={t("Chat beenden")} aria-label={t("Chat mit {name} beenden", { name: a.name })} onClick={() => onCloseChat(p.id, a.id)}><X size={13} aria-hidden="true" /></button>}
                  </div>
                ))}
                {/* Live-Team: die Agenten der anderen, Klick öffnet ihren Chat zum Mitlesen */}
                {!shut && p.remote.map((r) => (
                  <div key={r.member} className="side-live">
                    <button className={`side-member ${r.conflicts ? "hot" : ""}`} title={t("Änderungen im Team ansehen")} onClick={() => onChanges(p.id)}>
                      <span className={`live-online-dot ${r.online ? "on" : ""}`} aria-hidden="true" />{r.name}{r.online ? "" : " · offline"}
                      {r.files > 0 && <span className="side-member-files">{r.files === 1 ? t("1 Datei") : t("{n} Dateien", { n: r.files })}{r.conflicts ? ` · ${t("{n} gleich", { n: r.conflicts })}` : ""}</span>}
                    </button>
                    {r.agents.map((a) => (
                      <button key={a.id} className={`side-item ${p.remoteWin?.member === r.member && p.remoteWin.agent === a.id ? "on" : ""}`} title={t("Chat von {name} mitlesen", { name: a.name })} onClick={() => onRemote(p.id, r.member, a.id)}>
                        <AgentAvatar name={a.name} avatar={a.avatar ? { icon: a.avatar.icon as AvatarIcon | undefined, color: a.avatar.color } : undefined} size={18} mood={moodOf(markOf(a.status))} />
                        <span className="side-label side-two">{a.name}{a.workingFor ? <small>{t("für {name}", { name: a.workingFor })}</small> : null}</span>
                        <MarkText mark={markOf(a.status)} />
                      </button>
                    ))}
                    {r.sessions.map((s) => (
                      <button key={s.doc} className="side-item" title={t("{name} bearbeitet «{title}» gemeinsam. Klick zum Mitmachen.", { name: r.name, title: s.title })} onClick={() => onJoinDoc(p.id, s.doc)}>
                        <Users size={15} aria-hidden="true" className="side-icon" /><span className="side-label side-two">{s.title}<small>{t("mitmachen")}</small></span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            );
          })}
        </nav>

        {recent.length > 0 && (
          <nav className="side-section" aria-label={t("Zuletzt geöffnet")}>
            <button className="side-toggle" aria-expanded={showRecent} onClick={() => setShowRecent(!showRecent)}><ChevronRight size={13} aria-hidden="true" className={showRecent ? "open" : ""} />{t("Zuletzt geöffnet")}</button>
            {showRecent && recent.slice(0, 6).map((r) => (
              <div key={r.path} className="side-row side-person">
                <button className="side-item" title={r.path} onClick={() => onRecent(r.path)}><span className="side-label">{r.name}</span>{r.draft && <span className="draft-badge small">{t("Entwurf")}</span>}</button>
                <button className="side-x" title={t("Aus der Liste entfernen")} aria-label={t("{name} aus der Liste entfernen", { name: r.name })} onClick={() => onForget(r.path)}><X size={13} aria-hidden="true" /></button>
              </div>
            ))}
          </nav>
        )}
      </div>

      <div className="side-foot">
        {update}
        {limits}
        <button className="side-item" onClick={onSearch}><Search size={16} strokeWidth={1.8} aria-hidden="true" className="side-icon" /><span className="side-label">{t("Suchen")}</span><kbd>{t("Strg K")}</kbd></button>
        <div className="side-account">
          <button ref={account.anchor} className="side-item" aria-haspopup="menu" aria-expanded={account.open} onClick={() => account.setOpen(!account.open)}>
            <CircleUserRound size={16} strokeWidth={1.8} aria-hidden="true" className="side-icon" /><span className="side-label">{name}</span>
            {inbox > 0 && <span className="side-count" aria-label={t("{n} Fragen und Freigaben offen", { n: inbox })}>{inbox}</span>}
          </button>
          <button className="icon-btn" title={t("Einstellungen (Strg ,)")} aria-label={t("Einstellungen")} onClick={() => onSettings()}><SettingsIcon size={16} strokeWidth={1.8} aria-hidden="true" /></button>
        </div>
      </div>

      {add.open && createPortal(
        <div className="more-menu" role="menu" onMouseDown={(e) => e.stopPropagation()} style={below(add.anchor.current)}>
          <button role="menuitem" onClick={() => { add.setOpen(false); onNew(); }}><Sparkles size={15} aria-hidden="true" />{t("Neues Projekt")}<kbd>{t("Strg N")}</kbd></button>
          <button role="menuitem" onClick={() => { add.setOpen(false); onFolder(); }}><FolderOpen size={15} aria-hidden="true" />{t("Lokaler Ordner…")}<kbd>{t("Strg O")}</kbd></button>
          <button role="menuitem" onClick={() => { add.setOpen(false); onClone(); }}><Github size={15} aria-hidden="true" />{t("Von GitHub…")}</button>
        </div>, document.body)}
      {account.open && createPortal(
        <div className="more-menu account-menu" role="menu" onMouseDown={(e) => e.stopPropagation()} style={above(account.anchor.current)}>
          {page$("heute", t("Heute"), Inbox, inbox)}
          {showWelt && page$("welt", t("Welt"), Earth)}
          {showWissen && page$("wissen", t("Wissen"), BookOpen)}
          <div className="menu-sep" role="separator" />
          <button role="menuitem" onClick={() => { account.setOpen(false); onSettings("abo"); }}><Gauge size={15} aria-hidden="true" />{t("Abo & Limits")}</button>
          <button role="menuitem" onClick={() => { account.setOpen(false); onAgents(); }}><Bot size={15} aria-hidden="true" />{t("Alle Agenten")}</button>
          <button role="menuitem" onClick={() => { account.setOpen(false); onTheme(); }}>{dark ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}{dark ? t("Hell") : t("Dunkel")}</button>
        </div>, document.body)}
    </>
  );
}
