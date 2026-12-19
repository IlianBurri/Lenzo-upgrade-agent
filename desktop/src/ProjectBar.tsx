// Leiste über jedem Projekt: wo du bist (Projekt, Branch) und was seine Agenten gerade tun. Ein Klick öffnet einen Agenten,
// der Name des Projekts öffnet die Auswahl der offenen Projekte.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, GitBranch } from "lucide-react";
import { AgentAvatar } from "./AgentAvatar";
import { moodOf } from "./avatar";
import { MarkText } from "./MarkText";
import { markOf, topMark } from "./sideModel";
import type { SideProject } from "./Sidebar";
import { t } from "./i18n";

export function ProjectBar({ project: p, projects, person, branch, changed, onPerson, onProject }: {
  project: SideProject;
  projects: SideProject[];
  /** Offener Chat ("" = allgemeiner Chat) */
  person: string;
  branch?: string;
  changed?: number;
  onPerson: (id: string) => void;
  onProject: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !anchor.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("mousedown", close); addEventListener("keydown", close);
    return () => { removeEventListener("mousedown", close); removeEventListener("keydown", close); };
  }, [open]);
  const mark = (x: SideProject) => topMark(x.people.map((a) => markOf(a.status, a.asks)));
  const agents = p.people.filter((a) => a.id);
  const r = anchor.current?.getBoundingClientRect();
  return (
    <header className="project-bar" aria-label={t("Projekt {name}", { name: p.name })}>
      <button ref={anchor} type="button" className="pbar-project" aria-haspopup="menu" aria-expanded={open} title={p.root} onClick={() => setOpen(!open)}>
        <span className={`pbar-dot mk-${mark(p) ?? "ruhig"}`} aria-hidden="true" />
        <b>{p.name}</b><ChevronDown size={14} aria-hidden="true" />
      </button>
      {branch && <span className="pbar-branch" title={changed ? t("{n} geänderte Dateien", { n: changed }) : t("Keine offenen Änderungen")}><GitBranch size={13} aria-hidden="true" />{branch}{changed ? <small>{changed}</small> : null}</span>}
      {agents.length > 0 && <span className="pbar-sep" aria-hidden="true" />}
      <nav className="pbar-agents" aria-label={t("Agenten in diesem Projekt")}>
        {agents.map((a) => {
          const m = markOf(a.status, a.asks);
          return (
            <button key={a.id} type="button" className={`pbar-agent${person === a.id ? " on" : ""}${m ? ` has-${m}` : ""}`} aria-current={person === a.id ? "true" : undefined}
              title={[a.name, a.title, a.note].filter(Boolean).join(" · ")} onClick={() => onPerson(a.id)}>
              <AgentAvatar name={a.name} size={18} mood={moodOf(m)} /><span>{a.name}</span><MarkText mark={m} />
            </button>
          );
        })}
      </nav>
      {open && r && createPortal(
        <div className="more-menu pbar-menu" role="menu" onMouseDown={(e) => e.stopPropagation()} style={{ top: r.bottom + 6, left: r.left }}>
          {projects.map((x) => (
            <button key={x.id} role="menuitem" onClick={() => { setOpen(false); onProject(x.id); }}>
              <span className={`pbar-dot mk-${mark(x) ?? "ruhig"}`} aria-hidden="true" />{x.name}
              {x.id === p.id ? <Check size={14} aria-hidden="true" className="pbar-check" /> : <MarkText mark={mark(x)} />}
            </button>
          ))}
        </div>, document.body)}
    </header>
  );
}
