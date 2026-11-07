// Warteschlange und Zeitplan. Es läuft immer nur ein Upgrade gleichzeitig:
// schont das Kontingent und verhindert Konflikte im selben Repo.
import path from "node:path";
import { runUpgrade, CancelledError } from "../upgrade.js";
import { outdatedPackages } from "../outdated.js";
import { git } from "../shell.js";
import type { LogEvent } from "../log.js";
import { Store, WORKTREES_DIR, newId, now } from "./store.js";
import { nextRun } from "./schedule.js";
import { updateRepo } from "./remote.js";
import type { Job, LogLine, Run, Settings } from "./types.js";

export type ServerEvent =
  | { type: "run"; run: Run }
  | { type: "log"; runId: string; line: LogLine }
  | { type: "job"; job: Job }
  | { type: "settings"; settings: Settings }
  | { type: "usage" };

const TICK_MS = 30_000;

/** "three" → ["three", undefined], "@scope/pkg@1.2.3" → ["@scope/pkg", "1.2.3"] */
export function splitPackage(spec: string): [string, string | undefined] {
  const at = spec.lastIndexOf("@");
  return at > 0 ? [spec.slice(0, at), spec.slice(at + 1)] : [spec, undefined];
}

export class Runner {
  private queue: string[] = [];
  /** Laufende Läufe (id → Abbruch); höchstens maxParallel, höchstens einer pro Repo */
  private running = new Map<string, { repoId: string; abort: AbortController }>();
  private timer?: NodeJS.Timeout;

  constructor(private store: Store, private emit: (e: ServerEvent) => void) {
    // Läufe, die beim letzten Beenden des Servers noch offen waren
    for (const run of store.allRuns()) {
      if (run.status === "running" || run.status === "queued") {
        this.finish(run, { status: "error", error: "Der Server wurde beendet, bevor der Lauf fertig war." });
      }
    }
    for (const repo of store.repos.all()) {
      try { git(["worktree", "prune"], repo.path); } catch { /* Repo fehlt evtl. */ }
    }
  }

  start() {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), TICK_MS);
  }
  stop() { clearInterval(this.timer); for (const r of this.running.values()) r.abort.abort(); }

  /** Nach einer Änderung von maxParallel weitere Läufe starten */
  kick() { void this.next(); }

  /** Fällige Jobs auslösen. Verpasste Termine werden einmal nachgeholt. */
  private async tick() {
    if (this.store.settings.schedulerPaused) return;
    for (const job of this.store.jobs.all()) {
      if (!job.enabled || job.schedule.kind === "manual") continue;
      if (!job.nextRunAt) {
        this.updateJob(job.id, { nextRunAt: nextRun(job.schedule)?.toISOString() });
        continue;
      }
      if (new Date(job.nextRunAt) <= new Date()) {
        this.updateJob(job.id, { nextRunAt: nextRun(job.schedule)?.toISOString() });
        await this.triggerJob(job.id, "schedule").catch((err) =>
          this.updateJob(job.id, { lastNote: `Fehler: ${(err as Error).message}` }));
      }
    }
  }

  updateJob(id: string, patch: Partial<Job>) {
    const job = this.store.jobs.update(id, patch);
    if (job) this.emit({ type: "job", job });
    return job;
  }

  /** Legt für einen Job die Läufe an (ein Lauf pro Paket). */
  async triggerJob(jobId: string, trigger: Run["trigger"]): Promise<Run[]> {
    const job = this.store.jobs.get(jobId);
    if (!job) throw new Error("Job nicht gefunden.");
    const repo = this.store.repos.get(job.repoId);
    if (!repo) throw new Error("Das Repo dieses Jobs gibt es nicht mehr.");

    let specs = job.packages;
    if (specs.length === 0) {
      const outdated = await outdatedPackages(repo.path);
      specs = outdated.map((p) => p.name).slice(0, job.maxPackages);
    }
    // Pakete, die in diesem Repo schon in der Warteschlange stehen, nicht doppelt
    const busy = new Set(this.store.allRuns()
      .filter((r) => r.repoId === repo.id && (r.status === "queued" || r.status === "running"))
      .map((r) => r.pkg));
    const runs = specs
      .map(splitPackage)
      .filter(([name]) => !busy.has(name))
      .map(([name, version]) => this.enqueue({
        repoId: repo.id, agentId: job.agentId, jobId: job.id, trigger, pkg: name, version: version ?? job.step,
      }));

    this.updateJob(job.id, {
      lastRunAt: now(),
      lastNote: runs.length ? `${runs.length} Lauf/Läufe gestartet` : specs.length ? "Läuft schon" : "Alles aktuell",
    });
    return runs;
  }

  enqueue(o: Pick<Run, "repoId" | "agentId" | "trigger" | "pkg" | "version" | "jobId">): Run {
    const run: Run = {
      ...o, id: newId(), status: "queued", checks: [], checkResults: [], rounds: 0, costUsd: 0, createdAt: now(),
    };
    this.store.saveRun(run);
    this.emit({ type: "run", run });
    this.queue.push(run.id);
    void this.next();
    return run;
  }

  cancel(id: string): boolean {
    const run = this.store.getRun(id);
    if (!run) return false;
    if (run.status === "queued") {
      this.queue = this.queue.filter((q) => q !== id);
      this.finish(run, { status: "cancelled" });
      return true;
    }
    const active = this.running.get(id);
    if (active) { active.abort.abort(); return true; }
    return false;
  }

  private finish(run: Run, patch: Partial<Run>) {
    const finishedAt = now();
    Object.assign(run, patch, {
      finishedAt,
      durationMs: run.startedAt ? Date.parse(finishedAt) - Date.parse(run.startedAt) : undefined,
    });
    this.store.saveRun(run);
    this.emit({ type: "run", run });
  }

  private async next() {
    const max = Math.max(1, this.store.settings.maxParallel);
    while (this.running.size < max) {
      // Den ersten wartenden Lauf nehmen, dessen Repo gerade frei ist
      const busyRepos = new Set([...this.running.values()].map((r) => r.repoId));
      const index = this.queue.findIndex((qid) => {
        const r = this.store.getRun(qid);
        return !r || r.status !== "queued" || !busyRepos.has(r.repoId);
      });
      if (index < 0) return;
      const [id] = this.queue.splice(index, 1);
      const run = this.store.getRun(id);
      if (!run || run.status !== "queued") continue;

      const abort = new AbortController();
      this.running.set(id, { repoId: run.repoId, abort });
      void this.execute(run, abort.signal).finally(() => {
        this.running.delete(id);
        void this.next();
      });
    }
  }

  private async execute(run: Run, signal: AbortSignal) {
    const log = (e: LogEvent) => {
      const line: LogLine = { t: now(), ...e };
      this.store.appendLog(run.id, line);
      this.emit({ type: "log", runId: run.id, line });
    };
    const repo = this.store.repos.get(run.repoId);
    const agent = this.store.agents.get(run.agentId);
    if (!repo || !agent) return this.finish(run, { status: "error", error: "Repo oder Agent gibt es nicht mehr." });

    // Selbst geklonte Repos zuerst auf den neuesten Stand bringen
    if (repo.url) {
      try { await updateRepo(repo.url, repo.path); }
      catch (err) { return this.finish(run, { status: "error", error: `Repo konnte nicht aktualisiert werden: ${(err as Error).message}` }); }
    }

    Object.assign(run, { status: "running", startedAt: now(), model: agent.model || undefined });
    this.store.saveRun(run);
    this.emit({ type: "run", run });
    log({ kind: "step", text: `Start: ${run.pkg} (${run.version}) in ${repo.name} mit Agent «${agent.name}»` });

    try {
      const result = await runUpgrade({
        repo: repo.path,
        pkg: run.pkg,
        version: run.version,
        checks: repo.checks,
        rounds: agent.rounds,
        budgetUsd: agent.budgetUsd,
        maxTurns: agent.maxTurns,
        model: agent.model || undefined,
        provider: agent.provider ?? "claude",
        allowedTools: agent.allowedTools,
        instructions: agent.instructions,
        worktreeDir: path.join(WORKTREES_DIR, run.id),
        log,
        signal,
        onRateLimit: (limits) => { this.store.saveClaudeLimits(limits); this.emit({ type: "usage" }); },
      });
      this.store.saveRunDetail(run.id, { report: result.report, diff: result.diff, changelog: result.changelog });
      this.finish(run, {
        status: result.status === "dry-run" ? "noop" : result.status,
        from: result.from, to: result.to, packageManager: result.packageManager,
        branch: result.branch, commit: result.commit, checks: result.checks,
        checkResults: result.checkResults, rounds: result.rounds, costUsd: result.costUsd, tokens: result.tokens,
        diffStat: result.diffStat, unchecked: result.unchecked,
      });
    } catch (err) {
      const cancelled = err instanceof CancelledError || signal.aborted;
      const message = err instanceof Error ? err.message : String(err);
      log({ kind: cancelled ? "warn" : "error", text: cancelled ? "Lauf abgebrochen." : message });
      this.finish(run, { status: cancelled ? "cancelled" : "error", error: cancelled ? undefined : message });
    }
  }
}
