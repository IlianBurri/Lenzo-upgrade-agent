// Kommentare zu einzelnen Zeilen im Vergleich (DiffLines.tsx): Du klickst auf eine Zeile und schreibst, was anders sein soll.
// Alle Kommentare gehen zusammen als ein Auftrag an den Agenten.
export interface DiffRow { kind: "add" | "del" | "ctx" | "hunk" | "info"; text: string; /** Neue Zeilennummer, bei entfernten Zeilen die alte */ line: number | null }
export interface LineNote { path: string; line: number; /** Die Zeile gibt es nicht mehr, der Agent hat sie entfernt */ removed: boolean; code: string; text: string }

/** Unterschied einer Datei in Zeilen mit Nummern. Der Kopf von git fällt weg, was im Code wie ein Kopf aussieht, bleibt. */
export function diffRows(diff: string): DiffRow[] {
  const rows: DiffRow[] = [];
  let inHunk = false, oldNo = 0, newNo = 0;
  for (const text of diff.replace(/\n$/, "").split("\n")) {
    const at = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
    if (at) { inHunk = true; oldNo = Number(at[1]); newNo = Number(at[2]); rows.push({ kind: "hunk", text, line: null }); continue; }
    if (!inHunk) { if (!/^(diff|index|---|\+\+\+) /.test(text)) rows.push({ kind: "info", text, line: null }); continue; }
    if (text.startsWith("+")) rows.push({ kind: "add", text, line: newNo++ });
    else if (text.startsWith("-")) rows.push({ kind: "del", text, line: oldNo++ });
    else if (text.startsWith("\\")) rows.push({ kind: "info", text, line: null });
    else { rows.push({ kind: "ctx", text, line: newNo++ }); oldNo++; }
  }
  return rows;
}

export const sameLine = (a: Pick<LineNote, "path" | "line" | "removed">, b: Pick<LineNote, "path" | "line" | "removed">) => a.path === b.path && a.line === b.line && a.removed === b.removed;
const sorted = (notes: LineNote[]) => [...notes].sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
export const notesLabel = (n: number) => `${n} ${n === 1 ? "Kommentar" : "Kommentare"}`;

/** Auftrag an den Agenten */
export const notesPrompt = (notes: LineNote[]) => [
  `Ich habe deine Änderungen gelesen und ${notesLabel(notes.length)} zu einzelnen Zeilen. Bessere genau diese Stellen nach und lass den Rest, wie er ist. Ist ein Kommentar eine Frage, beantworte sie, statt etwas zu ändern.`,
  ...sorted(notes).map((n, i) => `${i + 1}. ${n.path}, ${n.removed ? `entfernte Zeile ${n.line} (alte Nummer)` : `Zeile ${n.line}`}:\n   Code: ${n.code.trim().slice(0, 300) || "(leere Zeile)"}\n   Kommentar: ${n.text}`),
].join("\n\n");

/** Dasselbe kurz fürs Gespräch */
export const notesShown = (notes: LineNote[]) => sorted(notes).map((n) => `${n.path}:${n.line}\n${n.text}`).join("\n\n");
