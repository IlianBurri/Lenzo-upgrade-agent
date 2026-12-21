// Gemeinsames Board eines Projekts: Regeln ohne Oberfläche (ProjectBoard.tsx zeigt es, board.rs speichert und teilt).
// Ein Ticket ist eine Datei «.lenzo/board/MEN-4.md» mit Kopf wie die Tickets im Wissen (tickets.ts), dazu:
//   titel     der Titel (der Dateiname ist nur die Nummer, damit Umbenennen keinen Konflikt gibt)
//   wer       wer daran arbeitet: ein Name aus dem Team oder ein Agent
//   uid       zufällige Kennung: legen zwei Leute gleichzeitig MEN-5 an, sind es zwei verschiedene Tickets
//   geaendert Zeitpunkt der letzten Änderung (ISO). Beim Zusammenführen gewinnt pro Ticket die neuere Fassung.
//   art       «annahme» für Annahmen nach Lean Startup (Bauen → Messen → Lernen), sonst eine Aufgabe
//   entscheid bei Annahmen: weiter, aendern oder verwerfen. Ohne Entscheid kommt eine Annahme nicht nach «Erledigt».
// Bei Annahmen steht der Text in festen Abschnitten («## Wir glauben» …), damit Agenten und Obsidian ihn lesen können.
// Geteilt wird über die Referenz «refs/lenzo/board» auf origin (Git) und, wenn ihr im Live-Team verbunden seid, sofort.
import { joinFront, nextId, setField, splitFront, str, toTicket, type Status, type Ticket, type Value } from "./tickets";
import { localDay } from "./log";

export type Files = Record<string, string>;
export interface BoardRemote { remote: boolean; head: string; files: Files }
/** Live-Team: ein Ticket hat sich geändert */
export interface BoardMsg { k: "board"; from: string; name: string; content: string }

const field = (md: string, key: string) => str(Object.fromEntries(splitFront(md).fields)[key]);
export const changedAt = (md: string) => field(md, "geaendert");
export const uidOf = (md: string) => field(md, "uid");
export const validName = (name: string) => /^[A-Za-z0-9][A-Za-z0-9._-]{0,76}\.md$/.test(name);

export function boardTickets(files: Files): Ticket[] {
  return Object.entries(files).map(([name, md]) => toTicket(name, md)).filter((t): t is Ticket => !!t);
}

/** Kürzel der Nummern: das häufigste im Board, damit alle im Team gleich nummerieren, auch wenn ihre Ordner anders
 *  heissen. Nur ein leeres Board nimmt es aus dem Ordnernamen («mensa-app» → MEN). Gibt etwas zurück, das nextId versteht. */
export function boardProject(tickets: Ticket[], folder: string): string {
  const count = new Map<string, number>();
  for (const t of tickets) { const m = /^([A-Z]{1,3})-\d+$/.exec(t.id); if (m) count.set(m[1], (count.get(m[1]) ?? 0) + 1); }
  const best = [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return best ? best[0] : folder;
}

const randomUid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");

/** Neues Ticket: Dateiname und Inhalt */
export function newBoardTicket(title: string, project: string, status: Status, existing: Ticket[], who = "", now = new Date(), uid = randomUid()): { name: string; content: string } {
  const id = nextId(project, existing);
  const fields: [string, Value][] = [["typ", "ticket"], ["id", id], ["titel", title.trim() || "Neues Ticket"], ["status", status], ["prioritaet", "mittel"]];
  if (who.trim()) fields.push(["wer", who.trim()]);
  fields.push(["erstellt", localDay(now)], ["uid", uid], ["geaendert", now.toISOString()]);
  return { name: `${id}.md`, content: joinFront(fields, "\n") };
}

/** Neue Annahme: wie ein Ticket, aber mit «art: annahme» */
export function newAssumption(title: string, project: string, status: Status, existing: Ticket[], now = new Date(), uid = randomUid()): { name: string; content: string } {
  const n = newBoardTicket(title.trim() || "Neue Annahme", project, status, existing, "", now, uid);
  const { fields, body } = splitFront(n.content);
  fields.splice(1, 0, ["art", "annahme"]);
  return { name: n.name, content: joinFront(fields, body) };
}

export type Decision = "weiter" | "aendern" | "verwerfen";
export const DECISION_IDS: Decision[] = ["weiter", "aendern", "verwerfen"];
export const isDecision = (s: string): s is Decision => (DECISION_IDS as string[]).includes(s);

/** Die vier Abschnitte einer Annahme und ihre Überschrift in der Datei */
export type Part = "glaube" | "test" | "kriterium" | "ergebnis";
export const PARTS: { id: Part; heading: string }[] = [
  { id: "glaube", heading: "Wir glauben" },
  { id: "test", heading: "So prüfen wir" },
  { id: "kriterium", heading: "Bestätigt, wenn" },
  { id: "ergebnis", heading: "Ergebnis" },
];
export type Parts = Record<Part, string>;

/** Text einer Annahme in ihre Abschnitte zerlegen. Was vor dem ersten Abschnitt steht, bleibt als «rest». */
export function readParts(body: string): { parts: Parts; rest: string } {
  const parts: Parts = { glaube: "", test: "", kriterium: "", ergebnis: "" };
  const out: Record<string, string[]> = { rest: [] };
  let current = "rest";
  for (const line of body.split(/\r?\n/)) {
    const h = /^##\s+(.+?)\s*$/.exec(line);
    const part = h && PARTS.find((p) => p.heading.toLowerCase() === h[1].replace(/:$/, "").toLowerCase());
    if (part) { current = part.id; out[current] ??= []; continue; }
    (out[current] ??= []).push(line);
  }
  for (const p of PARTS) parts[p.id] = (out[p.id] ?? []).join("\n").trim();
  return { parts, rest: out.rest.join("\n").trim() };
}

/** Abschnitte wieder zu Text machen (leere fallen weg) */
export function writeParts(parts: Parts, rest = ""): string {
  const blocks = [rest.trim(), ...PARTS.filter((p) => parts[p.id].trim()).map((p) => `## ${p.heading}\n\n${parts[p.id].trim()}`)].filter(Boolean);
  return blocks.length ? `\n${blocks.join("\n\n")}\n` : "\n";
}

/** Darf die Karte nach «Erledigt»? Aufgaben immer, Annahmen nur mit Entscheid. */
export function canFinish(md: string): boolean {
  const f = Object.fromEntries(splitFront(md).fields);
  return str(f.art).toLowerCase() !== "annahme" || isDecision(str(f.entscheid));
}

/** Feld ändern und den Zeitpunkt der Änderung setzen */
export const touch = (md: string, key: string, value: Value, now = new Date()) => setField(setField(md, key, value), "geaendert", now.toISOString());

/** Welche Fassung bleibt? Die neuere; bei Gleichstand die vom Server, damit alle dasselbe sehen. */
const pick = (mine: string, theirs: string) => (changedAt(mine) > changedAt(theirs) ? mine : theirs);

export interface Merged {
  /** So sieht das Board danach aus (wird geteilt) */
  files: Files;
  /** Lokal neu zu schreiben */
  write: Files;
}

/** Lokales Board und das auf origin zusammenführen. Jedes Ticket für sich, die neuere Fassung gewinnt. */
export function merge(local: Files, remote: Files, project: string): Merged {
  const files: Files = { ...remote };
  const write: Files = {};
  const clashes: string[] = [];
  for (const [name, mine] of Object.entries(local)) {
    const theirs = remote[name];
    if (theirs === undefined) { files[name] = mine; continue; }
    if (theirs === mine) continue;
    if (uidOf(mine) && uidOf(theirs) && uidOf(mine) !== uidOf(theirs)) { clashes.push(name); continue; }
    const keep = pick(mine, theirs);
    files[name] = keep;
    if (keep !== mine) write[name] = keep;
  }
  // Gleiche Nummer, anderes Ticket: das vom Server behält die Nummer, das eigene bekommt die nächste freie
  for (const name of clashes.sort()) {
    const id = nextId(project, boardTickets(files));
    const next = `${id}.md`;
    files[next] = setField(local[name], "id", id);
    write[next] = files[next];
    write[name] = remote[name];
  }
  for (const [name, theirs] of Object.entries(remote)) if (local[name] === undefined) write[name] = theirs;
  return { files, write };
}

/** Wie viele eigene Tickets sind noch nicht geteilt? */
export const pending = (local: Files, remote: Files) => Object.entries(local).filter(([name, md]) => remote[name] !== md).length;

/** Live-Nachricht übernehmen? Nur gültige Namen, und nur wenn sie neuer ist als das, was hier liegt. */
export function acceptLive(local: string | undefined, msg: BoardMsg): boolean {
  if (!validName(msg.name) || typeof msg.content !== "string" || msg.content.length > 200_000 || !toTicket(msg.name, msg.content)) return false;
  if (local === undefined) return true;
  if (uidOf(local) && uidOf(msg.content) && uidOf(local) !== uidOf(msg.content)) return false;
  return changedAt(msg.content) > changedAt(local);
}
