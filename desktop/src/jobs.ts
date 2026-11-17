// Jobs für bestehende Repos: Aufträge, die der Agent abarbeitet (Upgrades, Aufräumen, Tests).
// Gespeichert als .lenzo/jobs.json im Projekt. Geplante Jobs laufen nur, solange die App offen ist.

export const JOBS_PATH = ".lenzo/jobs.json";

export type JobStatus = "offen" | "läuft" | "fertig";
export type Schedule = "einmalig" | "täglich" | "wöchentlich";

export interface Job {
  id: string;
  title: string;
  prompt: string;
  schedule: Schedule;
  status: JobStatus;
  createdAt: string;
  lastRun?: string;
}

export const SCHEDULES: Schedule[] = ["einmalig", "täglich", "wöchentlich"];

export function newJob(input: { title: string; prompt: string; schedule: Schedule }, now = new Date(), id = Math.random().toString(36).slice(2, 10)): Job {
  const title = input.title.trim();
  const prompt = input.prompt.trim();
  if (!title) throw new Error("Der Job braucht einen Titel.");
  if (!prompt) throw new Error("Beschreib dem Agent, was er tun soll.");
  if (!SCHEDULES.includes(input.schedule)) throw new Error("Unbekannter Zeitplan.");
  return { id, title, prompt, schedule: input.schedule, status: "offen", createdAt: now.toISOString() };
}

/** Startet einen Job: er wird «läuft», der Zeitpunkt merkt sich den Lauf. */
export function startJob(job: Job, now = new Date()): Job {
  return { ...job, status: "läuft", lastRun: now.toISOString() };
}

/** Markiert einen Job als erledigt. Wiederkehrende Jobs gehen danach wieder auf «offen». */
export function finishJob(job: Job): Job {
  return { ...job, status: job.schedule === "einmalig" ? "fertig" : "offen" };
}

export function serializeJobs(jobs: Job[]): string {
  return JSON.stringify({ version: 1, jobs }, null, 2) + "\n";
}

export function parseJobs(text: string): Job[] {
  if (!text.trim()) return [];
  const data = JSON.parse(text) as { jobs?: unknown };
  if (!Array.isArray(data.jobs)) throw new Error("jobs.json ist beschädigt.");
  return data.jobs as Job[];
}
