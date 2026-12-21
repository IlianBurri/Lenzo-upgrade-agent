// «Wissen»: dein persönliches Wiki, wie Obsidian. Links der Seitenbaum mit Suche, in der Mitte die Seite (WikiEditor),
// rechts, was auf die Seite verlinkt und wohin sie verlinkt. Speichert automatisch.
import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "./invoke";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { ArrowLeft, ChevronDown, Copy, Flag, UserRound, ChevronRight, FileText, Folder, FolderPlus, Link2, Plus, Search, SquareCheck, Trash2, X } from "lucide-react";
import { WikiEditor, type WikiEditorHandle } from "./WikiEditor";
import { backlinks, dirOf, freePage, linksIn, relativeTo, resolveLink, titleOf, type WikiEntry } from "./wiki";
import { TicketsBoard } from "./TicketsBoard";
import { Roadmap } from "./Roadmap";
import { ContactsView } from "./ContactsView";
import { localDay } from "./log";
import { CONTACTS_DIR, STAGES, addNote, contactsFrom, newContact, notesOf, toContact } from "./contacts";
import { PRIORITIES, STATUSES, milestonesFrom, newMilestone, newTicket, projectsIn, setField, splitFront, ticketsFrom, toTicket, withBody, type Milestone } from "./tickets";
import { ask, askText } from "./Ask";
import { t } from "./i18n";

const IMAGE = /\.(png|jpe?g|gif|webp|svg)$/i;

export function WissenView({ visible }: { visible: boolean }) {
  const [entries, setEntries] = useState<WikiEntry[]>([]);
  const [contents, setContents] = useState<Record<string, string>>({});
  const [current, setCurrent] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<{ path: string; line: number; text: string }[] | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [root, setRoot] = useState("");
  const [mode, setMode] = useState<"seiten" | "tickets" | "roadmap" | "kontakte">("seiten");
  // Wird hochgezählt, wenn sich der Text einer Seite von aussen ändert (Notiz im Verlauf): der Editor lädt dann neu
  const [rev, setRev] = useState(0);
  const [note, setNote] = useState("");
  const [ticketProject, setTicketProject] = useState("");
  const [milestoneFilter, setMilestoneFilter] = useState("");
  const editor = useRef<WikiEditorHandle>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const pages = useMemo(() => entries.filter((e) => !e.dir).map((e) => e.path), [entries]);
  const tickets = useMemo(() => ticketsFrom(contents), [contents]);
  const milestones = useMemo(() => milestonesFrom(contents, tickets), [contents, tickets]);
  const contacts = useMemo(() => contactsFrom(contents), [contents]);
  const projects = useMemo(() => projectsIn(entries.map((e) => e.path)).filter((p) => p !== CONTACTS_DIR), [entries]);
  // Der Speicher-Timer liest den neusten Stand, sonst überschreibt er eine Eigenschaft, die man kurz davor geändert hat
  const contentsRef = useRef(contents);
  contentsRef.current = contents;

  // Tickets ohne Nummer im Titel («LEN-3 Login» → «Login»), die Nummer steht in den Eigenschaften
  const nameOf = (path: string, all = contentsRef.current) => {
    const t = all[path] !== undefined ? toTicket(path, all[path]) : null;
    return t ? t.title : titleOf(path);
  };

  const load = async (open?: string) => {
    try {
      setRoot(await invoke<string>("wiki_root"));
      const list = await invoke<WikiEntry[]>("wiki_tree");
      setEntries(list);
      const all: Record<string, string> = {};
      await Promise.all(list.filter((e) => !e.dir).slice(0, 1000).map(async (e) => { all[e.path] = await invoke<string>("wiki_read", { path: e.path }).catch(() => ""); }));
      setContents(all);
      const want = open ?? current ?? (list.find((e) => e.path === "Start.md") ?? list.find((e) => !e.dir))?.path ?? null;
      if (want) { setCurrent(want); setTitle(nameOf(want, all)); }
    } catch (e) { setError(String(e)); }
  };
  useEffect(() => { void load(); }, []);

  // Nur schreiben, wenn noch etwas ungespeichert ist
  const flush = async () => {
    if (!saveTimer.current) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    const md = current ? contentsRef.current[current] : undefined;
    if (current && md !== undefined) await invoke("wiki_write", { path: current, content: md }).catch((e) => setError(String(e)));
  };
  const open = async (path: string) => {
    await flush();
    if (contentsRef.current[path] === undefined) {
      // Link auf eine Seite, die es noch nicht gibt: anlegen
      await addFile(path, `# ${titleOf(path)}\n\n`);
    }
    setCurrent(path);
    setTitle(nameOf(path));
    setHits(null);
    setStatus("");
    setMode("seiten");
  };
  // Der Editor sieht nur den Text, der Kopf mit den Eigenschaften bleibt davon unberührt
  const change = (body: string) => {
    if (!current) return;
    const path = current;
    const md = withBody(contentsRef.current[path] ?? "", body);
    contentsRef.current = { ...contentsRef.current, [path]: md };
    setContents((c) => ({ ...c, [path]: md }));
    setStatus("…");
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = undefined;
      invoke("wiki_write", { path, content: contentsRef.current[path] }).then(() => setStatus("Gespeichert"), (e) => setError(String(e)));
    }, 700);
  };
  // Eigenschaft eines Tickets ändern (Board, Liste oder Kopf der Seite): sofort speichern
  const setProp = async (path: string, key: string, value: string | string[]) => {
    const md = setField(contentsRef.current[path] ?? "", key, value);
    contentsRef.current = { ...contentsRef.current, [path]: md };
    setContents((c) => ({ ...c, [path]: md }));
    if (path === current) { clearTimeout(saveTimer.current); saveTimer.current = undefined; }
    try { await invoke("wiki_write", { path, content: md }); if (path === current) setStatus("Gespeichert"); } catch (e) { setError(String(e)); }
  };
  // Neue Seite anlegen (Ticket oder Meilenstein) und Ordner im Baum ergänzen
  const addFile = async (path: string, content: string) => {
    await invoke("wiki_write", { path, content });
    contentsRef.current = { ...contentsRef.current, [path]: content };
    setContents((c) => ({ ...c, [path]: content }));
    setEntries((list) => {
      const parts = path.split("/");
      const dirs = parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join("/")).filter((d) => !list.some((e) => e.path === d)).map((d) => ({ path: d, dir: true, modified: Date.now() / 1000 }));
      return [...list, ...dirs, { path, dir: false, modified: Date.now() / 1000 }];
    });
  };
  const projectNow = () => ticketProject || (current && current.includes("/") && !current.startsWith(`${CONTACTS_DIR}/`) ? current.split("/")[0] : "");
  const createMilestone = async (name: string, date: string) => {
    const m = newMilestone(name, projectNow(), date);
    if (contentsRef.current[m.path] !== undefined) { setError(t("«{name}» gibt es schon.", { name })); return; }
    try { await addFile(m.path, m.content); } catch (e) { setError(String(e)); }
  };
  // Meilenstein öffnen: hat er noch keine Seite (nur in Tickets genannt), wird sie angelegt
  const openMilestone = async (m: Milestone) => {
    if (m.path) { await open(m.path); return; }
    const n = newMilestone(m.name, m.project, "");
    try { if (contentsRef.current[n.path] === undefined) await addFile(n.path, n.content); await open(n.path); } catch (e) { setError(String(e)); }
  };
  const createContact = async (name: string, company: string, email: string) => {
    const c = newContact(name, company, email);
    if (contentsRef.current[c.path] !== undefined) { setError(t("«{name}» gibt es schon.", { name })); return; }
    try { await addFile(c.path, c.content); await open(c.path); } catch (e) { setError(String(e)); }
  };
  // Notiz in den Verlauf eines Kontakts: Text der Seite ändert sich, darum den Editor neu laden
  const saveNote = async (path: string) => {
    if (!note.trim()) return;
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = undefined; }
    const md = addNote(contentsRef.current[path] ?? "", note, localDay());
    contentsRef.current = { ...contentsRef.current, [path]: md };
    setContents((c) => ({ ...c, [path]: md }));
    setNote("");
    setRev((r) => r + 1);
    try { await invoke("wiki_write", { path, content: md }); setStatus("Gespeichert"); } catch (e) { setError(String(e)); }
  };
  const createTicket = async (name: string, st: (typeof STATUSES)[number]["id"]) => {
    const proj = projectNow();
    const t = newTicket(name, proj, st, tickets);
    if (milestoneFilter) t.content = setField(t.content, "meilenstein", milestoneFilter);
    try { await addFile(t.path, t.content); } catch (e) { setError(String(e)); }
  };

  const newPage = async (dir = current ? dirOf(current) : "") => { await open(freePage(dir, pages)); };
  const newFolder = async () => {
    const name = (await askText(t("Name des Ordners"), t("z. B. ein Projekt wie «Lenzo»")))?.trim();
    if (!name) return;
    try {
      await invoke("wiki_mkdir", { path: name });
      await invoke("wiki_write", { path: `${name}/Übersicht.md`, content: `# ${name}\n\n` });
      await load(`${name}/Übersicht.md`);
    } catch (e) { setError(String(e)); }
  };

  // Umbenennen: Datei verschieben und [[Links]] darauf in allen Seiten mitziehen
  const rename = async () => {
    if (!current) return;
    const t = toTicket(current, contentsRef.current[current] ?? "");
    const typed = title.trim().replace(/[\\/:*?"<>|]/g, "-");
    if (!typed || typed === nameOf(current)) { setTitle(nameOf(current)); return; }
    const name = t?.id ? `${t.id} ${typed}` : typed;
    const dir = dirOf(current);
    const to = `${dir ? `${dir}/` : ""}${name}.md`;
    try {
      await flush();
      await invoke("wiki_move", { from: current, to });
      const old = titleOf(current);
      const re = new RegExp(`\\[\\[${old.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\|[^\\]]+)?\\]\\]`, "gi");
      for (const [p, md] of Object.entries(contents)) {
        if (p === current || !re.test(md)) continue;
        await invoke("wiki_write", { path: p, content: md.replace(re, (_m, alias) => `[[${name}${alias ?? ""}]]`) });
      }
      await load(to);
    } catch (e) { setError(String(e)); setTitle(nameOf(current)); }
  };
  const remove = async () => {
    if (!current || !(await ask(t("«{name}» in den Papierkorb des Wissens legen?", { name: titleOf(current) }), { danger: true, ok: t("In den Papierkorb") }))) return;
    try { await invoke("wiki_trash", { path: current }); setCurrent(null); await load(); } catch (e) { setError(String(e)); }
  };

  // Suche: kurz warten, dann über alle Seiten
  useEffect(() => {
    if (!query.trim()) { setHits(null); return; }
    const t = setTimeout(() => { invoke<{ path: string; line: number; text: string }[]>("wiki_search", { query }).then(setHits, (e) => setError(String(e))); }, 250);
    return () => clearTimeout(t);
  }, [query]);

  // Dateien vom Rechner ins Fenster ziehen: als Bild oder Datei-Link in die Seite
  const currentRef = useRef(current);
  currentRef.current = current;
  useEffect(() => {
    if (!visible) return;
    const un = getCurrentWebview().onDragDropEvent(async ({ payload: p }) => {
      if (p.type !== "drop" || !currentRef.current) return;
      for (const file of p.paths) {
        try {
          const rel = await invoke<string>("wiki_attach_path", { path: file });
          const link = relativeTo(currentRef.current, rel);
          const name = file.split(/[\\/]/).pop() ?? "Datei";
          editor.current?.insertMarkdown(IMAGE.test(name) ? `\n![${name}](${link})\n` : `[${name}](${link})`);
        } catch (e) { setError(String(e)); }
      }
    });
    return () => { un.then((f) => f()); };
  }, [visible]);

  const ticket = current && contents[current] !== undefined ? toTicket(current, contents[current]) : null;
  const milestoneNames = [...new Set(milestones.filter((m) => !ticket || !m.project || m.project === ticket.project).map((m) => m.name))].sort();
  const milestone = current && !ticket ? milestones.find((m) => m.path === current) ?? null : null;
  const contact = current && contents[current] !== undefined ? toContact(current, contents[current]) : null;
  const back = current ? backlinks(current, contents) : [];
  const out = current ? linksIn(contents[current] ?? "").map((t) => ({ t, ...resolveLink(t, current, pages) })) : [];

  // Baum: Ordner zuerst, eingerückt nach Tiefe, zugeklappte Ordner verstecken ihren Inhalt
  const visibleEntries = entries.filter((e) => ![...closed].some((c) => e.path.startsWith(`${c}/`)));
  const sorted = [...visibleEntries].sort((a, b) => {
    const pa = a.path.split("/"), pb = b.path.split("/");
    for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
      if (pa[i] !== pb[i]) {
        const aDir = i < pa.length - 1 || a.dir, bDir = i < pb.length - 1 || b.dir;
        if (aDir !== bDir) return aDir ? -1 : 1;
        return pa[i].localeCompare(pb[i], "de");
      }
    }
    return pa.length - pb.length;
  });

  return (
    <div className={`wissen${mode !== "seiten" ? " wissen-board" : ""}`}>
      <aside className="wissen-side">
        <div className="wissen-side-head">
          <b>Wissen</b>
          <span className="spacer" />
          <button className="icon-btn" title={t("Neuer Ordner (z. B. für ein Projekt)")} aria-label={t("Neuer Ordner")} onClick={() => void newFolder()}><FolderPlus size={15} /></button>
          <button className="icon-btn" title={t("Neue Seite")} aria-label={t("Neue Seite")} onClick={() => void newPage()}><Plus size={16} /></button>
        </div>
        <div className="segmented wissen-mode" role="tablist" aria-label="Bereich">
          <button role="tab" aria-selected={mode === "seiten"} className={mode === "seiten" ? "on" : ""} onClick={() => setMode("seiten")}>Seiten</button>
          <button role="tab" aria-selected={mode === "tickets"} className={mode === "tickets" ? "on" : ""} onClick={() => { void flush(); setMode("tickets"); }}>Tickets</button>
          <button role="tab" aria-selected={mode === "roadmap"} className={mode === "roadmap" ? "on" : ""} onClick={() => { void flush(); setMode("roadmap"); }}>Roadmap</button>
          <button role="tab" aria-selected={mode === "kontakte"} className={mode === "kontakte" ? "on" : ""} onClick={() => { void flush(); setMode("kontakte"); }}>Kontakte</button>
        </div>
        <label className="wissen-search">
          <Search size={13} aria-hidden="true" />
          <input value={query} placeholder={t("Suchen")} aria-label={t("Im Wissen suchen")} onChange={(e) => setQuery(e.target.value)} />
          {query && <button className="icon-btn" aria-label={t("Suche leeren")} onClick={() => setQuery("")}><X size={12} /></button>}
        </label>
        {hits ? (
          <ul className="wissen-hits">
            {hits.length === 0 && <li className="muted">{t("Nichts gefunden.")}</li>}
            {hits.slice(0, 60).map((h, i) => (
              <li key={i}><button onClick={() => void open(h.path)}><b>{titleOf(h.path)}</b><small className="muted">{h.text}</small></button></li>
            ))}
          </ul>
        ) : (
          <ul className="wissen-tree">
            {sorted.map((e) => {
              const depth = e.path.split("/").length - 1;
              return (
                <li key={e.path} style={{ paddingLeft: depth * 14 }}>
                  {e.dir ? (
                    <button className="wissen-folder" onClick={() => setClosed((c) => { const n = new Set(c); if (n.has(e.path)) n.delete(e.path); else n.add(e.path); return n; })}>
                      {closed.has(e.path) ? <ChevronRight size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}<Folder size={14} aria-hidden="true" />{titleOf(e.path)}
                    </button>
                  ) : (
                    <button className={e.path === current ? "on" : ""} onClick={() => void open(e.path)}><FileText size={14} aria-hidden="true" />{titleOf(e.path)}</button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <small className="muted wissen-root" title={root}>{root}</small>
      </aside>

      <main className="wissen-main">
        {error && <p className="error wissen-error">{error} <button className="icon-btn" aria-label="Schliessen" onClick={() => setError("")}><X size={12} /></button></p>}
        {mode === "kontakte" ? (
          <ContactsView contacts={contacts} onOpen={(p) => void open(p)} onCreate={(n, c, e) => void createContact(n, c, e)} />
        ) : mode === "roadmap" ? (
          <Roadmap milestones={milestones} projects={projects} project={ticketProject} onProject={setTicketProject}
            onOpen={(m) => void openMilestone(m)} onCreate={(n, d) => void createMilestone(n, d)}
            onShowTickets={(m) => { setTicketProject(m.project); setMilestoneFilter(m.name); setMode("tickets"); }} />
        ) : mode === "tickets" ? (
          <TicketsBoard tickets={tickets} projects={projects} project={ticketProject} onProject={setTicketProject} milestone={milestoneFilter} onMilestone={setMilestoneFilter}
            onOpen={(p) => void open(p)} onCreate={(name, st) => void createTicket(name, st)} onSet={(p, k, v) => void setProp(p, k, v)} />
        ) : current && contents[current] !== undefined ? (
          <>
            <div className="wissen-head">
              <input className="wissen-title" value={title} aria-label={t("Titel der Seite")} onChange={(e) => setTitle(e.target.value)}
                onBlur={() => void rename()} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
              <small className="muted">{dirOf(current) || "Wissen"} · {status}</small>
              <button className="icon-btn" title={t("In den Papierkorb")} aria-label={t("Seite löschen")} onClick={() => void remove()}><Trash2 size={15} /></button>
            </div>
            {ticket && (
              <div className="ticket-props">
                <button className="link" onClick={() => setMode("tickets")}><ArrowLeft size={13} aria-hidden="true" /> Board</button>
                <span className="muted"><SquareCheck size={13} aria-hidden="true" /> {ticket.id}</span>
                <label>{t("Status")} <select value={ticket.status} onChange={(e) => void setProp(ticket.path, "status", e.target.value)}>{STATUSES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
                <label>{t("Priorität")} <select value={ticket.priority} onChange={(e) => void setProp(ticket.path, "prioritaet", e.target.value)}>{PRIORITIES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
                <label>{t("Meilenstein")} <PropInput key={`m${ticket.path}`} value={ticket.milestone} list="wissen-milestones" placeholder={t("keiner")} onSave={(v) => void setProp(ticket.path, "meilenstein", v)} /></label>
                <label>Labels <PropInput key={`l${ticket.path}`} value={ticket.labels.join(", ")} placeholder={t("z. B. ui, bug")} onSave={(v) => void setProp(ticket.path, "labels", v.split(",").map((x) => x.trim()).filter(Boolean))} /></label>
                <datalist id="wissen-milestones">{milestoneNames.map((m) => <option key={m} value={m} />)}</datalist>
              </div>
            )}
            {milestone && (
              <div className="ticket-props">
                <button className="link" onClick={() => setMode("roadmap")}><ArrowLeft size={13} aria-hidden="true" /> Roadmap</button>
                <span className="muted"><Flag size={13} aria-hidden="true" /> {t("Meilenstein")}</span>
                <label>{t("Zieldatum")} <input type="date" value={milestone.date} onChange={(e) => void setProp(current, "ziel", e.target.value)} /></label>
                <span>{milestone.tickets.length ? t("{done} von {total} Tickets erledigt", { done: milestone.done, total: milestone.tickets.length }) : t("Noch keine Tickets")}</span>
                {milestone.tickets.length > 0 && <button className="link" onClick={() => { setTicketProject(milestone.project); setMilestoneFilter(milestone.name); setMode("tickets"); }}>{t("Tickets anzeigen")}</button>}
              </div>
            )}
            {contact && (
              <>
                <div className="ticket-props contact-props">
                  <button className="link" onClick={() => setMode("kontakte")}><ArrowLeft size={13} aria-hidden="true" /> Kontakte</button>
                  <span className="muted"><UserRound size={13} aria-hidden="true" /> Kontakt</span>
                  <label>{t("Status")} <select value={contact.stage} onChange={(e) => void setProp(contact.path, "status", e.target.value)}>{STAGES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
                  <label>Firma <PropInput key={`f${contact.path}`} value={contact.company} placeholder="–" onSave={(v) => void setProp(contact.path, "firma", v)} /></label>
                  <label>Rolle <PropInput key={`r${contact.path}`} value={contact.role} placeholder="–" onSave={(v) => void setProp(contact.path, "rolle", v)} /></label>
                  <label>E-Mail <PropInput key={`e${contact.path}`} value={contact.email} placeholder="–" onSave={(v) => void setProp(contact.path, "email", v)} />
                    {contact.email && <button className="icon-btn" title={t("E-Mail-Adresse kopieren")} aria-label={t("E-Mail-Adresse kopieren")} onClick={() => void navigator.clipboard.writeText(contact.email).then(() => setStatus(t("Kopiert")))}><Copy size={12} /></button>}
                  </label>
                  <label>Telefon <PropInput key={`t${contact.path}`} value={contact.phone} placeholder="–" onSave={(v) => void setProp(contact.path, "telefon", v)} /></label>
                  <label>{t("Nächster Kontakt")} <input type="date" value={contact.next} onChange={(e) => void setProp(contact.path, "naechster", e.target.value)} /></label>
                  <label>{t("Was")} <PropInput key={`s${contact.path}`} value={contact.nextNote} placeholder={t("z. B. Offerte nachfassen")} onSave={(v) => void setProp(contact.path, "schritt", v)} /></label>
                  <label>{t("Projekte")} <PropInput key={`p${contact.path}`} value={contact.projects.join(", ")} list="wissen-projects" placeholder={t("z. B. Lenzo")} onSave={(v) => void setProp(contact.path, "projekte", v.split(",").map((x) => x.trim()).filter(Boolean))} /></label>
                  <datalist id="wissen-projects">{projects.map((p) => <option key={p} value={p} />)}</datalist>
                </div>
                <form className="contact-note" onSubmit={(e) => { e.preventDefault(); void saveNote(contact.path); }}>
                  <input value={note} placeholder={t("Was war mit {name}? (kommt in den Verlauf, mit dem heutigen Datum)", { name: contact.name })} aria-label={t("Notiz zum Kontakt")} onChange={(e) => setNote(e.target.value)} />
                  <button className="primary-btn" type="submit" disabled={!note.trim()}>Notieren</button>
                  {notesOf(contents[current]).length > 0 && <small className="muted">{t("{n} Einträge im Verlauf", { n: notesOf(contents[current]).length })}</small>}
                </form>
              </>
            )}
            <WikiEditor key={`${current}:${rev}`} ref={editor} path={current} markdown={splitFront(contents[current]).body} onChange={change} onOpenLink={(t) => void open(resolveLink(t, current, pages).path)} onError={setError} />
          </>
        ) : <div className="empty muted">{t("Wähle links eine Seite oder leg mit + eine neue an.")}</div>}
      </main>

      {current && mode === "seiten" && (
        <aside className="wissen-links">
          <h4><Link2 size={13} aria-hidden="true" /> {t("Verlinkt von")}</h4>
          {back.length === 0 ? <p className="muted">{t("Noch keine Seite verlinkt hierher. Schreib irgendwo {link}.", { link: `[[${titleOf(current)}]]` })}</p>
            : <ul>{back.map((p) => <li key={p}><button onClick={() => void open(p)}>{titleOf(p)}</button></li>)}</ul>}
          <h4>{t("Links auf")}</h4>
          {out.length === 0 ? <p className="muted">{t("Keine Links auf andere Seiten.")}</p>
            : <ul>{out.map((l) => <li key={l.t}><button className={l.exists ? "" : "missing"} title={l.exists ? l.path : "Gibt es noch nicht, Klick legt sie an"} onClick={() => void open(l.path)}>{l.t}</button></li>)}</ul>}
        </aside>
      )}
    </div>
  );
}

/** Feld, das erst beim Verlassen (oder Enter) speichert */
function PropInput({ value, onSave, ...rest }: { value: string; onSave: (v: string) => void; list?: string; placeholder?: string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <input {...rest} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v.trim() !== value) onSave(v.trim()); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />;
}
