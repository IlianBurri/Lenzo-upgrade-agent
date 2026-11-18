// Live-Team, Teil 3: Änderungen der anderen. Jeder arbeitet auf einem eigenen Branch; Lenzo schickt Branch und geänderte
// Dateien (mit dem Agenten, der sie geändert hat) an das Team, zeigt die Diffs auf Anfrage und warnt, wenn zwei Leute
// dieselbe Datei ändern, bevor es beim Zusammenführen kracht.
import { branchSlug } from "./git";

export interface FileChange { path: string; status: string; by?: string }
export interface MemberChanges { branch: string; files: FileChange[] }
export type ChangeMsg =
  | { k: "changes"; from: string; branch: string; files: FileChange[] }
  | { k: "diff-req"; from: string; to: string; path: string }
  | { k: "diff"; from: string; to: string; path: string; diff: string };

const MAX_FILES = 300;
const MAX_DIFF = 100_000;

/** Welche Datei ein Werkzeug-Aufruf im Chat ändert (Claude Code, Codex, eigene API-Agenten). Pfad relativ zum Projekt. */
export function touchedPath(toolText: string, root: string): string | null {
  const m = /^(Edit|Write|MultiEdit|NotebookEdit|write_file|edit_file)\s+(.*)$/s.exec(toolText.trim());
  if (!m) return null;
  const rest = m[2].trim();
  const json = /"(?:file_path|notebook_path|path)"\s*:\s*"([^"]+)"/.exec(rest);
  // Codex zeigt die Pfade direkt (mehrere mit Komma), dann zählt der erste
  const raw = json ? json[1] : rest.split(/,\s*/)[0];
  if (!raw || raw.startsWith("{")) return null;
  const clean = raw.replace(/\\/g, "/").replace(/^\.\//, "");
  const base = root.replace(/\\/g, "/").replace(/\/+$/, "") + "/";
  return clean.startsWith(base) ? clean.slice(base.length) : clean.startsWith("/") ? null : clean;
}

/** Nachricht mit dem eigenen Stand (gekürzt) */
export function changesMsg(from: string, branch: string, files: { path: string; status: string }[], by: Record<string, string>): ChangeMsg {
  return { k: "changes", from, branch, files: files.slice(0, MAX_FILES).map((f) => ({ path: f.path, status: f.status, ...(by[f.path] ? { by: by[f.path] } : {}) })) };
}
export const diffMsg = (from: string, to: string, path: string, diff: string): ChangeMsg =>
  ({ k: "diff", from, to, path, diff: diff.length > MAX_DIFF ? `${diff.slice(0, MAX_DIFF)}\n… (gekürzt)` : diff });

/** Dateien, die ich und jemand anders gleichzeitig ändern */
export interface Overlap { path: string; mine?: string; others: { member: string; name: string; by?: string; branch: string }[] }
export function overlaps(mine: FileChange[], others: { member: string; name: string; changes: MemberChanges }[]): Overlap[] {
  const out: Overlap[] = [];
  for (const f of mine) {
    const hit = others.flatMap((o) => o.changes.files.filter((x) => x.path === f.path).map((x) => ({ member: o.member, name: o.name, by: x.by, branch: o.changes.branch })));
    if (hit.length) out.push({ path: f.path, ...(f.by ? { mine: f.by } : {}), others: hit });
  }
  return out;
}

/** Eigener Branch pro Person: «Anna Müller» → lenzo/anna-mueller */
export const personalBranch = (name: string) => branchSlug(name || "ich") || "lenzo/ich";
/** Gilt als eigener Branch? (nicht main/master und nicht leer) */
export const isShared = (branch: string) => !branch || branch === "main" || branch === "master";

/** Diff-Zeilen für die Anzeige einfärben */
export function diffLines(diff: string): { kind: "add" | "del" | "hunk" | "meta" | "ctx"; text: string }[] {
  return diff.split("\n").map((text) => ({
    text,
    kind: text.startsWith("+++") || text.startsWith("---") || text.startsWith("diff ") || text.startsWith("index ") ? "meta"
      : text.startsWith("@@") ? "hunk" : text.startsWith("+") ? "add" : text.startsWith("-") ? "del" : "ctx",
  }));
}
