// Reiter «Board» im Projekt: gemeinsames Kanban für das Team (Regeln in board.ts, Speichern und Teilen in board.rs).
// Jede Änderung geht sofort an verbundene Mitglieder im Live-Team. «Teilen» bringt sie über die Referenz «refs/lenzo/board»
// auf GitHub, «Holen» die der anderen. Beim Öffnen holt das Board einmal leise.
import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "./invoke";
import { Download, LoaderCircle, Upload } from "lucide-react";
import { TicketsBoard } from "./TicketsBoard";
import { boardProject, boardTickets, merge, newBoardTicket, pending, touch, type BoardRemote, type Files } from "./board";
import { PRIORITIES, STATUSES, splitFront, str, withBody, type Status } from "./tickets";
import { t } from "./i18n";

interface Props {
  root: string;
  /** Name des Projektordners: daraus das Kürzel der Nummern («mensa-app» → MEN) */
  project: string;
  /** Eigener Name aus den Einstellungen ("" = noch nicht eingetragen) */
  me: string;
  /** Namen der verbundenen Mitglieder im Live-Team */
  members: string[];
  /** Agenten des Projekts */
  agents: string[];
  /** Mit dem Live-Team verbunden: Änderungen gehen sofort an die anderen */
  live: boolean;
  /** Geändertes Ticket ans Live-Team schicken */
  onChange: (name: string, content: string) => void;
  /** Wird hochgezählt, wenn ein Ticket von aussen kam (Live-Team) */
  version: number;
  onError: (msg: string) => void;
}

export function ProjectBoard({ root, project, me, members, agents, live, onChange, version, onError }: Props) {
  const [files, setFiles] = useState<Files>({});
  const [remote, setRemote] = useState<BoardRemote | null>(null);
  const [busy, setBusy] = useState<"" | "holen" | "teilen">("");
  const [open, setOpen] = useState<string | null>(null);
  const filesRef = useRef(files);
  filesRef.current = files;

  const tickets = useMemo(() => boardTickets(files), [files]);
  const prefix = useMemo(() => boardProject(tickets, project), [tickets, project]);
  const people = useMemo(() => {
    const humans = [...new Set([me, ...members, ...tickets.map((x) => x.who).filter((w) => w && !agents.includes(w))].filter(Boolean))];
    return [...humans.map((name) => ({ name })), ...agents.filter((a) => !humans.includes(a)).map((name) => ({ name, agent: true }))];
  }, [me, members, agents, tickets]);

  const readLocal = () => invoke<Files>("board_read", { dir: root });
  useEffect(() => {
    void readLocal().then(setFiles, (e) => onError(String(e)));
    void invoke<BoardRemote>("board_remote", { dir: root, fetch: false }).then(setRemote, () => {});
  }, [root, version]);
  useEffect(() => { void sync(false, true); }, [root]);

  const save = async (name: string, content: string) => {
    await invoke("board_write", { dir: root, name, content });
    filesRef.current = { ...filesRef.current, [name]: content };
    setFiles(filesRef.current);
    onChange(name, content);
  };

  // Holen (und beim Teilen danach pushen). Hat inzwischen jemand anderes geteilt, einmal neu holen und nochmals versuchen.
  const sync = async (share: boolean, quiet = false) => {
    if (busy) return;
    setBusy(share ? "teilen" : "holen");
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        const r = await invoke<BoardRemote>("board_remote", { dir: root, fetch: true });
        if (!r.remote) { setRemote(r); if (!quiet) onError(t("Dieses Projekt ist noch nicht mit GitHub verbunden. Das Board liegt nur auf diesem Rechner.")); return; }
        const local = await readLocal();
        const m = merge(local, r.files, boardProject(boardTickets({ ...r.files, ...local }), project));
        for (const [name, content] of Object.entries(m.write)) await invoke("board_write", { dir: root, name, content });
        filesRef.current = m.files;
        setFiles(m.files);
        if (!share) { setRemote(r); return; }
        try {
          const head = await invoke<string>("board_publish", { dir: root, files: m.files, parent: r.head });
          setRemote({ remote: true, head, files: m.files });
          return;
        } catch (e) {
          if (attempt === 0 && String(e).includes("inzwischen-geaendert")) continue;
          throw e;
        }
      }
      onError(t("Jemand anderes teilt gerade auch. Versuch es gleich noch einmal."));
    } catch (e) {
      if (!quiet) onError(String(e));
    } finally {
      setBusy("");
    }
  };

  const todo = remote?.remote ? pending(files, remote.files) : 0;
  const state = !remote?.remote ? "off" : todo ? "todo" : live ? "live" : "ok";
  const label = !remote?.remote ? <>{t("Nur auf diesem Rechner")}</>
    : todo ? <><b>{todo === 1 ? t("1 Änderung") : t("{n} Änderungen", { n: todo })}</b> {t("noch nicht geteilt")}</>
    : live ? <>{t("Geteilt, live verbunden")}</> : <>{t("Geteilt")}</>;
  const hint = !remote?.remote ? t("Verbinde das Projekt mit GitHub, damit dein Team das Board sieht.")
    : t("Das Board liegt auf GitHub in einem eigenen Bereich neben dem Code (refs/lenzo/board). Branches und main bleiben davon unberührt.");

  const extra = (
    <>
      <span className={`board-sync ${state}`} title={hint}><span className="dot" aria-hidden="true" />{label}</span>
      <button disabled={!!busy || !remote?.remote} onClick={() => void sync(true)} title={t("Eigene Änderungen auf GitHub bringen")}>
        {busy === "teilen" ? <LoaderCircle size={13} className="spin" aria-hidden="true" /> : <Upload size={13} aria-hidden="true" />} {t("Teilen")}
      </button>
      <button disabled={!!busy || !remote?.remote} onClick={() => void sync(false)} title={t("Änderungen der anderen holen")}>
        {busy === "holen" ? <LoaderCircle size={13} className="spin" aria-hidden="true" /> : <Download size={13} aria-hidden="true" />} {t("Holen")}
      </button>
    </>
  );

  return (
    <>
      {!me && <p className="muted board-name-hint">{t("Trag unter Einstellungen deinen Namen ein, damit dein Team sieht, wer woran arbeitet.")}</p>}
      <TicketsBoard tickets={tickets} projects={[]} project="" onProject={() => {}} milestone="" onMilestone={() => {}}
        heading={t("Board")} showProject={false} people={people} me={me} extra={extra}
        onOpen={setOpen}
        onCreate={(title, status) => { const n = newBoardTicket(title, prefix, status, tickets); void save(n.name, n.content).catch((e) => onError(String(e))); }}
        onSet={(name, key, value) => { const md = filesRef.current[name]; if (md !== undefined) void save(name, touch(md, key, value)).catch((e) => onError(String(e))); }} />
      {open && files[open] !== undefined && (
        <TicketDetail key={open} md={files[open]} people={people.map((p) => p.name)}
          onClose={() => setOpen(null)}
          onSave={(md) => { setOpen(null); if (md !== files[open]) void save(open, md).catch((e) => onError(String(e))); }} />
      )}
    </>
  );
}

/** Ein Ticket bearbeiten: Titel, Status, Priorität, Wer und Beschreibung */
function TicketDetail({ md, people, onClose, onSave }: { md: string; people: string[]; onClose: () => void; onSave: (md: string) => void }) {
  const f = Object.fromEntries(splitFront(md).fields);
  const [title, setTitle] = useState(str(f.titel));
  const [status, setStatus] = useState(str(f.status) || "offen");
  const [prio, setPrio] = useState(str(f.prioritaet) || "mittel");
  const [who, setWho] = useState(str(f.wer));
  const [body, setBody] = useState(splitFront(md).body.replace(/^\n/, ""));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, []);
  const done = () => {
    let next = md;
    const now = new Date();
    const set = (key: string, before: string, after: string) => { if (before !== after) next = touch(next, key, after, now); };
    set("titel", str(f.titel), title.trim() || str(f.titel));
    set("status", str(f.status) || "offen", status);
    set("prioritaet", str(f.prioritaet) || "mittel", prio);
    set("wer", str(f.wer), who);
    if (body !== splitFront(md).body.replace(/^\n/, "")) next = touch(withBody(next, `\n${body}`), "geaendert", now.toISOString(), now);
    onSave(next);
  };
  return (
    <div className="ask-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) done(); }}>
      <form className="ask board-detail" role="dialog" aria-modal="true" aria-label={str(f.id)} onSubmit={(e) => { e.preventDefault(); done(); }}>
        <small className="muted">{str(f.id)}</small>
        <label>{t("Titel")}<input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="row">
          <label>{t("Status")}<select value={status} onChange={(e) => setStatus(e.target.value as Status)}>{STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
          <label>{t("Priorität")}<select value={prio} onChange={(e) => setPrio(e.target.value)}>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          <label>{t("Wer")}<select value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">{t("niemand")}</option>
            {[...new Set([...people, ...(who ? [who] : [])])].map((n) => <option key={n} value={n}>{n}</option>)}
          </select></label>
        </div>
        <label>{t("Beschreibung")}<textarea value={body} placeholder={t("Ziel, Akzeptanzkriterien, Notizen …")} onChange={(e) => setBody(e.target.value)} /></label>
        <div className="ask-actions">
          <button type="button" onClick={onClose}>{t("Abbrechen")}</button>
          <button type="submit" className="primary-btn">{t("Fertig")}</button>
        </div>
      </form>
    </div>
  );
}
