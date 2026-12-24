// Anhänge im Chat: Dateien und Ordner. Ein Ordner wird nicht kopiert, der Agent bekommt nur seinen Pfad und darf ihn lesen.
export interface Attached { path: string; dir: boolean }

const FOLDERS = "Angehängte Ordner ausserhalb des Projekts (nur lesen, nichts darin ändern):";
/** Liegt der Anhang ausserhalb des Projekts? Das gibt es nur bei Ordnern, Dateien werden ins Projekt kopiert. */
export const absolute = (p: string) => p.startsWith("/") || p.startsWith("\\\\") || /^[A-Za-z]:[\\/]/.test(p);

/** Auftrag samt Anhängen. `root` steht, wenn der Agent in einer Arbeitskopie sitzt: Dateien liest er dann
 *  im Projekt. Ordner bekommt er aus seiner Kopie, sonst landeten Änderungen am Übernehmen vorbei direkt im Projekt. */
export function withAttachments(typed: string, list: Attached[], root?: string): string {
  if (!list.length) return typed;
  const line = (a: Attached) => `- ${root && !absolute(a.path) ? `${root}/${a.path}` : a.path}`;
  const files = list.filter((a) => !a.dir), dirs = list.filter((a) => a.dir);
  const inside = dirs.filter((a) => !absolute(a.path)), outside = dirs.filter((a) => absolute(a.path));
  return [
    typed || (dirs.length ? (files.length ? "Sieh dir diese Dateien und Ordner an." : "Sieh dir diesen Ordner an.") : "Sieh dir diese Dateien an."),
    files.length ? `Angehängte Dateien (Pfade im Projekt):\n${files.map(line).join("\n")}` : "",
    inside.length ? `Angehängte Ordner (Pfade im Projekt):\n${inside.map((a) => `- ${a.path}${root ? ` (fehlt er in deiner Arbeitskopie, lies ihn unter ${root}/${a.path})` : ""}`).join("\n")}` : "",
    outside.length ? `${FOLDERS}\n${outside.map(line).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

/** Angehängte Ordner ausserhalb des Projekts aus einer Nachricht (auch aus einem gespeicherten Chat) */
export function foldersIn(text: string): string[] {
  const at = text.lastIndexOf(`${FOLDERS}\n`);
  if (at < 0) return [];
  const out: string[] = [];
  for (const l of text.slice(at + FOLDERS.length + 1).split("\n")) {
    if (!l.startsWith("- ")) break;
    if (absolute(l.slice(2))) out.push(l.slice(2));
  }
  return out;
}

const clean = (p: string) => {
  const out: string[] = [];
  for (const s of p.replace(/\\/g, "/").split("/")) { if (s === "..") out.pop(); else if (s && s !== ".") out.push(s); }
  return out.join("/");
};
/** Will der Agent eine Datei in einem angehängten Ordner ändern? Dann fragt Lenzo immer, egal welche Rechte gelten. */
export function changesAttached(tool: string, input: unknown, folders: Iterable<string>): boolean {
  if (!["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) return false;
  const i = input as { file_path?: unknown; notebook_path?: unknown } | null;
  const p = i?.file_path ?? i?.notebook_path;
  if (typeof p !== "string" || !absolute(p)) return false;
  const file = clean(p);
  return [...folders].some((f) => file === clean(f) || file.startsWith(`${clean(f)}/`));
}
