// Vergleich einer Datei auf der Karte eines Agenten. Ein Klick auf eine Zeile öffnet darunter ein Feld für einen Kommentar.
import { Fragment, useMemo, useState } from "react";
import { X } from "lucide-react";
import { diffRows, sameLine, type DiffRow, type LineNote } from "./diffNotes";
import { t } from "./i18n";

export function DiffLines({ path, diff, notes, onNote, onRemove }: { path: string; diff: string; notes: LineNote[]; onNote: (n: LineNote) => void; onRemove: (n: LineNote) => void }) {
  const rows = useMemo(() => diffRows(diff), [diff]);
  const [at, setAt] = useState<number | null>(null);
  const [text, setText] = useState("");
  const place = (r: DiffRow) => ({ path, line: r.line!, removed: r.kind === "del" });
  const open = (i: number) => { setAt(i); setText(notes.find((n) => sameLine(n, place(rows[i])))?.text ?? ""); };
  const save = (r: DiffRow) => { if (text.trim()) onNote({ ...place(r), code: r.text.slice(1), text: text.trim() }); setAt(null); };
  return (
    <div className="git-diff diff-lines">
      <div className="diff-table">
        {rows.map((r, i) => {
          if (r.line === null) return <div key={i} className={`diff-row d-${r.kind}`}><i /><code>{r.text || " "}</code></div>;
          const note = notes.find((n) => sameLine(n, place(r)));
          return (
            <Fragment key={i}>
              {/* Text markieren soll weiter gehen: nur ein Klick ohne Auswahl öffnet das Feld */}
              <div className={`diff-row d-${r.kind} can-note`} onClick={() => { if (!getSelection()?.toString()) open(i); }}>
                <button type="button" aria-label={`Zeile ${r.line} kommentieren`} title="Kommentieren" onClick={(e) => { e.stopPropagation(); open(i); }}>{r.line}</button><code>{r.text || " "}</code>
              </div>
              {at === i ? (
                <form className="diff-note" onSubmit={(e) => { e.preventDefault(); save(r); }}>
                  <textarea autoFocus rows={2} value={text} placeholder={t("Was soll hier anders sein?")} aria-label={t("Kommentar zu Zeile {n}", { n: r.line })} onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); save(r); }
                      if (e.key === "Escape") { e.stopPropagation(); setAt(null); }
                    }} />
                  <div><button type="submit" className="primary-btn" disabled={!text.trim()}>Merken</button><button type="button" onClick={() => setAt(null)}>Abbrechen</button></div>
                </form>
              ) : note && (
                <div className="diff-note saved">
                  <button type="button" className="diff-note-text" title="Bearbeiten" onClick={() => open(i)}>{note.text}</button>
                  <button type="button" className="icon-btn" aria-label={t("Kommentar zu Zeile {n} entfernen", { n: r.line })} onClick={() => onRemove(note)}><X size={13} aria-hidden="true" /></button>
                </div>
              )}
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
