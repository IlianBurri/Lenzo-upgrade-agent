// Reiter «Board» im Projekt: gemeinsames Kanban für das Team (Regeln in board.ts, Speichern und Teilen in board.rs).
// Jede Änderung geht sofort an verbundene Mitglieder im Live-Team. «Teilen» bringt sie über die Referenz «refs/lenzo/board»
// auf GitHub, «Holen» die der anderen. Beim Öffnen holt das Board einmal leise.
import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "./invoke";
import { Check, CircleHelp, Download, Lightbulb, LoaderCircle, Play, Upload, X } from "lucide-react";
import { DECISIONS, TicketsBoard, WhoChip } from "./TicketsBoard";
import { PARTS, boardProject, boardTickets, canFinish, isDecision, merge, newAssumption, newBoardTicket, pending, readParts, touch, writeParts, type BoardRemote, type Files, type Parts } from "./board";
import { busyAgents, cardAgent, doneCard, resetCard, type CardAgent } from "./boardAgent";
import { PRIORITIES, STATUSES, splitFront, str, withBody, type Status, type Ticket } from "./tickets";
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
  /** Karte an einen Agenten geben (startet den Auftrag) */
  onGive?: (name: string, agent: string) => void;
  /** Gespräch mit dem Agenten öffnen */
  onOpenAgent?: (agent: string) => void;
}

export function ProjectBoard({ root, project, me, members, agents, live, onChange, version, onError, onGive, onOpenAgent }: Props) {
  const [files, setFiles] = useState<Files>({});
  const [remote, setRemote] = useState<BoardRemote | null>(null);
  const [busy, setBusy] = useState<"" | "holen" | "teilen">("");
  // Offene Karte; «finish»: sie wurde nach Erledigt gezogen, es fehlt aber noch der Entscheid
  const [open, setOpen] = useState<string | null>(null);
  const [giving, setGiving] = useState<string | null>(null);
  const [finish, setFinish] = useState(false);
  const filesRef = useRef(files);
  filesRef.current = files;

  const tickets = useMemo(() => boardTickets(files), [files]);
  const prefix = useMemo(() => boardProject(tickets, project), [tickets, project]);
  const people = useMemo(() => {
    const humans = [...new Set([me, ...members, ...tickets.map((x) => x.who).filter((w) => w && !agents.includes(w))].filter(Boolean))];
    return [...humans.map((name) => ({ name })), ...agents.filter((a) => !humans.includes(a)).map((name) => ({ name, agent: true }))];
  }, [me, members, agents, tickets]);

  const busyNow = useMemo(() => busyAgents(files), [files]);

  // Stand des Agenten auf der Karte: arbeitet, wartet aufs Abnehmen oder hat eine Frage
  const badge = (tk: Ticket) => {
    const md = files[tk.path];
    const a = md === undefined ? null : cardAgent(md);
    return a?.stand ? <StandChip a={a} me={me} /> : null;
  };
  const after = (tk: Ticket) => {
    const md = files[tk.path];
    if (!onGive || !agents.length || md === undefined || cardAgent(md).stand || (tk.status !== "offen" && tk.status !== "backlog")) return null;
    if (giving !== tk.path) return <button className="board-give" onClick={() => setGiving(tk.path)}><Play size={11} aria-hidden="true" /> {t("An Agent geben")}</button>;
    return (
      <div className="board-give-list" role="group" aria-label={t("An welchen Agenten?")}>
        {agents.map((a) => (
          <button key={a} disabled={busyNow.has(a)} title={busyNow.has(a) ? t("{name} hat schon eine Karte", { name: a }) : undefined}
            onClick={() => { setGiving(null); onGive(tk.path, a); }}><WhoChip name={a} /></button>
        ))}
        <button className="icon-btn" aria-label={t("Abbrechen")} onClick={() => setGiving(null)}><X size={12} /></button>
      </div>
    );
  };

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
        heading={t("Board")} showProject={false} people={people} me={me} extra={extra} badge={badge} after={after}
        assumptions
        onOpen={(name) => { setFinish(false); setOpen(name); }}
        onCreate={(title, status, kind) => {
          const n = kind === "annahme" ? newAssumption(title, prefix, status === "erledigt" ? "offen" : status, tickets) : newBoardTicket(title, prefix, status, tickets);
          void save(n.name, n.content).catch((e) => onError(String(e)));
        }}
        onSet={(name, key, value) => {
          const md = filesRef.current[name];
          if (md === undefined) return;
          // Eine Annahme ist erst erledigt, wenn ihr entschieden habt, wie es weitergeht
          if (key === "status" && value === "erledigt" && !canFinish(md)) { setFinish(true); setOpen(name); return; }
          // Nach «Erledigt» geschoben: der Stand des Agenten fällt weg
          const next = key === "status" && value === "erledigt" && cardAgent(md).stand ? doneCard(md) : touch(md, key, value);
          void save(name, next).catch((e) => onError(String(e)));
        }} />
      {open && files[open] !== undefined && (
        <TicketDetail key={open} md={files[open]} people={people.map((p) => p.name)} me={me} finish={finish}
          onAgent={(what) => {
            const md = files[open], name = open;
            setOpen(null);
            if (what === "chat") { onOpenAgent?.(str(Object.fromEntries(splitFront(md).fields).wer)); return; }
            void save(name, resetCard(md)).catch((e) => onError(String(e)));
          }}
          onClose={() => setOpen(null)}
          onSave={(md) => { setOpen(null); if (md !== files[open]) void save(open, md).catch((e) => onError(String(e))); }} />
      )}
    </>
  );
}

/** Eine Karte bearbeiten: Tickets, Annahmen und Agentenstand */
function TicketDetail({ md, people, me, finish, onClose, onSave, onAgent }: { md: string; people: string[]; me: string; finish: boolean; onClose: () => void; onSave: (md: string) => void; onAgent: (what: "chat" | "zuruecksetzen") => void }) {
  const agent = cardAgent(md);
  const f = Object.fromEntries(splitFront(md).fields);
  const firstBody = splitFront(md).body.replace(/^\n/, "");
  const firstParts = readParts(firstBody);
  const [kind, setKind] = useState(str(f.art).toLowerCase() === "annahme" ? "annahme" : "ticket");
  const [title, setTitle] = useState(str(f.titel));
  const [status, setStatus] = useState(finish ? "erledigt" : str(f.status) || "offen");
  const [prio, setPrio] = useState(str(f.prioritaet) || "mittel");
  const [who, setWho] = useState(str(f.wer));
  const [body, setBody] = useState(firstBody);
  const [parts, setParts] = useState<Parts>(firstParts.parts);
  const [rest, setRest] = useState(firstParts.rest);
  const [decision, setDecision] = useState(isDecision(str(f.entscheid)) ? str(f.entscheid) : "");
  const [missing, setMissing] = useState(finish);
  const assumption = kind === "annahme";
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, []);
  const done = (to: string = status) => {
    // Eine Annahme ist erst erledigt, wenn ihr entschieden habt: Karte offen lassen und den Entscheid verlangen
    if (assumption && to === "erledigt" && !decision) { setStatus(to); setMissing(true); return; }
    let next = md;
    const now = new Date();
    const set = (key: string, before: string, after: string) => { if (before !== after) next = touch(next, key, after, now); };
    set("art", str(f.art), assumption ? "annahme" : "");
    set("titel", str(f.titel), title.trim() || str(f.titel));
    set("status", str(f.status) || "offen", to);
    set("prioritaet", str(f.prioritaet) || "mittel", prio);
    set("wer", str(f.wer), who);
    set("entscheid", str(f.entscheid), assumption ? decision : str(f.entscheid));
    // Text: bei Annahmen aus den Abschnitten, sonst die Beschreibung
    const text = assumption ? writeParts(parts, rest) : `\n${body}`;
    const changed = assumption ? text !== writeParts(firstParts.parts, firstParts.rest) || str(f.art).toLowerCase() !== "annahme" : body !== firstBody;
    if (changed) next = touch(withBody(next, text), "geaendert", now.toISOString(), now);
    // Erledigt: der Stand des Agenten fällt weg
    if (to === "erledigt" && cardAgent(next).stand) next = doneCard(next, now);
    onSave(next);
  };
  const partLabel: Record<string, string> = { glaube: t("Wir glauben"), test: t("So prüfen wir"), kriterium: t("Bestätigt, wenn"), ergebnis: t("Ergebnis") };
  const partHint: Record<string, string> = { glaube: t("Was nehmt ihr an? Zum Beispiel: Schüler zahlen 2 Franken für eine Vorbestellung."), test: t("Wie findet ihr es heraus? Umfrage, Interview, Prototyp …"), kriterium: t("Ab wann gilt es als bestätigt? Zum Beispiel: mindestens 40 % sagen ja."), ergebnis: t("Was ist herausgekommen?") };
  return (
    <div className="ask-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) done(); }}>
      <form className="ask board-detail" role="dialog" aria-modal="true" aria-label={str(f.id)} onSubmit={(e) => { e.preventDefault(); done(); }}>
        <div className="board-detail-top">
          <small className="muted">{str(f.id)}</small>
          <div className="segmented kind-pick" role="group" aria-label={t("Art der Karte")}>
            <button type="button" className={!assumption ? "on" : ""} aria-pressed={!assumption} onClick={() => setKind("ticket")}>{t("Ticket")}</button>
            <button type="button" className={assumption ? "on" : ""} aria-pressed={assumption} onClick={() => { if (!assumption && body.trim() && !rest) setRest(body.trim()); setKind("annahme"); }}><Lightbulb size={12} aria-hidden="true" /> {t("Annahme")}</button>
          </div>
        </div>
        {agent.stand && (
          <div className="board-agent-row">
            <StandChip a={agent} me={me} />
            <span className="spacer" />
            {agent.at === me && <button type="button" onClick={() => onAgent("chat")}>{t("Zum Agenten")}</button>}
            {agent.stand === "wartet" && agent.at === me && <button type="button" onClick={() => done("erledigt")}>{t("Abnehmen")}</button>}
            <button type="button" title={t("Zurück nach «Offen». Der Stand des Agenten verschwindet von der Karte.")} onClick={() => onAgent("zuruecksetzen")}>{t("Zurücksetzen")}</button>
          </div>
        )}
        <label>{t("Titel")}<input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="row">
          <label>{t("Status")}<select value={status} onChange={(e) => setStatus(e.target.value as Status)}>{STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
          <label>{t("Priorität")}<select value={prio} onChange={(e) => setPrio(e.target.value)}>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          <label>{t("Wer")}<select value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">{t("niemand")}</option>
            {[...new Set([...people, ...(who ? [who] : [])])].map((n) => <option key={n} value={n}>{n}</option>)}
          </select></label>
        </div>
        {assumption ? (
          <>
            {PARTS.map((p) => (
              <label key={p.id} className="part">{partLabel[p.id]}
                <textarea rows={2} value={parts[p.id]} placeholder={partHint[p.id]} onChange={(e) => setParts({ ...parts, [p.id]: e.target.value })} />
              </label>
            ))}
            {rest && <label className="part">{t("Notizen")}<textarea rows={2} value={rest} onChange={(e) => setRest(e.target.value)} /></label>}
            <fieldset className={`decision${missing && !decision ? " missing" : ""}`}>
              <legend>{t("Entscheid")}</legend>
              <div className="segmented" role="radiogroup" aria-label={t("Entscheid")}>
                {DECISIONS.map((d) => (
                  <button key={d.id} type="button" role="radio" aria-checked={decision === d.id} className={decision === d.id ? `on ${d.id}` : ""}
                    onClick={() => setDecision(decision === d.id ? "" : d.id)}>{d.label}</button>
                ))}
              </div>
              {missing && !decision && <small className="decision-hint">{t("Wählt zuerst einen Entscheid, dann kommt die Annahme nach «Erledigt».")}</small>}
            </fieldset>
          </>
        ) : (
          <label>{t("Beschreibung")}<textarea value={body} placeholder={t("Ziel, Akzeptanzkriterien, Notizen …")} onChange={(e) => setBody(e.target.value)} /></label>
        )}
        <div className="ask-actions">
          <button type="button" onClick={onClose}>{t("Abbrechen")}</button>
          <button type="submit" className="primary-btn">{t("Fertig")}</button>
        </div>
      </form>
    </div>
  );
}

/** Stand des Agenten in einem Wort, mit dem Rechner, auf dem er läuft, wenn es nicht deiner ist */
function StandChip({ a, me }: { a: CardAgent; me: string }) {
  const mine = a.at === me;
  if (a.stand === "arbeitet") return <span className="board-stand arbeitet"><LoaderCircle size={11} className="spin" aria-hidden="true" />{mine ? t("Arbeitet") : t("Arbeitet · bei {name}", { name: a.at })}</span>;
  if (a.stand === "frage") return <span className="board-stand frage"><CircleHelp size={11} aria-hidden="true" />{mine ? t("Braucht dich · hat eine Frage") : t("Hat eine Frage an {name}", { name: a.at })}</span>;
  const tests = a.tests === "gut" ? t(" · Tests grün") : a.tests === "rot" ? t(" · Tests rot") : "";
  return <span className={`board-stand wartet${a.tests === "rot" ? " rot" : ""}`}><Check size={11} aria-hidden="true" />{mine ? t("Wartet auf dich") : t("Wartet auf {name}", { name: a.at })}{tests}</span>;
}
