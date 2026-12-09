// Einfacher Speicher: alles im Arbeitsspeicher, jede Änderung sofort als
// JSON-Datei geschrieben (erst in eine Temp-Datei, dann umbenennen, damit
// bei einem Absturz keine halbe Datei entsteht).
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { ClaudeLimits } from "../agent.js";
import { DEFAULT_SETTINGS, DEFAULT_TOOLS } from "../defaults.js";
import type { AgentProfile, Job, LogLine, Repo, Run, RunDetail, Settings } from "./types.js";

export { DEFAULT_SETTINGS };

/**
 * Datenordner: $LENZO_UPGRADE_HOME (alt: $RELVO_HOME), sonst ~/.lenzo/upgrade, neben dem Gedächtnis und den Buddies
 * von Lenzo im Terminal. Wer schon Daten in einem alten Ordner hat (~/.relvo, davor ~/.upgrade-agent), behält ihn,
 * bis der neue existiert.
 */
function dataHome(): string {
  const fromEnv = process.env.LENZO_UPGRADE_HOME ?? process.env.RELVO_HOME ?? process.env.UPGRADE_AGENT_HOME;
  if (fromEnv) return fromEnv;
  const current = path.join(os.homedir(), ".lenzo", "upgrade");
  if (existsSync(current)) return current;
  const legacy = [path.join(os.homedir(), ".relvo"), path.join(os.homedir(), ".upgrade-agent")].find((d) => existsSync(d));
  return legacy ?? current;
}
export const HOME = dataHome();
const RUNS_DIR = path.join(HOME, "runs");
export const WORKTREES_DIR = path.join(HOME, "worktrees");

function readJson<T>(file: string, fallback: T): T {
  try { return JSON.parse(readFileSync(file, "utf8")) as T; } catch { return fallback; }
}

function writeJson(file: string, data: unknown) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, file);
}

export const newId = () => randomUUID().slice(0, 8);
export const now = () => new Date().toISOString();

class Collection<T extends { id: string }> {
  private items: T[];
  constructor(private file: string) {
    this.items = readJson<T[]>(file, []);
  }
  all(): T[] { return this.items; }
  get(id: string): T | undefined { return this.items.find((i) => i.id === id); }
  insert(item: T): T { this.items.push(item); this.save(); return item; }
  update(id: string, patch: Partial<T>): T | undefined {
    const item = this.get(id);
    if (!item) return undefined;
    Object.assign(item, patch);
    this.save();
    return item;
  }
  remove(id: string): boolean {
    const before = this.items.length;
    this.items = this.items.filter((i) => i.id !== id);
    if (this.items.length !== before) this.save();
    return this.items.length !== before;
  }
  private save() { writeJson(this.file, this.items); }
}

export class Store {
  repos: Collection<Repo>;
  agents: Collection<AgentProfile>;
  jobs: Collection<Job>;
  private runs = new Map<string, Run>();
  private settingsFile = path.join(HOME, "settings.json");
  settings: Settings;

  constructor() {
    for (const dir of [HOME, RUNS_DIR, WORKTREES_DIR]) mkdirSync(dir, { recursive: true });
    this.repos = new Collection<Repo>(path.join(HOME, "repos.json"));
    this.agents = new Collection<AgentProfile>(path.join(HOME, "agents.json"));
    this.jobs = new Collection<Job>(path.join(HOME, "jobs.json"));
    this.settings = { ...DEFAULT_SETTINGS, ...readJson<Partial<Settings>>(this.settingsFile, {}) };

    for (const f of readdirSync(RUNS_DIR)) {
      if (!f.endsWith(".run.json")) continue;
      const run = readJson<Run | null>(path.join(RUNS_DIR, f), null);
      if (run) this.runs.set(run.id, run);
    }

    if (this.agents.all().length === 0) {
      this.agents.insert({
        id: newId(), name: "Standard", description: "Voreinstellungen wie in der CLI",
        model: "", budgetUsd: 2, rounds: 3, maxTurns: 60, allowedTools: DEFAULT_TOOLS,
        instructions: "", createdAt: now(),
      });
    }
  }

  /** Letzte bekannte Auslastung der Claude-Limits (usage.json) */
  claudeLimits(): ClaudeLimits | null {
    return readJson<{ claudeLimits?: ClaudeLimits }>(path.join(HOME, "usage.json"), {}).claudeLimits ?? null;
  }
  saveClaudeLimits(limits: ClaudeLimits) {
    writeJson(path.join(HOME, "usage.json"), { claudeLimits: limits });
  }

  saveSettings(patch: Partial<Settings>): Settings {
    this.settings = { ...this.settings, ...patch };
    writeJson(this.settingsFile, this.settings);
    return this.settings;
  }

  allRuns(): Run[] {
    return [...this.runs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  getRun(id: string) { return this.runs.get(id); }
  saveRun(run: Run) {
    this.runs.set(run.id, run);
    writeJson(path.join(RUNS_DIR, `${run.id}.run.json`), run);
  }
  saveRunDetail(id: string, detail: RunDetail) {
    writeJson(path.join(RUNS_DIR, `${id}.detail.json`), detail);
  }
  runDetail(id: string): RunDetail {
    return readJson<RunDetail>(path.join(RUNS_DIR, `${id}.detail.json`), {});
  }
  appendLog(id: string, line: LogLine) {
    appendFileSync(path.join(RUNS_DIR, `${id}.log.jsonl`), JSON.stringify(line) + "\n");
  }
  readLog(id: string): LogLine[] {
    const file = path.join(RUNS_DIR, `${id}.log.jsonl`);
    if (!existsSync(file)) return [];
    return readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as LogLine);
  }
}
