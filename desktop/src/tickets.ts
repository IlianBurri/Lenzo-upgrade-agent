// Tickets im «Wissen»: ganz normale Seiten mit Eigenschaften oben im Kopf (YAML-Frontmatter wie in Obsidian),
// abgelegt in «<Projekt>/Tickets/». Das Board liest nur diese Köpfe, der Text darunter ist eine Wiki-Seite wie jede andere.
import { titleOf } from "./wiki";
import { localDay } from "./log";
import { t } from "./i18n";

export type Status = "backlog" | "offen" | "in-arbeit" | "erledigt";
export type Priority = "hoch" | "mittel" | "niedrig";
/** Im Board des Projekts: eine Aufgabe oder eine Annahme (Lean Startup, Feld «art») */
export type Kind = "ticket" | "annahme";

export const STATUSES: { id: Status; label: string }[] = [
  { id: "backlog", label: t("Später") },
  { id: "offen", label: t("Offen") },
  { id: "in-arbeit", label: t("In Arbeit") },
  { id: "erledigt", label: t("Erledigt") },
];
export const PRIORITIES: { id: Priority; label: string }[] = [
  { id: "hoch", label: t("Hoch") },
  { id: "mittel", label: t("Mittel") },
  { id: "niedrig", label: t("Niedrig") },
];

export interface Ticket {
  path: string;
  id: string;
  title: string;
  status: Status;
  priority: Priority;
  project: string;
  milestone: string;
  labels: string[];
  created: string;
  /** Wer daran arbeitet (Feld «wer», im Board des Projekts) */
  who: string;
  /** Aufgabe oder Annahme (Feld «art») */
  kind: Kind;
  /** Bei Annahmen: was das Team gelernt und entschieden hat (Feld «entscheid»: weiter, aendern, verwerfen) */
  decision: string;
}

export type Value = string | string[];
export interface Front { fields: [string, Value][]; body: string }

/** Kopf und Text trennen. Ohne Kopf: keine Felder, der ganze Text ist der Inhalt. */
export function splitFront(md: string): Front {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(md);
  if (!m) return { fields: [], body: md };
  const fields: [string, Value][] = [];
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-zÄÖÜäöü_][\wÄÖÜäöü-]*):\s*(.*)$/.exec(line);
    if (kv) fields.push([kv[1], parseValue(kv[2])]);
    else if (/^\s+-\s+/.test(line) && fields.length) {
      // Liste im Block-Stil (wie Obsidian sie schreibt): «labels:» und darunter «  - ui»
      const last = fields[fields.length - 1];
      const item = unquote(line.replace(/^\s+-\s+/, "").trim());
      last[1] = Array.isArray(last[1]) ? [...last[1], item] : last[1] === "" ? [item] : [last[1], item];
    }
  }
  return { fields, body: md.slice(m[0].length) };
}

function parseValue(raw: string): Value {
  const v = raw.trim();
  if (v.startsWith("[") && v.endsWith("]")) return v.slice(1, -1).split(",").map((s) => unquote(s.trim())).filter(Boolean);
  return unquote(v);
}
const unquote = (s: string) => (/^(".*"|'.*')$/.test(s) ? s.slice(1, -1).replace(/\\"/g, '"') : s);
const quote = (s: string) => (s === "" || /^[\s\-?:,[\]{}#&*!|>'"%@`]|[:#]\s|\s$|^(true|false|null|\d+)$/i.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s);

export function joinFront(fields: [string, Value][], body: string): string {
  if (!fields.length) return body;
  const lines = fields.map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.map(quote).join(", ")}]` : quote(v)}`);
  return `---\n${lines.join("\n")}\n---\n${body.startsWith("\n") ? body : `\n${body}`}`;
}

/** Ein Feld setzen (Reihenfolge und fremde Felder bleiben). Leere Werte fallen weg. */
export function setField(md: string, key: string, value: Value): string {
  const { fields, body } = splitFront(md);
  const empty = Array.isArray(value) ? value.length === 0 : value.trim() === "";
  const i = fields.findIndex(([k]) => k === key);
  if (empty) { if (i >= 0) fields.splice(i, 1); }
  else if (i >= 0) fields[i] = [key, value];
  else fields.push([key, value]);
  return joinFront(fields, body);
}

/** Der Text ohne Kopf ändert sich, der Kopf bleibt */
export const withBody = (md: string, body: string) => joinFront(splitFront(md).fields, body);

export const str = (v: Value | undefined) => (Array.isArray(v) ? v.join(", ") : v ?? "");
/** Projekt eines Tickets: Feld «projekt», sonst der oberste Ordner */
const projectOf = (path: string, field: string) => field || (path.includes("/") ? path.split("/")[0] : "");

export function toTicket(path: string, md: string): Ticket | null {
  const { fields } = splitFront(md);
  const f = Object.fromEntries(fields);
  if (str(f.typ).toLowerCase() !== "ticket") return null;
  const status = STATUSES.some((s) => s.id === f.status) ? (f.status as Status) : "offen";
  const priority = PRIORITIES.some((p) => p.id === f.prioritaet) ? (f.prioritaet as Priority) : "mittel";
  const labels = Array.isArray(f.labels) ? f.labels : str(f.labels).split(",").map((s) => s.trim()).filter(Boolean);
  const name = titleOf(path);
  const id = str(f.id);
  // Datei heisst «LEN-3 Titel.md»: im Board ohne die Nummer vorne
  // Im Board des Projekts heisst die Datei nur nach der Nummer, der Titel steht im Feld «titel»
  const title = str(f.titel) || (id && name.startsWith(`${id} `) ? name.slice(id.length + 1) : name);
  return { path, id, title, status, priority, project: projectOf(path, str(f.projekt)), milestone: str(f.meilenstein), labels, created: str(f.erstellt), who: str(f.wer), kind: str(f.art).toLowerCase() === "annahme" ? "annahme" : "ticket", decision: str(f.entscheid) };
}

export function ticketsFrom(contents: Record<string, string>): Ticket[] {
  return Object.entries(contents).map(([p, md]) => toTicket(p, md)).filter((t): t is Ticket => !!t);
}

const RANK: Record<Priority, number> = { hoch: 0, mittel: 1, niedrig: 2 };
const num = (id: string) => Number(/(\d+)$/.exec(id)?.[1] ?? 0);
/** Wichtiges zuerst, dann die ältere Nummer */
export const byPriority = (a: Ticket, b: Ticket) => RANK[a.priority] - RANK[b.priority] || num(a.id) - num(b.id) || a.title.localeCompare(b.title, "de");

/** «Lenzo» → «LEN», ohne Projekt «T» */
export function prefixOf(project: string): string {
  const letters = project.normalize("NFD").replace(/[^A-Za-z]/g, "").toUpperCase();
  return letters.slice(0, 3) || "T";
}
export function nextId(project: string, tickets: Ticket[]): string {
  const prefix = prefixOf(project);
  const max = tickets.filter((t) => t.id.startsWith(`${prefix}-`)).reduce((m, t) => Math.max(m, num(t.id)), 0);
  return `${prefix}-${max + 1}`;
}

/** Neues Ticket: Pfad und Inhalt */
export function newTicket(title: string, project: string, status: Status, tickets: Ticket[], today = localDay()): { path: string; content: string } {
  const id = nextId(project, tickets);
  const clean = title.trim().replace(/[\\/:*?"<>|]/g, "-") || "Neues Ticket";
  const path = `${project ? `${project}/` : ""}Tickets/${id} ${clean}.md`;
  const fields: [string, Value][] = [["typ", "ticket"], ["id", id], ["status", status], ["prioritaet", "mittel"], ["erstellt", today]];
  return { path, content: joinFront(fields, "\n") };
}

/** Ordner, in denen Tickets liegen dürfen: die obersten Ordner des Wissens */
export const projectsIn = (paths: string[]) => [...new Set(paths.filter((p) => p.includes("/")).map((p) => p.split("/")[0]))].sort((a, b) => a.localeCompare(b, "de"));

// Meilensteine: Seiten mit «typ: meilenstein» und Zieldatum in «<Projekt>/Meilensteine/». Tickets zeigen mit
// «meilenstein: Name» darauf. Ein Name, den Tickets nennen, ohne eigene Seite, erscheint als Meilenstein ohne Datum.
export interface Milestone {
  path: string | null;
  name: string;
  project: string;
  date: string;
  tickets: Ticket[];
  done: number;
}

export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

export function milestonesFrom(contents: Record<string, string>, tickets: Ticket[]): Milestone[] {
  const out: Milestone[] = [];
  for (const [path, md] of Object.entries(contents)) {
    const f = Object.fromEntries(splitFront(md).fields);
    if (str(f.typ).toLowerCase() !== "meilenstein") continue;
    const date = str(f.ziel);
    out.push({ path, name: titleOf(path), project: projectOf(path, str(f.projekt)), date: isDate(date) ? date : "", tickets: [], done: 0 });
  }
  const key = (name: string) => name.trim().toLowerCase();
  for (const t of tickets) {
    if (!t.milestone) continue;
    let m = out.find((x) => key(x.name) === key(t.milestone) && x.project === t.project) ?? out.find((x) => key(x.name) === key(t.milestone) && !x.project);
    if (!m) { m = { path: null, name: t.milestone, project: t.project, date: "", tickets: [], done: 0 }; out.push(m); }
    m.tickets.push(t);
    if (t.status === "erledigt") m.done++;
  }
  // Mit Datum zuerst (früheste oben), ohne Datum am Schluss
  return out.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.project.localeCompare(b.project, "de") || a.name.localeCompare(b.name, "de"));
}

/** Tage bis zum Datum (negativ: vorbei) */
export function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

export type MilestoneState = "erreicht" | "verspaetet" | "bald" | "geplant" | "ohne-datum";
export function stateOf(m: Milestone, today: string): MilestoneState {
  if (m.tickets.length > 0 && m.done === m.tickets.length) return "erreicht";
  if (!m.date) return "ohne-datum";
  const d = daysUntil(m.date, today);
  return d < 0 ? "verspaetet" : d <= 14 ? "bald" : "geplant";
}

export function newMilestone(name: string, project: string, date: string): { path: string; content: string } {
  const clean = name.trim().replace(/[\\/:*?"<>|]/g, "-") || "Meilenstein";
  const fields: [string, Value][] = [["typ", "meilenstein"]];
  if (isDate(date)) fields.push(["ziel", date]);
  return { path: `${project ? `${project}/` : ""}Meilensteine/${clean}.md`, content: joinFront(fields, "\n") };
}

/** Monate, die die Zeitleiste zeigt: vom aktuellen (oder frühesten) bis zum letzten Meilenstein, mindestens drei */
export function monthsSpan(dates: string[], today: string): string[] {
  const all = [...dates.filter(isDate), today].sort();
  const [y0, m0] = all[0].slice(0, 7).split("-").map(Number);
  const [y1, m1] = all[all.length - 1].slice(0, 7).split("-").map(Number);
  const count = Math.max(3, (y1 - y0) * 12 + (m1 - m0) + 1);
  return Array.from({ length: Math.min(count, 36) }, (_, i) => {
    const y = y0 + Math.floor((m0 - 1 + i) / 12), m = ((m0 - 1 + i) % 12) + 1;
    return `${y}-${String(m).padStart(2, "0")}`;
  });
}

/** Position eines Datums auf der Zeitleiste, 0 bis 1 */
export function positionIn(months: string[], date: string): number {
  const start = Date.parse(`${months[0]}-01T00:00:00Z`);
  const [y, m] = months[months.length - 1].split("-").map(Number);
  const end = Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1);
  return Math.min(1, Math.max(0, (Date.parse(`${date}T00:00:00Z`) - start) / (end - start)));
}
