// Jobs und Routinen: Aufträge, die ein Agent abarbeitet (Upgrades, Aufräumen, Tests, Zusammenfassungen).
// Gespeichert als .lenzo/jobs.json im Projekt. Routinen (täglich, wöchentlich) laufen zur eingestellten Zeit von selbst,
// solange die App offen ist. Verpasste Läufe holt die App einmal nach, wenn das Projekt wieder offen ist.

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
  /** Uhrzeit für Routinen, "HH:MM" (Ortszeit) */
  time?: string;
  /** Wochentag für wöchentliche Routinen, 0 = Sonntag … 6 = Samstag */
  weekday?: number;
  /** Agent, der den Job erledigt ("" oder fehlt = allgemeiner Chat) */
  agent?: string;
  /** Pausierte Routinen laufen nicht von selbst */
  paused?: boolean;
}

export const WEEKDAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const DEFAULT_TIME = "08:00";

const atTime = (base: Date, time = DEFAULT_TIME) => {
  const [h, m] = (/^\d{2}:\d{2}$/.test(time) ? time : DEFAULT_TIME).split(":").map(Number);
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d;
};

/** Letzter geplanter Zeitpunkt vor oder gleich `now` (null bei einmaligen Jobs) */
export function lastDue(job: Job, now = new Date()): Date | null {
  if (job.schedule === "einmalig") return null;
  const d = atTime(now, job.time);
  if (job.schedule === "täglich") { if (d > now) d.setDate(d.getDate() - 1); return d; }
  const wd = job.weekday ?? 1;
  d.setDate(d.getDate() - ((d.getDay() - wd + 7) % 7));
  if (d > now) d.setDate(d.getDate() - 7);
  return d;
}

/** Nächster geplanter Zeitpunkt nach `now` */
export function nextDue(job: Job, now = new Date()): Date | null {
  const last = lastDue(job, now);
  if (!last) return null;
  const n = new Date(last);
  n.setDate(n.getDate() + (job.schedule === "täglich" ? 1 : 7));
  return n;
}

/** Fällig, wenn seit dem letzten Lauf (oder dem Anlegen) ein geplanter Zeitpunkt vorbei ist */
export function isDue(job: Job, now = new Date()): boolean {
  if (job.paused || job.status === "läuft") return false;
  const last = lastDue(job, now);
  if (!last) return false;
  const since = new Date(job.lastRun ?? job.createdAt);
  return last > since;
}

export const SCHEDULES: Schedule[] = ["einmalig", "täglich", "wöchentlich"];

export function newJob(input: { title: string; prompt: string; schedule: Schedule; time?: string; weekday?: number; agent?: string }, now = new Date(), id = Math.random().toString(36).slice(2, 10)): Job {
  const title = input.title.trim();
  const prompt = input.prompt.trim();
  if (!title) throw new Error("Der Job braucht einen Titel.");
  if (!prompt) throw new Error("Beschreib dem Agent, was er tun soll.");
  if (!SCHEDULES.includes(input.schedule)) throw new Error("Unbekannter Zeitplan.");
  if (input.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) throw new Error("Die Uhrzeit braucht die Form HH:MM.");
  const job: Job = { id, title, prompt, schedule: input.schedule, status: "offen", createdAt: now.toISOString() };
  if (input.schedule !== "einmalig") job.time = input.time || DEFAULT_TIME;
  if (input.schedule === "wöchentlich") job.weekday = input.weekday ?? 1;
  if (input.agent) job.agent = input.agent;
  return job;
}

/** Startet einen Job: er wird «läuft», der Zeitpunkt merkt sich den Lauf. */
export function startJob(job: Job, now = new Date()): Job {
  return { ...job, status: job.schedule === "einmalig" ? "läuft" : "offen", lastRun: now.toISOString() };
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
