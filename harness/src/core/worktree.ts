// Eigene Git-Worktrees für Buddies, wie bei Freebuff Desktop und Agent Deck: Jeder Buddy arbeitet in einer eigenen
// Kopie des Projekts auf dem Branch lenzo/<id>, damit parallele Agenten sich nicht in die Quere kommen und dein
// Checkout unberührt bleibt. Die Worktrees liegen unter ~/.lenzo/worktrees/, nicht im Projekt.
// Übernehmen heisst: offene Änderungen im Worktree committen und den Branch in deinen aktuellen Branch mergen.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

export interface Worktree { dir: string; branch: string }

const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

const tryGit = (cwd: string, ...args: string[]): string | null => {
  try { return git(cwd, ...args); } catch { return null; }
};

/** Wurzel des Git-Repos oder null, wenn der Ordner keins ist (oder noch keinen Commit hat) */
export function gitRoot(cwd: string): string | null {
  const root = tryGit(cwd, "rev-parse", "--show-toplevel");
  return root && tryGit(root, "rev-parse", "--verify", "HEAD") ? root : null;
}

export const branchOf = (id: string) => `lenzo/${id}`;

export function worktreeDir(root: string, home: string, id: string) {
  const key = createHash("sha256").update(root).digest("hex").slice(0, 8);
  return path.join(home, "worktrees", `${path.basename(root)}-${key}`, id);
}

/** Worktree für einen Buddy anlegen oder den vorhandenen nehmen. Neu startet er bei deinem letzten Commit. */
export function ensureWorktree(root: string, home: string, id: string): Worktree & { created: boolean } {
  const dir = worktreeDir(root, home, id);
  const branch = branchOf(id);
  if (existsSync(path.join(dir, ".git"))) return { dir, branch, created: false };
  mkdirSync(path.dirname(dir), { recursive: true });
  // Verwaiste Einträge (Ordner von Hand gelöscht) zuerst entfernen
  tryGit(root, "worktree", "prune");
  const exists = tryGit(root, "rev-parse", "--verify", `refs/heads/${branch}`) !== null;
  if (exists) git(root, "worktree", "add", dir, branch);
  else git(root, "worktree", "add", "-b", branch, dir, "HEAD");
  return { dir, branch, created: true };
}

/** Vorhandener Worktree eines Buddys (aus einer früheren Sitzung), ohne einen neuen anzulegen */
export function existingWorktree(root: string, home: string, id: string): Worktree | null {
  const dir = worktreeDir(root, home, id);
  return existsSync(path.join(dir, ".git")) ? { dir, branch: branchOf(id) } : null;
}

/** Was der Buddy geändert hat: offene Dateien im Worktree und Commits, die dein Branch noch nicht hat */
export function changes(root: string, wt: Worktree): { files: string[]; commits: number; stat: string } {
  const status = tryGit(wt.dir, "status", "--porcelain") ?? "";
  const files = status.split("\n").filter(Boolean).map((l) => l.slice(3));
  const commits = Number(tryGit(root, "rev-list", "--count", `HEAD..${wt.branch}`) ?? 0);
  // Gegen deinen aktuellen Stand, inklusive offener Änderungen im Worktree
  const base = tryGit(root, "merge-base", "HEAD", wt.branch) ?? "HEAD";
  tryGit(wt.dir, "add", "-N", ".");
  const stat = tryGit(wt.dir, "diff", "--stat", base) ?? "";
  return { files, commits, stat };
}

/** Offene Änderungen im Worktree als Commit festhalten. Gibt zurück, ob es etwas zu committen gab. */
function commitAll(wt: Worktree, message: string): boolean {
  if (!(tryGit(wt.dir, "status", "--porcelain") ?? "")) return false;
  git(wt.dir, "add", "-A");
  git(wt.dir, "commit", "-m", message);
  return true;
}

export type TakeOver =
  | { ok: true; text: string }
  | { ok: false; text: string };

/**
 * Arbeit eines Buddys in deinen aktuellen Branch übernehmen. Dein Checkout muss sauber sein, sonst passiert nichts.
 * Bei einem Konflikt wird der Merge abgebrochen und dein Stand bleibt wie vorher.
 */
export function takeOver(root: string, wt: Worktree, name: string): TakeOver {
  if (tryGit(root, "status", "--porcelain", "--untracked-files=no")) {
    return { ok: false, text: "Dein Checkout hat offene Änderungen. Committe oder stashe sie zuerst, dann übernehme ich." };
  }
  try {
    commitAll(wt, `Lenzo: Arbeit von ${name}`);
  } catch (e) {
    const why = String((e as { stderr?: string }).stderr || (e as Error).message).trim().split("\n").at(-1);
    return { ok: false, text: `Die Änderungen von ${name} liessen sich nicht committen: ${why}` };
  }
  const ahead = Number(tryGit(root, "rev-list", "--count", `HEAD..${wt.branch}`) ?? 0);
  if (!ahead) return { ok: false, text: `${name} hat nichts Neues gegenüber deinem Stand.` };
  const into = tryGit(root, "rev-parse", "--abbrev-ref", "HEAD") ?? "HEAD";
  try {
    git(root, "merge", "--no-ff", "-m", `Lenzo: Arbeit von ${name} übernommen (${wt.branch})`, wt.branch);
  } catch {
    tryGit(root, "merge", "--abort");
    return { ok: false, text: `Konflikt beim Übernehmen von ${wt.branch}. Ich habe abgebrochen, dein Stand ist unverändert. Lös es von Hand mit git merge ${wt.branch}.` };
  }
  return { ok: true, text: `${ahead} Commit${ahead === 1 ? "" : "s"} von ${name} in ${into} übernommen.` };
}

/**
 * Worktree eines Buddys entfernen. Nur wenn nichts verloren geht: keine offenen Änderungen und der Branch ist
 * in deinem Stand enthalten. Der Branch bleibt dann auch nicht stehen.
 */
export function cleanup(root: string, wt: Worktree, name: string): { ok: boolean; text: string } {
  if (!existsSync(wt.dir)) return { ok: false, text: `${name} hat keinen Worktree.` };
  if (tryGit(wt.dir, "status", "--porcelain")) return { ok: false, text: `${name} hat noch offene Änderungen. Erst /übernehmen ${name}.` };
  const notMerged = Number(tryGit(root, "rev-list", "--count", `HEAD..${wt.branch}`) ?? 0);
  if (notMerged) return { ok: false, text: `${wt.branch} hat ${notMerged} Commit${notMerged === 1 ? "" : "s"}, die du noch nicht übernommen hast. Erst /übernehmen ${name}.` };
  git(root, "worktree", "remove", wt.dir);
  tryGit(root, "branch", "-d", wt.branch);
  return { ok: true, text: `Worktree von ${name} entfernt.` };
}
