// Checkpoint pro Auftrag: Vor dem Auftrag hält Lenzo den ganzen Arbeitsordner als Git-Commit fest, auch Dateien, die
// noch nicht in Git sind, und alles, was später über das Terminal geändert wird. Dein Index, dein Branch und deine
// Historie bleiben unberührt: Lenzo schreibt über einen eigenen Index nur unter refs/lenzo/. Was .gitignore ausschliesst
// (node_modules, .env), ist nicht im Checkpoint.
import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

export interface Checkpoint { repo: string; commit: string }

// Byte für Byte: keine Umwandlung von Zeilenenden (autocrlf) und keine .gitattributes-Filter (eol, LFS) beim Festhalten
// und Zurückschreiben. Attribute kommen aus dem leeren Baum, also gibt es keine.
const RAW = ["-c", "core.autocrlf=false", "-c", "core.safecrlf=false", "--attr-source=4b825dc642cb6eb9a060e54bf8d69288fbee4904"];

const git = (cwd: string, args: string[], env: NodeJS.ProcessEnv = {}) => new Promise<string>((ok, fail) =>
  execFile("git", [...RAW, ...args], { cwd, env: { ...process.env, ...env }, windowsHide: true, maxBuffer: 32 * 1024 * 1024 }, (e, out, err) =>
    e ? fail(new Error(String(err || e.message).trim())) : ok(String(out).trim())));

/** Mit eigenem, temporärem Index arbeiten, damit «git add» nichts an deinem Staging ändert */
async function withIndex<T>(fn: (env: NodeJS.ProcessEnv) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lenzo-ckpt-"));
  try { return await fn({ GIT_INDEX_FILE: path.join(dir, "index") }); } finally { await fs.rm(dir, { recursive: true, force: true }); }
}

/** Stand des ganzen Ordners als Commit (ohne Branch), oder null, wenn der Ordner kein Git-Repo ist */
export async function snapshot(cwd: string, label: string): Promise<Checkpoint | null> {
  const repo = await git(cwd, ["rev-parse", "--show-toplevel"]).catch(() => null);
  if (!repo) return null;
  const head = await git(repo, ["rev-parse", "--verify", "-q", "HEAD"]).catch(() => "");
  const commit = await withIndex(async (env) => {
    if (head) await git(repo, ["read-tree", head], env);
    await git(repo, ["add", "-A"], env);
    const tree = await git(repo, ["write-tree"], env);
    const args = ["-c", "user.name=Lenzo", "-c", "user.email=lenzo@localhost", "commit-tree", tree, "-m", label];
    return git(repo, head ? [...args, "-p", head] : args, env);
  });
  await git(repo, ["update-ref", `refs/lenzo/checkpoints/${Date.now()}`, commit]);
  return { repo, commit };
}

/** Geänderte Dateien zwischen zwei Ständen, relativ zum Repo */
export async function changedFiles(before: Checkpoint, after: Checkpoint): Promise<string[]> {
  const out = await git(before.repo, ["diff", "--name-only", "--no-renames", before.commit, after.commit]);
  return out ? out.split("\n") : [];
}

/**
 * Arbeitsordner auf den Stand `to` zurücksetzen. `from` ist der Stand jetzt (vorher festgehalten, damit man auch das
 * Zurücknehmen wieder zurücknehmen kann). Dateien, die es in `to` nicht gab, werden gelöscht. Index und Branch bleiben.
 */
export async function restore(to: Checkpoint, from: Checkpoint): Promise<string[]> {
  const repo = to.repo;
  const added = (await git(repo, ["diff", "--name-only", "--no-renames", "--diff-filter=A", to.commit, from.commit])).split("\n").filter(Boolean);
  const files = await changedFiles(to, from);
  await withIndex(async (env) => {
    await git(repo, ["read-tree", to.commit], env);
    const back = files.filter((f) => !added.includes(f));
    for (let i = 0; i < back.length; i += 100) await git(repo, ["checkout-index", "-f", "--", ...back.slice(i, i + 100)], env);
  });
  for (const f of added) await fs.rm(path.join(repo, f), { force: true });
  return files;
}
