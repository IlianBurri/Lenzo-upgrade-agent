// Ein freier Auftrag («Fix den Login-Bug») statt eines Paket-Upgrades. Gleicher Rahmen
// wie runUpgrade: eigener Branch, Checks vorher und nachher, Agent in Runden, Report,
// Commit. Gemergt wird nie hier, sondern vom Menschen im Pull Request.
import { existsSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { addUsage, emptyUsage, runAgent, type ClaudeLimits, type Provider } from "./agent.js";
import { consoleLogger, type Logger } from "./log.js";
import { detectChecks, detectPackageManager, ensurePackageManager, installCommand, installEnv } from "./project.js";
import { startLive } from "./live.js";
import { captureProof, type ProofMode } from "./proof.js";
import { scanProject } from "./security.js";
import { git, run, runChecks, type CheckResult } from "./shell.js";
import { CancelledError, LOCKFILES, MAX_DIFF, uniqueBranch, type UpgradeResult } from "./upgrade.js";

export const MAX_TASK_CHARS = 4000;

/** Ab so vielen gelöschten Zeilen (und dreimal mehr als dazukommen) hält der Builder an */
const DELETE_LIMIT = 400;

export interface TaskOptions {
  repo: string;
  /** Der Auftrag in eigenen Worten */
  task: string;
  checks?: string[];
  /** Folge-Auftrag: auf diesem Branch (origin/…) weiterarbeiten statt einen neuen anzulegen */
  branch?: string;
  rounds?: number;
  budgetUsd?: number;
  /** Diese Dateien darf der Agent nicht ändern (Glob-Muster) */
  protectedPaths?: string[];
  /** Anhalten, wenn ungewöhnlich viel gelöscht würde */
  guardDeletions?: boolean;
  /** Während der Arbeit die Seite über einen Tunnel zeigen; bekommt die Adresse */
  onLive?: (url: string) => void | Promise<void>;
  /** Nach einem grünen Lauf die Seite im Browser prüfen */
  proof?: ProofMode;
  maxTurns?: number;
  model?: string;
  provider?: Provider;
  allowedTools?: string[];
  instructions?: string;
  log?: Logger;
  signal?: AbortSignal;
  onRateLimit?: (limits: ClaudeLimits) => void;
}

/** Kurzer Titel aus der ersten Zeile, für Branch, Commit und Pull Request */
export function taskTitle(task: string): string {
  const line = task.trim().split("\n")[0].replace(/\s+/g, " ");
  return line.length > 60 ? line.slice(0, 57) + "…" : line;
}

/** «Fix den Login-Bug!» → «fix-den-login-bug» */
export function taskSlug(task: string): string {
  const slug = taskTitle(task).toLowerCase()
    .replace(/[äöü]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue" })[c]!).replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  return slug || "auftrag";
}

/** Ergebnis in derselben Form wie ein Upgrade, damit Server und Oberfläche es gleich behandeln */
/** Geschützte Dateien auf den letzten Stand zurücksetzen. Im Code erzwungen, nicht nur dem Agent gesagt. */
export function restoreProtected(root: string, patterns: string[], log: (e: { kind: "warn"; text: string }) => void) {
  git(["reset", "-q"], root);
  const touched = git(["-c", "core.quotepath=off", "ls-files", "-m", "-d", "-o", "--exclude-standard", "--", ...patterns.map((p) => `:(glob)${p}`)], root).split("\n").filter(Boolean);
  for (const file of new Set(touched)) {
    try {
      git(["cat-file", "-e", `HEAD:${file}`], root);
      git(["checkout", "HEAD", "--", file], root);
    } catch {
      rmSync(path.join(root, file), { force: true });
    }
    log({ kind: "warn", text: `Geschützte Datei nicht geändert: ${file}` });
  }
}

/** Ungewöhnlich viele gelöschte Zeilen ohne Gegenwert? Gibt die Anzahl zurück, sonst 0. */
export function suspiciousDeletions(root: string, limit = DELETE_LIMIT): number {
  git(["add", "-A"], root);
  let added = 0, deleted = 0;
  for (const line of git(["diff", "--cached", "--numstat", "HEAD", "--", ".", ...LOCKFILES.map((f) => `:(exclude,glob)**/${f}`)], root).split("\n").filter(Boolean)) {
    const [a, d] = line.split("\t");
    added += Number(a) || 0;
    deleted += Number(d) || 0;
  }
  return deleted > limit && deleted > added * 3 ? deleted : 0;
}

export async function runTask(o: TaskOptions): Promise<UpgradeResult> {
  const log = o.log ?? consoleLogger;
  const stopIfCancelled = () => { if (o.signal?.aborted) throw new CancelledError(); };
  const root = path.resolve(o.repo);
  const task = o.task.trim();
  if (!task) throw new Error("Der Auftrag ist leer.");
  if (task.length > MAX_TASK_CHARS) throw new Error(`Der Auftrag ist zu lang (höchstens ${MAX_TASK_CHARS} Zeichen).`);
  const title = taskTitle(task);

  const node = existsSync(path.join(root, "package.json"));
  const pm = detectPackageManager(root);
  const fetched = ensurePackageManager(root, pm);
  if (fetched) log({ kind: "info", text: `${fetched} war nicht installiert und wurde für diesen Lauf geholt` });
  const checks = o.checks?.length ? o.checks : detectChecks(root, pm);
  const base: UpgradeResult = {
    status: "noop", pkg: title, from: "", to: "", packageManager: pm, checks,
    checkResults: [], rounds: 0, costUsd: 0, tokens: emptyUsage(), changelogChars: 0,
  };
  log({ kind: "step", text: `Auftrag: ${title}` });
  log({
    kind: checks.length ? "info" : "warn",
    text: `Checks: ${checks.length ? checks.join(" · ") : "KEINE – ohne Checks kann der Agent nichts prüfen!"}`,
  });

  if (git(["status", "--porcelain"], root)) {
    throw new Error("Im Repo gibt es ungespeicherte Änderungen. Bitte zuerst committen oder stashen.");
  }
  // Folge-Auftrag: auf dem Stand des vorherigen Laufs weiter, der Klon hat den Branch als origin/…
  const branch = o.branch ?? uniqueBranch(`lenzo/${taskSlug(task)}`, root);
  git(o.branch ? ["checkout", "-B", branch, `origin/${branch}`] : ["checkout", "-b", branch], root);
  log({ kind: "step", text: `Branch: ${branch}` });

  // Abhängigkeiten installieren, damit die Checks laufen können. Das Lockfile bleibt unverändert.
  if (node) {
    log({ kind: "step", text: `Installation: ${installCommand(pm)} …` });
    const install = await run(installCommand(pm), root, o.signal, installEnv(pm));
    stopIfCancelled();
    if (!install.ok) throw new Error("Installation fehlgeschlagen:\n" + install.output);
  }

  // Was schon vorher rot ist, soll der Agent nicht als seinen Fehler sehen
  log({ kind: "step", text: "Checks vor dem Auftrag" });
  const before = await runChecks(checks, root, log, o.signal);
  const brokenBefore = new Set(before.filter((r) => !r.ok).map((r) => r.command));
  if (brokenBefore.size) log({ kind: "warn", text: `Schon vor dem Auftrag rot: ${[...brokenBefore].join(" · ")}` });

  let results: CheckResult[] = before;
  let failures: CheckResult[] = [];
  const summaries: string[] = [];
  let totalCost = 0;
  let tokens = emptyUsage();
  let rounds = 0;
  const maxRounds = o.rounds ?? 3;
  const budget = o.budgetUsd ?? 2;

  const live = o.onLive ? await startLive(root, log) : undefined;
  if (live) await Promise.resolve(o.onLive!(live.url)).catch((err) => log({ kind: "warn", text: `Live-Link nicht gemeldet: ${(err as Error).message}` }));
  try {
  for (let round = 1; round <= maxRounds; round++) {
    stopIfCancelled();
    // Runde 1 ist der Auftrag selbst, weitere Runden nur zum Reparieren neuer Fehler
    if (round > 1 && failures.length === 0) break;
    const remaining = budget - totalCost;
    if (remaining <= 0.01) {
      log({ kind: "warn", text: `Budget von $${budget.toFixed(2)} aufgebraucht – keine weitere Runde.` });
      break;
    }
    log({ kind: "step", text: `Agent – Runde ${round}/${maxRounds} (Restbudget $${remaining.toFixed(2)})` });
    const outcome = await runAgent({
      cwd: root, pkg: "", from: "", to: "", changelog: "", task, checks, failures, round,
      maxTurns: o.maxTurns ?? 60, maxBudgetUsd: remaining, model: o.model, provider: o.provider,
      allowedTools: o.allowedTools, instructions: o.instructions, log, signal: o.signal, onRateLimit: o.onRateLimit,
    });
    rounds = round;
    summaries.push(outcome.summary);
    totalCost += outcome.costUsd;
    tokens = addUsage(tokens, outcome.tokens);
    stopIfCancelled();
    if (o.protectedPaths?.length) restoreProtected(root, o.protectedPaths, log);

    log({ kind: "step", text: `Checks nach Runde ${round}` });
    results = await runChecks(checks, root, log, o.signal); // selbst prüfen, nicht dem Agent glauben
    failures = results.filter((r) => !r.ok && !brokenBefore.has(r.command));
  }
  } finally {
    live?.stop();
  }
  stopIfCancelled();

  const changed = git(["status", "--porcelain"], root) !== "";
  const done = { ...base, checkResults: results.map((r) => ({ command: r.command, ok: r.ok })), rounds, costUsd: totalCost, tokens };
  if (!changed) {
    log({ kind: "step", text: "Der Agent hat nichts geändert. Siehe Zusammenfassung." });
    return { ...done, status: "noop", report: buildTaskReport(task, results, brokenBefore, summaries, totalCost) };
  }

  // Wer ausdrücklich ums Löschen bittet, wird nicht gestoppt. shortcut: nur nach Stichworten, reicht für den Builder.
  if (o.guardDeletions && !/lösch|entfern|neu machen|ersetz|delete|remove|replace|rewrite/i.test(task)) {
    const deleted = suspiciousDeletions(root);
    if (deleted) {
      git(["reset", "-q", "--hard", "HEAD"], root);
      git(["clean", "-fdq"], root);
      log({ kind: "warn", text: `Gestoppt: ${deleted} Zeilen wären gelöscht worden.` });
      return { ...done, status: "red", report: `Lenzo hat angehalten und nichts gespeichert: Diese Änderung hätte ${deleted} Zeilen gelöscht, das wirkte wie ein Versehen. Wenn das gewollt ist, schreib ausdrücklich, was entfernt werden soll.` };
    }
  }

  const ok = failures.length === 0;
  const unchecked = ok && checks.length === 0;
  const report = buildTaskReport(task, results, brokenBefore, summaries, totalCost);
  const reportDir = path.join(root, ".lenzo");
  mkdirSync(reportDir, { recursive: true });
  writeFileSync(path.join(reportDir, `${branch.replace(/\//g, "_")}.md`), report);

  git(["add", "-A"], root);
  git(["commit", "-m", `lenzo: ${title}${ok ? "" : " (WIP, Checks rot)"}`], root);
  const diff = git(["diff", "HEAD~1", "--", ".", ...LOCKFILES.map((f) => `:(exclude,glob)**/${f}`)], root);
  const result: UpgradeResult = {
    ...done, status: ok ? "green" : "red", unchecked, branch, report,
    commit: git(["rev-parse", "HEAD"], root),
    diffStat: git(["diff", "--stat", "HEAD~1"], root),
    diff: diff.length > MAX_DIFF ? diff.slice(0, MAX_DIFF) + "\n…(gekürzt)" : diff,
  };
  log({
    kind: unchecked ? "warn" : "step",
    text: unchecked ? "Fertig, aber ungeprüft: Es gab keine Checks. Bitte selbst testen."
      : ok ? "Fertig – keine neuen Fehler in den Checks." : "Nicht alle Checks bestanden – bitte Report ansehen.",
  });
  log({ kind: "info", text: `Kosten: ca. ${totalCost.toFixed(2)}` });
  if (o.guardDeletions) result.security = scanProject(root);
  if (ok && o.proof) result.proof = await captureProof(root, o.proof, log);
  return result;
}

function buildTaskReport(task: string, results: CheckResult[], brokenBefore: Set<string>, summaries: string[], cost: number) {
  const checkLine = (r: CheckResult) =>
    `- ${r.ok ? "bestanden" : brokenBefore.has(r.command) ? "fehlgeschlagen (war schon vorher rot)" : "fehlgeschlagen"}: \`${r.command}\``;
  return `# Auftrag: ${taskTitle(task)}

> ${task.split("\n").join("\n> ")}

## Checks
${results.map(checkLine).join("\n") || "- (keine) – **ungeprüft**: nichts wurde automatisch getestet, bitte selbst prüfen"}

## Was der Agent gemacht hat
${summaries.map((s, i) => `### Runde ${i + 1}\n${s}`).join("\n\n")}

---
Kosten: ca. $${cost.toFixed(2)} · erstellt von Lenzo
`;
}
