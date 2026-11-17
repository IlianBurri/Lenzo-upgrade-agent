// Kleine Helfer für den Git-Reiter: Branch-Namen aus einem Satz und der Auftrag an die KI für eine Commit-Nachricht.

export interface GitFile { path: string; status: string }
export interface GitStatus { isRepo: boolean; branch: string; upstream: string; ahead: number; behind: number; files: GitFile[]; remote: string }

export const PROTECTED_BRANCHES = ["main", "master"];

/** «Login-Seite bauen» → «lenzo/login-seite-bauen» (nur Zeichen, die git und Lenzo erlauben) */
export function branchSlug(text: string, prefix = "lenzo/"): string {
  const slug = text.toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/g, "");
  return slug ? `${prefix}${slug}` : "";
}

/** Auftrag an die KI: Commit-Nachricht aus den Änderungen */
export function commitPrompt(summary: string): string {
  return [
    "Schreib eine Commit-Nachricht für diese Änderungen, auf Deutsch.",
    "Erste Zeile: höchstens 72 Zeichen, sagt, was sich ändert. Danach optional eine Leerzeile und bis zu drei kurze Stichpunkte mit «- ».",
    "Antworte nur mit der Nachricht, ohne Anführungszeichen und ohne Erklärung.",
    "",
    summary.slice(0, 30_000),
  ].join("\n");
}

/** Antwort der KI säubern: Codeblock und Anführungszeichen weg, höchstens 20 Zeilen */
export function cleanCommitMessage(text: string): string {
  let t = text.trim().replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/, "").trim();
  if (/^["„«].*["“»]$/s.test(t)) t = t.slice(1, -1).trim();
  return t.split("\n").slice(0, 20).join("\n");
}

/** Diff-Zeilen einfärben: hinzugefügt, entfernt, Abschnitt oder Kontext */
export function diffKind(line: string): "add" | "del" | "hunk" | "meta" | "ctx" {
  if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff ") || line.startsWith("index ")) return "meta";
  if (line.startsWith("@@")) return "hunk";
  if (line.startsWith("+")) return "add";
  if (line.startsWith("-")) return "del";
  return "ctx";
}
