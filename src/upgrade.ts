// Der ganze Ablauf eines Upgrades als eine Funktion. Die CLI und der Server
// (Weboberfläche) benutzen beide diese Funktion.
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { registryInfo, currentVersion, fetchChangelog, pickVersion } from "./changelog.js";
import {
  detectPackageManager, ensurePackageManager, findDependency, bumpDependency, installCommand, installEnv, detectChecks, type PackageManager,
} from "./project.js";
import { run, runChecks, git, type CheckResult } from "./shell.js";
import { runAgent, addUsage, emptyUsage, type TokenUsage, type ClaudeLimits, type Provider } from "./agent.js";
import { consoleLogger, type Logger } from "./log.js";

export interface UpgradeOptions {
  /** Projektordner (das eigentliche Git-Repo) */
  repo: string;
  pkg: string;
  /** "latest", "next" (nächste Version) oder eine genaue Version. Standard: "latest" */
  version?: string;
  /** Eigene Checks. Leer = typecheck/lint/test/build aus package.json */
  checks?: string[];
  rounds?: number;
  budgetUsd?: number;
  maxTurns?: number;
  model?: string;
  provider?: Provider;
  allowedTools?: string[];
  /** Zusätzliche Anweisungen an den Agent (aus dem Agent-Profil) */
  instructions?: string;
  dryRun?: boolean;
  commit?: boolean;
  /**
   * Wenn gesetzt: Der Lauf passiert in einem eigenen Git-Worktree in diesem Ordner.
   * Der normale Checkout (und was dort ungespeichert liegt) wird nicht angefasst.
   */
  worktreeDir?: string;
  log?: Logger;
  signal?: AbortSignal;
  onRateLimit?: (limits: ClaudeLimits) => void;
  /** Eigener Abruf der Release Notes. Die Cloud holt sie über den Server, weil nur der ein GitHub-Token hat. */
  changelog?: (pkg: string, from: string, to: string) => Promise<string>;
}

export type UpgradeStatus = "green" | "red" | "noop" | "dry-run";

export interface UpgradeResult {
  /** Builder: Prüfung der fertigen Seite im Browser */
  proof?: import("./proof.js").Proof;
  /** Builder: Sicherheits-Check des fertigen Stands */
  security?: import("./security.js").Finding[];
  status: UpgradeStatus;
  pkg: string;
  from: string;
  to: string;
  packageManager: PackageManager;
  checks: string[];
  checkResults: { command: string; ok: boolean }[];
  rounds: number;
  costUsd: number;
  tokens: TokenUsage;
  changelogChars: number;
  changelog?: string;
  /** Grün, aber ohne einen einzigen Check: nichts wurde wirklich geprüft */
  unchecked?: boolean;
  branch?: string;
  commit?: string;
  report?: string;
  diffStat?: string;
  diff?: string;
}

export const MAX_DIFF = 200_000;
export const LOCKFILES = ["package-lock.json", "pnpm-lock.yaml", "yarn.lock"];

export class CancelledError extends Error {
  constructor() { super("Lauf abgebrochen."); }
}

export async function runUpgrade(o: UpgradeOptions): Promise<UpgradeResult> {
  const log = o.log ?? consoleLogger;
  const stopIfCancelled = () => { if (o.signal?.aborted) throw new CancelledError(); };
  const repoRoot = path.resolve(o.repo);
  const useWorktree = !!o.worktreeDir && !o.dryRun;

  // Im Worktree-Modus zuerst den Worktree anlegen und alles dort erkennen.
  let root = repoRoot;
  if (useWorktree) {
    root = path.resolve(o.worktreeDir!);
    git(["worktree", "add", "--detach", root, "HEAD"], repoRoot);
    log({ kind: "info", text: `Eigener Worktree: ${root}` });
  }

  try {
    const pm = detectPackageManager(root);
    const fetched = ensurePackageManager(root, pm);
    if (fetched) log({ kind: "info", text: `${fetched} war nicht installiert und wurde für diesen Lauf geholt` });
    const locations = findDependency(root, o.pkg);
    if (locations.length === 0) throw new Error(`${o.pkg} kommt in keiner package.json in ${repoRoot} vor.`);

    // 1) Versionen herausfinden
    const info = await registryInfo(o.pkg);
    const from = currentVersion(locations[0].spec, info.versions);
    if (!from) throw new Error(`Konnte aktuelle Version aus "${locations[0].spec}" nicht lesen.`);
    const to = pickVersion(o.version ?? "latest", from, info);
    if (!info.versions.includes(to)) throw new Error(`Version ${to} von ${o.pkg} gibt es nicht.`);

    const checks = o.checks?.length ? o.checks : detectChecks(root, pm);
    const base: UpgradeResult = {
      status: "noop", pkg: o.pkg, from, to, packageManager: pm, checks,
      checkResults: [], rounds: 0, costUsd: 0, tokens: emptyUsage(), changelogChars: 0,
    };
    if (from === to) {
      log({ kind: "step", text: `${o.pkg} ist schon auf ${to}. Nichts zu tun.` });
      return base;
    }

    log({ kind: "step", text: `${o.pkg}: ${from} → ${to}   (${pm}, ${locations.length} package.json)` });
    locations.forEach((l) => log({ kind: "info", text: `• ${path.relative(root, l.file)} (${l.field}: ${l.spec})` }));
    log({
      kind: checks.length ? "info" : "warn",
      text: `Checks: ${checks.length ? checks.join(" · ") : "KEINE – ohne Checks kann der Agent nichts prüfen!"}`,
    });

    // 2) Changelog holen
    log({ kind: "step", text: "Release Notes werden geholt …" });
    const changelog = o.changelog
      ? await o.changelog(o.pkg, from, to).catch((err) => {
        log({ kind: "warn", text: `Release Notes über den Server fehlgeschlagen (${(err as Error).message}), hole sie direkt.` });
        return fetchChangelog(o.pkg, from, to, info);
      })
      : await fetchChangelog(o.pkg, from, to, info);
    log({ kind: "info", text: `${changelog.length} Zeichen Release Notes gefunden.` });
    base.changelogChars = changelog.length;
    base.changelog = changelog;

    if (o.dryRun) return { ...base, status: "dry-run" };
    stopIfCancelled();

    // 3) Sauberer Git-Stand + eigener Branch
    if (!useWorktree && git(["status", "--porcelain"], root)) {
      throw new Error("Im Repo gibt es ungespeicherte Änderungen. Bitte zuerst committen oder stashen.");
    }
    const branch = uniqueBranch(`upgrade/${o.pkg.replace(/[@/]/g, "-").replace(/^-/, "")}-${to}`, root);
    git(["checkout", "-b", branch], root);
    log({ kind: "step", text: `Branch: ${branch}` });

    // 4) Version anheben + installieren
    locations.forEach((l) => bumpDependency(l, o.pkg, to));
    log({ kind: "step", text: `Installation: ${installCommand(pm)} …` });
    const install = await run(installCommand(pm), root, o.signal, installEnv(pm));
    stopIfCancelled();
    if (!install.ok) throw new Error("Installation fehlgeschlagen:\n" + install.output);

    // 5) Checks → Agent → Checks … bis grün oder Runden aufgebraucht
    log({ kind: "step", text: "Checks nach dem Update" });
    let results: CheckResult[] = await runChecks(checks, root, log, o.signal);
    let failures = results.filter((r) => !r.ok);
    const summaries: string[] = [];
    let totalCost = 0;
    let tokens = emptyUsage();
    let rounds = 0;
    const maxRounds = o.rounds ?? 3;
    const budget = o.budgetUsd ?? 2;

    for (let round = 1; round <= maxRounds; round++) {
      stopIfCancelled();
      // Runde 1 läuft immer (auch wenn alles grün ist), damit veraltete APIs gefunden werden.
      if (round > 1 && failures.length === 0) break;
      // Das Budget gilt für den ganzen Lauf, jede Runde bekommt nur, was noch übrig ist.
      const remaining = budget - totalCost;
      if (remaining <= 0.01) {
        log({ kind: "warn", text: `Budget von $${budget.toFixed(2)} aufgebraucht – keine weitere Runde.` });
        break;
      }
      log({
        kind: "step",
        text: `Agent – Runde ${round}/${maxRounds} (${failures.length} fehlgeschlagene Checks, Restbudget $${remaining.toFixed(2)})`,
      });
      const outcome = await runAgent({
        cwd: root, pkg: o.pkg, from, to, changelog, checks, failures, round,
        maxTurns: o.maxTurns ?? 60, maxBudgetUsd: remaining, model: o.model, provider: o.provider,
        allowedTools: o.allowedTools, instructions: o.instructions, log, signal: o.signal, onRateLimit: o.onRateLimit,
      });
      rounds = round;
      summaries.push(outcome.summary);
      totalCost += outcome.costUsd;
      tokens = addUsage(tokens, outcome.tokens);
      stopIfCancelled();

      log({ kind: "step", text: `Checks nach Runde ${round}` });
      results = await runChecks(checks, root, log, o.signal); // selbst prüfen, nicht dem Agent glauben
      failures = results.filter((r) => !r.ok);
    }
    stopIfCancelled();

    // 6) Report + Commit
    const report = buildReport(o.pkg, from, to, results, summaries, totalCost);
    const reportDir = path.join(root, ".relvo");
    mkdirSync(reportDir, { recursive: true });
    writeFileSync(path.join(reportDir, `${branch.replace(/\//g, "_")}.md`), report);

    const ok = failures.length === 0;
    const unchecked = ok && checks.length === 0;
    const result: UpgradeResult = {
      ...base,
      status: ok ? "green" : "red",
      unchecked,
      checkResults: results.map((r) => ({ command: r.command, ok: r.ok })),
      rounds, costUsd: totalCost, tokens, branch, report,
    };

    if (o.commit !== false) {
      git(["add", "-A"], root);
      git(["commit", "-m", `chore(deps): upgrade ${o.pkg} ${from} → ${to}${ok ? "" : " (WIP, Checks rot)"}`], root);
      result.commit = git(["rev-parse", "HEAD"], root);
      result.diffStat = git(["diff", "--stat", "HEAD~1"], root);
      const diff = git(["diff", "HEAD~1", "--", ".", ...LOCKFILES.map((f) => `:(exclude,glob)**/${f}`)], root);
      result.diff = diff.length > MAX_DIFF ? diff.slice(0, MAX_DIFF) + "\n…(gekürzt)" : diff;
    }

    log({
      kind: unchecked ? "warn" : "step",
      text: unchecked ? "Fertig, aber ungeprüft: Es gab keine Checks. Bitte selbst testen."
        : ok ? "Fertig – alle Checks bestanden." : "Nicht alle Checks bestanden – bitte Report ansehen.",
    });
    log({ kind: "info", text: `Kosten: ca. $${totalCost.toFixed(2)}, Tokens: ${(tokens.input + tokens.output + tokens.cacheRead + tokens.cacheWrite).toLocaleString("de-CH")}` });
    return result;
  } finally {
    if (useWorktree && existsSync(root)) {
      // Der Branch bleibt im Repo, nur der Arbeitsordner wird entfernt.
      try { git(["worktree", "remove", "--force", root], repoRoot); }
      catch (err) { log({ kind: "warn", text: `Worktree konnte nicht entfernt werden: ${(err as Error).message}` }); }
    }
  }
}

/** upgrade/three-0.171.0, upgrade/three-0.171.0-2, … */
export function uniqueBranch(name: string, cwd: string): string {
  const exists = (b: string) => {
    try { git(["rev-parse", "--verify", "--quiet", `refs/heads/${b}`], cwd); return true; } catch { return false; }
  };
  if (!exists(name)) return name;
  for (let i = 2; ; i++) if (!exists(`${name}-${i}`)) return `${name}-${i}`;
}

function buildReport(pkg: string, from: string, to: string, results: CheckResult[], summaries: string[], cost: number) {
  return `# Upgrade ${pkg}: ${from} → ${to}

## Checks
${results.map((r) => `- ${r.ok ? "bestanden" : "fehlgeschlagen"}: \`${r.command}\``).join("\n") || "- (keine) – **ungeprüft**: nichts wurde automatisch getestet, bitte selbst prüfen"}

## Was der Agent gemacht hat
${summaries.map((s, i) => `### Runde ${i + 1}\n${s}`).join("\n\n")}

---
Kosten: ca. $${cost.toFixed(2)} · erstellt von Lenzo
`;
}
