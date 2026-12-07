// Karte unter der letzten Antwort: was der Agent in seiner Arbeitskopie geändert hat, mit Vergleich, dem Ergebnis der Prüfung
// (ProofRows.tsx), «Übernehmen» und «Verwerfen».
// Passt es nicht mehr zum Projekt, bleibt das Projekt unberührt und der Agent gleicht seine Änderungen an.
import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, GitMerge, LoaderCircle, TriangleAlert } from "lucide-react";
import { diffKind } from "./git";
import { catchUpCopy, copyDiff, discardCopy, filesLabel, takeCopy, type CopyChanges } from "./workCopy";
import { ProofRows } from "./ProofRows";
import type { ProofHandle } from "./useProof";

const SHOWN = 6;

export function CopyCard({ root, agent, name, changes, proof, working, onAsk, onTaken, onDiscarded, onCaughtUp, reload }: {
  root: string; agent: string; name: string; changes: CopyChanges;
  proof: ProofHandle;
  /** Der Agent arbeitet gerade: dann nichts an ihn schicken */
  working: boolean;
  onAsk: (text: string, shown?: string) => void;
  onTaken: (files: number) => void; onDiscarded: () => void;
  /** Der neue Stand liegt in der Kopie: jetzt soll der Agent angleichen */
  onCaughtUp: (conflicts: string[]) => void;
  reload: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState("");
  const [diff, setDiff] = useState("");
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState("");
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [error, setError] = useState("");
  useEffect(() => { setConflicts([]); setError(""); setOpen(""); }, [changes.tree]);
  useEffect(() => {
    if (!open) return;
    let gone = false;
    setDiff("");
    copyDiff(root, agent, changes.tree, open).then((d) => { if (!gone) setDiff(d || "Kein lesbarer Unterschied."); }, (e) => { if (!gone) setDiff(String(e)); });
    return () => { gone = true; };
  }, [open, changes.tree]);
  const box = useRef<HTMLElement>(null);
  useEffect(() => { if (conflicts.length) box.current?.scrollIntoView({ block: "nearest" }); }, [conflicts]);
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
  const discard = () => {
    if (!confirm(`Die Änderungen von ${name} an ${filesLabel(changes.files.length)} verwerfen? Dein Projekt bleibt, wie es ist.`)) return;
    void act("discard", async () => { await discardCopy(root, agent); onDiscarded(); });
  };
  const red = proof.kept.proof?.tree === changes.tree && proof.kept.proof.state === "rot";
  const review = proof.kept.review?.tree === changes.tree ? proof.kept.review.state : null;
  const files = all ? changes.files : changes.files.slice(0, SHOWN);
  return (
    <section ref={box} className={`copy-card${conflicts.length ? " conflict" : ""}`} aria-label={`Änderungen von ${name}`}>
      <header><GitMerge size={15} aria-hidden="true" /><b>{filesLabel(changes.files.length)} geändert</b><span className="muted">noch nicht im Projekt</span></header>
      <ul>
        {files.map((f) => (
          <li key={f.path}>
            <button type="button" className="copy-file" aria-expanded={open === f.path} title={f.path} onClick={() => setOpen(open === f.path ? "" : f.path)}>
              <ChevronDown size={13} aria-hidden="true" className="copy-caret" /><span className="copy-path">{f.path}</span>
              {f.status !== "geändert" && <small className="muted">{f.status}</small>}
              {f.added !== null && <small className="plus">+{f.added}</small>}{f.removed !== null && <small className="minus">−{f.removed}</small>}
            </button>
            {open === f.path && <div className="git-diff"><pre>{(diff || "Lädt…").split("\n").filter((l) => !/^(diff|index|---|\+\+\+) /.test(l)).map((l, i) => <span key={i} className={`d-${diffKind(l)}`}>{l || " "}{"\n"}</span>)}</pre></div>}
          </li>
        ))}
      </ul>
      {changes.files.length > SHOWN && <button type="button" className="copy-all" onClick={() => setAll(!all)}>{all ? "Weniger zeigen" : `${changes.files.length - SHOWN} weitere zeigen`}</button>}
      <ProofRows proof={proof} changes={changes} root={root} name={name} busy={working} onAsk={onAsk} />
      {error && <p className="copy-error" role="alert">{error}</p>}
      {conflicts.length > 0 ? (
        <div className="copy-conflict" role="status">
          <p><TriangleAlert size={14} aria-hidden="true" /><span>Dieselben Stellen sind im Projekt inzwischen anders: <b>{conflicts.join(", ")}</b>. Es wurde nichts übernommen.</span></p>
          <div className="copy-actions">
            <button type="button" className="primary-btn" disabled={!!busy} onClick={() => void act("catch", async () => onCaughtUp(await catchUpCopy(root, agent)))}>{busy === "catch" && <LoaderCircle size={14} className="spin" aria-hidden="true" />}{name} anpassen lassen</button>
            <button type="button" disabled={!!busy} title="Wenn du die Stelle im Projekt selbst angepasst hast" onClick={() => void take()}>Nochmals versuchen</button>
            <button type="button" disabled={!!busy} onClick={discard}>Verwerfen</button>
          </div>
        </div>
      ) : (
        <div className="copy-actions">
          <button type="button" className={`${red ? "" : "primary-btn "}with-icon`} disabled={!!busy} onClick={() => void take()}>{busy === "take" ? <LoaderCircle size={14} className="spin" aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}{red ? "Trotzdem übernehmen" : "Übernehmen"}</button>
          {review !== "fertig" && <button type="button" disabled={!!busy || review === "laeuft"} title="Ein anderer Agent liest die Änderungen und ändert nichts. Das verbraucht etwas vom Abo." onClick={() => void proof.review(changes)}>Gegenlesen lassen</button>}
          <button type="button" disabled={!!busy} onClick={discard}>Verwerfen</button>
        </div>
      )}
    </section>
  );
}
