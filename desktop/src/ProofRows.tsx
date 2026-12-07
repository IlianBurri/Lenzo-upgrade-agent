// Auf der Karte zum Übernehmen: was Lenzo selbst geprüft hat, was jemand beim Gegenlesen fand und was laut Agent offen bleibt.
import { useState } from "react";
import { Check, CircleAlert, CircleDashed, LoaderCircle, TriangleAlert } from "lucide-react";
import type { CopyChanges } from "./workCopy";
import { fixPrompt, loadRule, proofText, repairPrompt, repairShown, writeTestsPrompt } from "./proof";
import type { ProofHandle } from "./useProof";

const ICON = { gut: Check, rot: TriangleAlert, vorher: TriangleAlert, laeuft: LoaderCircle, fragen: CircleAlert, unklar: CircleDashed, keine: CircleDashed, pakete: CircleDashed } as const;

export function ProofRows({ proof: h, changes, root, name, busy, onAsk }: {
  proof: ProofHandle; changes: CopyChanges; root: string; name: string;
  /** Der Agent arbeitet gerade */
  busy: boolean;
  /** `shown`: kürzerer Text fürs Gespräch */
  onAsk: (text: string, shown?: string) => void;
}) {
  const { kept } = h;
  const p = kept.proof?.tree === changes.tree ? kept.proof : null;
  const r = kept.review?.tree === changes.tree ? kept.review : null;
  const [more, setMore] = useState(false);
  const [command, setCommand] = useState<string | null>(null);
  const t = p && proofText(p);
  // Grün ohne einen einzigen Test ist kein grünes Häkchen wert
  const look = !p ? "keine" : p.state === "gut" && p.passed === 0 ? "keine" : p.state;
  const Icon = ICON[look];
  const edit = () => setCommand(loadRule(root).own || p?.check?.command || "");
  return (
    <ul className="proof">
      <li className={`proof-row is-${look}`} aria-live="polite">
        <Icon size={15} aria-hidden="true" className={look === "laeuft" ? "spin" : undefined} />
        <div>
          <b>{t?.title ?? "Noch nicht geprüft"}</b>
          <span className="muted">{t?.note ?? "Lenzo hat diesen Stand noch nicht getestet."}</span>
          {p?.state === "fragen" && p.check && (
            <pre className="proof-cmd">{p.check.command}{p.check.scripts.map(([n, s]) => `\n  ${n}: ${s}`).join("")}</pre>
          )}
          {more && p?.output && <pre className="proof-out" tabIndex={0}>{p.output}</pre>}
          {command !== null && (
            <form className="proof-edit" onSubmit={(e) => { e.preventDefault(); h.setCommand(changes, command); setCommand(null); }}>
              <input autoFocus value={command} placeholder="npm test" aria-label="Befehl zum Prüfen" onChange={(e) => setCommand(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setCommand(null); } }} />
              <button type="submit">{command.trim() ? "Speichern und prüfen" : "Wieder selbst erkennen"}</button>
              <button type="button" onClick={() => setCommand(null)}>Abbrechen</button>
            </form>
          )}
          {command === null && p?.state !== "laeuft" && (
            <div className="proof-do">
              {p?.state === "fragen" && <><button type="button" onClick={() => h.allow(changes, true)}>In diesem Projekt erlauben</button><button type="button" onClick={() => h.allow(changes, false)}>Nur dieses Mal</button></>}
              {!p && <button type="button" onClick={() => void h.check(changes)}>Prüfen</button>}
              {p?.state === "rot" && <button type="button" disabled={busy} onClick={() => onAsk(repairPrompt(p), repairShown(p))}>{name} beheben lassen</button>}
              {p?.state === "keine" && <button type="button" disabled={busy} onClick={() => onAsk(writeTestsPrompt)}>{name} Tests schreiben lassen</button>}
              {p?.output && <button type="button" className="proof-link" aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Ausgabe ausblenden" : "Ausgabe"}</button>}
              {p && ["rot", "vorher", "unklar"].includes(p.state) && <button type="button" className="proof-link" onClick={() => void h.check(changes, p.check?.key)}>Nochmals prüfen</button>}
              {p && p.state !== "pakete" && <button type="button" className="proof-link" onClick={edit}>{p.state === "keine" ? "Befehl eintragen" : "Befehl ändern"}</button>}
            </div>
          )}
        </div>
      </li>
      {r && (
        <li className={`proof-row is-${r.state === "laeuft" ? "laeuft" : r.state === "fehler" ? "unklar" : r.findings.length ? "vorher" : "gut"}`} aria-live="polite">
          {r.state === "laeuft" ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : r.state === "fehler" ? <CircleDashed size={15} aria-hidden="true" /> : r.findings.length ? <TriangleAlert size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
          <div>
            <b>{r.state === "laeuft" ? `${r.by} liest gegen…` : r.state === "fehler" ? "Gegenlesen hat nicht geklappt" : `Von ${r.by} gegengelesen`}</b>
            {(r.note || (r.state === "fertig" && !r.findings.length)) && <span className="muted">{[r.state === "fertig" && !r.findings.length ? "Keine Einwände." : "", r.note].filter(Boolean).join(" ")}</span>}
            {r.findings.length > 0 && <ul className="proof-list">{r.findings.map((f, i) => <li key={i}>{f.where && <code>{f.where}</code>} {f.text}</li>)}</ul>}
            {r.findings.length > 0 && <div className="proof-do"><button type="button" disabled={busy} onClick={() => onAsk(fixPrompt(r))}>{name} beheben lassen</button></div>}
          </div>
        </li>
      )}
      {kept.open.length > 0 && (
        <li className="proof-row is-offen">
          <CircleAlert size={15} aria-hidden="true" />
          <div><b>Offen laut {name}</b>{kept.open.length === 1 ? <span className="muted">{kept.open[0]}</span> : <ul className="proof-list">{kept.open.map((o, i) => <li key={i}>{o}</li>)}</ul>}</div>
        </li>
      )}
    </ul>
  );
}
