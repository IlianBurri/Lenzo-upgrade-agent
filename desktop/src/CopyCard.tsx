// Karte unter der letzten Antwort: was der Agent in seiner Arbeitskopie geändert hat, mit Vergleich, dem Ergebnis der Prüfung
// (ProofRows.tsx), «Übernehmen» und «Verwerfen».
// Passt es nicht mehr zum Projekt, bleibt das Projekt unberührt und der Agent gleicht seine Änderungen an.
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, GitMerge, LoaderCircle, MessageSquare, TriangleAlert } from "lucide-react";
import { DiffLines } from "./DiffLines";
import { notesLabel, notesPrompt, notesShown, sameLine, type LineNote } from "./diffNotes";
import { catchUpCopy, copyDiff, discardCopy, takeCopy, type CopyChanges } from "./workCopy";
import { ProofRows } from "./ProofRows";
import { TryRow } from "./TryRow";
import { failed } from "./tester";
import type { ProofHandle } from "./useProof";
import { ask } from "./Ask";
import { t } from "./i18n";

const filesLabel = (n: number) => (n === 1 ? t("1 Datei") : t("{n} Dateien", { n }));

const SHOWN = 6;
const kept = new Map<string, { tree: string; notes: LineNote[] }>();
const keptNotes = (root: string, agent: string, tree: string) => { const k = kept.get(`${root}:${agent}`); return k?.tree === tree ? k.notes : []; };

export function CopyCard({ root, agent, name, changes, task, proof, working, onAsk, onNotes, onTaken, onDiscarded, onCaughtUp, reload, show, onShown }: {
  root: string; agent: string; name: string; changes: CopyChanges;
  /** Deine letzten Aufträge an den Agenten */
  task: string;
  proof: ProofHandle;
  /** Der Agent arbeitet gerade: dann nichts an ihn schicken */
  working: boolean;
  onAsk: (text: string, shown?: string) => void;
  /** Kommentare zu einzelnen Zeilen: kommen von dir, nicht von Lenzo */
  onNotes: (text: string, shown: string) => boolean;
  onTaken: (files: number) => void; onDiscarded: () => void;
  /** Der neue Stand liegt in der Kopie: jetzt soll der Agent angleichen */
  onCaughtUp: (conflicts: string[]) => void;
  reload: () => Promise<unknown>;
  /** Diese Datei öffnen (Klick bei den Schritten im Chat) */
  show?: { path: string; n: number } | null;
  /** Erledigt: sonst spränge die Karte nach jedem Auftrag wieder dorthin */
  onShown?: () => void;
}) {
  const [open, setOpen] = useState("");
  const [diff, setDiff] = useState("");
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState("");
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [error, setError] = useState("");
  // Kommentare gehören zu genau diesem Stand. Sie bleiben, auch wenn die Karte zwischendurch verschwindet.
  const [notes, setNotesRaw] = useState<LineNote[]>(() => keptNotes(root, agent, changes.tree));
  const setNotes = (n: LineNote[]) => { kept.set(`${root}:${agent}`, { tree: changes.tree, notes: n }); setNotesRaw(n); };
  useEffect(() => { setConflicts([]); setError(""); setOpen(""); setNotesRaw(keptNotes(root, agent, changes.tree)); }, [changes.tree]);
  useEffect(() => {
    if (!open) return;
    let gone = false;
    setDiff("");
    copyDiff(root, agent, changes.tree, open).then((d) => { if (!gone) setDiff(d || "Kein lesbarer Unterschied."); }, (e) => { if (!gone) setDiff(String(e)); });
    return () => { gone = true; };
  }, [open, changes.tree]);
  const box = useRef<HTMLElement>(null);
  useEffect(() => { if (conflicts.length) box.current?.scrollIntoView({ block: "nearest" }); }, [conflicts]);
  useEffect(() => {
    if (!show) return;
    onShown?.();
    if (!changes.files.some((f) => f.path === show.path)) return;
    setOpen(show.path);
    if (changes.files.findIndex((f) => f.path === show.path) >= SHOWN) setAll(true);
    requestAnimationFrame(() => [...box.current?.querySelectorAll<HTMLElement>(".copy-file") ?? []].find((e) => e.title === show.path)?.scrollIntoView({ block: "start" }));
  }, [show]);
  const act = async (what: string, fn: () => Promise<void>) => {
    setBusy(what); setError("");
    try { await fn(); } catch (e) { setError(String(e)); await reload(); }
    setBusy("");
  };
  const take = () => act("take", async () => {
    const c = await takeCopy(root, agent, changes.tree);
    setConflicts(c);
    if (!c.length) onTaken(changes.files.length);
  });
  const discard = async () => {
    if (!(await ask(t("Die Änderungen von {name} an {files} verwerfen? Dein Projekt bleibt, wie es ist.", { name, files: filesLabel(changes.files.length) }), { danger: true, ok: t("Verwerfen") }))) return;
    void act("discard", async () => { await discardCopy(root, agent); onDiscarded(); });
  };
  const red = (proof.kept.proof?.tree === changes.tree && proof.kept.proof.state === "rot") || (proof.kept.test?.tree === changes.tree && failed(proof.kept.test).length > 0);
  const review = proof.kept.review?.tree === changes.tree ? proof.kept.review.state : null;
  const files = all ? changes.files : changes.files.slice(0, SHOWN);
  return (
    <section ref={box} className={`copy-card${conflicts.length ? " conflict" : ""}`} aria-label={t("Änderungen von {name}", { name })}>
      <header><GitMerge size={15} aria-hidden="true" /><b>{t("{files} geändert", { files: filesLabel(changes.files.length) })}</b><span className="muted">{t("noch nicht im Projekt")}</span></header>
      <ul>
        {files.map((f) => (
          <li key={f.path}>
            <button type="button" className="copy-file" aria-expanded={open === f.path} title={f.path} onClick={() => setOpen(open === f.path ? "" : f.path)}>
              <ChevronDown size={13} aria-hidden="true" className="copy-caret" /><span className="copy-path">{f.path}</span>
              {notes.some((n) => n.path === f.path) && <small className="copy-notes">{notesLabel(notes.filter((n) => n.path === f.path).length)}</small>}
              {f.status !== "geändert" && <small className="muted">{f.status}</small>}
              {f.added !== null && <small className="plus">+{f.added}</small>}{f.removed !== null && <small className="minus">−{f.removed}</small>}
            </button>
            {open === f.path && <DiffLines path={f.path} diff={diff || t("Lädt…")} notes={notes} onNote={(n) => setNotes([...notes.filter((x) => !sameLine(x, n)), n])} onRemove={(n) => setNotes(notes.filter((x) => !sameLine(x, n)))} />}
          </li>
        ))}
      </ul>
      {changes.files.length > SHOWN && <button type="button" className="copy-all" onClick={() => setAll(!all)}>{all ? "Weniger zeigen" : `${changes.files.length - SHOWN} weitere zeigen`}</button>}
      <ProofRows proof={proof} changes={changes} root={root} name={name} busy={working} onAsk={onAsk}>
        <TryRow root={root} agent={agent} name={name} changes={changes} task={task} proof={proof} busy={working} onAsk={onAsk} />
      </ProofRows>
      {error && <p className="copy-error" role="alert">{error}</p>}
      {conflicts.length > 0 ? (
        <div className="copy-conflict" role="status">
          <p><TriangleAlert size={14} aria-hidden="true" /><span>{t("Dieselben Stellen sind im Projekt inzwischen anders:")} <b>{conflicts.join(", ")}</b>. {t("Es wurde nichts übernommen.")}</span></p>
          <div className="copy-actions">
            <button type="button" className="primary-btn" disabled={!!busy} onClick={() => void act("catch", async () => onCaughtUp(await catchUpCopy(root, agent)))}>{busy === "catch" && <LoaderCircle size={14} className="spin" aria-hidden="true" />}{t("{name} anpassen lassen", { name })}</button>
            <button type="button" disabled={!!busy} title={t("Wenn du die Stelle im Projekt selbst angepasst hast")} onClick={() => void take()}>{t("Nochmals versuchen")}</button>
            <button type="button" disabled={!!busy} onClick={discard}>Verwerfen</button>
          </div>
        </div>
      ) : (
        <div className="copy-actions">
          {notes.length > 0 && <button type="button" className="primary-btn with-icon" disabled={!!busy || working} onClick={() => { if (onNotes(notesPrompt(notes), notesShown(notes))) setNotes([]); }}><MessageSquare size={14} aria-hidden="true" />{notesLabel(notes.length)} an {name} schicken</button>}
          <button type="button" className={`${red || notes.length ? "" : "primary-btn "}with-icon`} disabled={!!busy} onClick={() => void take()}>{busy === "take" ? <LoaderCircle size={14} className="spin" aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}{red ? t("Trotzdem übernehmen") : t("Übernehmen")}</button>
          {review !== "fertig" && <button type="button" disabled={!!busy || review === "laeuft"} title={t("Ein anderer Agent liest die Änderungen und ändert nichts. Das verbraucht etwas vom Abo.")} onClick={() => void proof.review(changes)}>{t("Gegenlesen lassen")}</button>}
          <button type="button" disabled={!!busy} onClick={discard}>Verwerfen</button>
        </div>
      )}
    </section>
  );
}
