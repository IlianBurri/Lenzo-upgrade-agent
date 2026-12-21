// Jobs und Routinen: Aufträge, die ein Agent abarbeitet (Upgrades, Aufräumen, Tests, Zusammenfassungen).
// Gespeichert als .lenzo/jobs.json im Projekt. Routinen (täglich, wöchentlich) laufen zur eingestellten Zeit von selbst,
// solange die App offen ist. Verpasste Läufe holt die App einmal nach, wenn das Projekt wieder offen ist.
import { fence } from "./fence";

export const JOBS_PATH = ".lenzo/jobs.json";

type JobStatus = "offen" | "läuft" | "fertig";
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
  /** Aufgabe aus dem Bauplan: «Alle abarbeiten» nimmt sie in dieser Reihenfolge */
  plan?: boolean;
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

// ------------------------------------------------------------------ Aufgaben aus dem Bauplan

/** Absender-Kennung im Chat: so erkennt ProjectView, welche Bauplan-Aufgabe fertig ist */
export const PLAN_FROM = "plan:";
const MAX_PLAN_TASKS = 12;

/** Auftrag an die lokale KI: den Bauplan in kleine, prüfbare Aufgaben mit zuständigem Agent zerlegen */
export function planTasksPrompt(bauplanMd: string, agents: string[]): string {
  return [
    "Zerlege diesen Bauplan in 4 bis 12 kleine Aufgaben, die ein Coding-Agent nacheinander erledigt.",
    "- Die erste Aufgabe baut das kleinste Stück, das das Problem für die ersten Kunden schon löst. Jede weitere baut darauf auf.",
    "- Jede Aufgabe ist in einer Sitzung machbar und sagt am Ende, woran man erkennt, dass sie fertig ist.",
    "- Halte dich an Stack, Hosting und Budget aus dem Bauplan.",
    `- Gib jede Aufgabe genau einem Agenten: ${[...agents, "Allgemein"].join(", ")}.`,
    'Antworte nur mit JSON, ohne Markdown: [{"titel": "...", "auftrag": "...", "an": "..."}]',
    "",
    fence("bauplan", bauplanMd.slice(0, 20_000)),
  ].join("\n");
}

/** Liest die Aufgaben aus der Antwort, auch mit Text drumherum. Unbekannte Agenten gehen an den allgemeinen Chat. */
export function parsePlanTasks(text: string, agents: { id: string; name: string }[], now = new Date()): Job[] {
  let raw: unknown;
  try { raw = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1)); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  const out: Job[] = [];
  for (const t of raw) {
    const title = typeof t?.titel === "string" ? t.titel.trim().slice(0, 120) : "";
    const prompt = typeof t?.auftrag === "string" ? t.auftrag.trim().slice(0, 4000) : "";
    if (!title || !prompt) continue;
    const agent = agents.find((a) => typeof t?.an === "string" && a.name.toLowerCase() === t.an.trim().toLowerCase())?.id;
    out.push({ ...newJob({ title, prompt, schedule: "einmalig", agent }, now, `p${now.getTime().toString(36)}${out.length}`), plan: true });
    if (out.length >= MAX_PLAN_TASKS) break;
  }
  return out;
}

/** Nächste offene Bauplan-Aufgabe in der gespeicherten Reihenfolge */
export const nextPlanJob = (jobs: Job[]) => jobs.find((j) => j.plan && j.status === "offen");

/** Neue Bauplan-Aufgaben ersetzen die noch nicht erledigten alten, erledigte bleiben stehen */
export const replacePlanJobs = (jobs: Job[], fresh: Job[]) => [...jobs.filter((j) => !j.plan || j.status === "fertig"), ...fresh];
