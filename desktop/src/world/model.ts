// Die Welt der Agenten, ohne 3D: wer welchen Beruf hat, wohin jemand geht, wer wen besucht und wo die Inseln liegen.
// Arbeit, Besuche und Fragen kommen aus den echten Zuständen der Chats (ProjectSnapshot, Posteingang); nur das Spazieren
// ohne Auftrag ist Dekoration. Agenten verschiedener Projekte reden nicht miteinander, darum reist niemand zwischen Inseln.
import type { ChatStatus } from "../chatStatus";

/** Aufgabenbereich. Jeder Look macht daraus einen eigenen Ort (Backend: im Dorf die Schmiede) */
export type Place = "leitung" | "backend" | "design" | "tests" | "recherche" | "werkstatt";
export const PLACES: Place[] = ["leitung", "backend", "recherche", "tests", "design", "werkstatt"];

export interface WorldPerson {
  /** Profil-ID, "" = allgemeiner Chat */
  id: string;
  name: string;
  title?: string;
  role?: string;
  color: string;
  manager: boolean;
  /** Chat ist offen (sonst gehört die Person zum Team, hat aber gerade nichts zu tun) */
  open: boolean;
  status: ChatStatus;
  /** Arbeitet gerade im Auftrag dieses Agenten */
  workingFor?: string;
}
export interface WorldAsk { id: string; agentId: string; kind: "frage" | "freigabe"; text: string }
/** Besuch mit Zeitpunkt. App.tsx schreibt sie immer mit, denn Aufträge schickst du im Chat los, wenn die Welt zu ist. */
export interface Visit extends Errand { id: number; at: number }
export const VISIT_MS = 60_000;
export interface WorldProject { id: string; root: string; name: string; people: WorldPerson[]; asks: WorldAsk[]; visits: Visit[] }

const RULES: [Place, RegExp][] = [
  ["leitung", /manager|leitung|leiter|planer|planung|organis|koordin|product owner|scrum|buddy/],
  ["design", /front-?end|design|\bui\b|\bux\b|grafik|marketing|social|marke|brand|css/],
  ["tests", /test|\bqa\b|qualit|review|security|sicherheit|audit/],
  ["recherche", /research|recherch|doku|docs|schreib|writer|autor|text|analys|daten\b|wissen|lektor/],
  ["backend", /back-?end|server|\bapi\b|datenbank|database|devops|infra|deploy|cloud|\bsql\b|rust|python/],
];
const match = (s: string): Place | null => { const t = s.toLowerCase(); return RULES.find(([, re]) => re.test(t))?.[0] ?? null; };

/** Beruf: der Manager des Projekts sitzt in der Leitung, sonst zählen Titel, dann Name, dann der Anfang der Rolle */
export function placeOf(p: Pick<WorldPerson, "id" | "name" | "title" | "role" | "manager">): Place {
  if (p.manager) return "leitung";
  if (!p.id) return "werkstatt";
  return match(p.title ?? "") ?? match(p.name) ?? match((p.role ?? "").slice(0, 160)) ?? "werkstatt";
}

/** Was jemand gerade tut, abgeleitet aus dem Zustand des Chats */
export type Goal = "arbeit" | "frage" | "fehler" | "fertig" | "wartet" | "frei";
export function goalOf(p: Pick<WorldPerson, "status">, asks: number): Goal {
  if (asks > 0 || p.status === "freigabe") return "frage";
  if (p.status === "denkt" || p.status === "schreibt" || p.status === "arbeitet") return "arbeit";
  if (p.status === "fehler") return "fehler";
  if (p.status === "fertig") return "fertig";
  return p.status === "wartet" ? "wartet" : "frei";
}

/** Ein Besuch: jemand bringt einen Auftrag vorbei oder liefert das Ergebnis ab */
export interface Errand { who: string; to: string; kind: "auftrag" | "ergebnis" }
type Link = Pick<WorldPerson, "id" | "open" | "workingFor">;
export function errandsBetween(prev: Link[] | undefined, next: Link[]): Errand[] {
  if (!prev) return [];
  const out: Errand[] = [];
  const here = new Map(next.map((p) => [p.id, p]));
  const before = new Map(prev.map((p) => [p.id, p]));
  for (const p of next) {
    const old = before.get(p.id)?.workingFor;
    if (p.workingFor === old) continue;
    // Chat geschlossen: es gibt kein Ergebnis, das jemand vorbeibringen könnte
    if (old !== undefined && p.open && here.has(old) && old !== p.id) out.push({ who: p.id, to: old, kind: "ergebnis" });
    if (p.workingFor !== undefined && here.has(p.workingFor) && p.workingFor !== p.id) out.push({ who: p.workingFor, to: p.id, kind: "auftrag" });
  }
  return out;
}

export interface Pt { x: number; z: number }
/** Abstand der Inseln und Radius der Plätze, auf denen Figuren laufen dürfen */
export const ISLAND_GAP = 30;
export const WELL = 1.75;

/** Lage der Inseln: Spirale auf einem Sechseck-Raster, das erste Projekt liegt in der Mitte */
export function islandAt(index: number): Pt {
  if (index <= 0) return { x: 0, z: 0 };
  let ring = 1;
  while (3 * ring * (ring + 1) < index) ring++;
  const k = index - 3 * ring * (ring - 1) - 1;
  const side = Math.floor(k / ring), step = k % ring;
  const corner = (i: number) => ({ x: Math.cos((i * Math.PI) / 3) * ring, z: Math.sin((i * Math.PI) / 3) * ring });
  const a = corner(side), b = corner(side + 1), t = step / ring;
  return { x: (a.x + (b.x - a.x) * t) * ISLAND_GAP, z: (a.z + (b.z - a.z) * t) * ISLAND_GAP };
}

/** Weg über den Platz: führt die gerade Linie durch den Brunnen in der Mitte, geht es aussen herum */
export function route(a: Pt, b: Pt, r = WELL): Pt[] {
  const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz;
  if (len2 < 1e-6) return [b];
  const t = Math.max(0, Math.min(1, -(a.x * dx + a.z * dz) / len2));
  const nx = a.x + dx * t, nz = a.z + dz * t, d = Math.hypot(nx, nz);
  if (d >= r) return [b];
  const len = Math.sqrt(len2);
  // Auf die Seite ausweichen, auf der die Linie schon liegt; genau durch die Mitte: immer rechts herum
  const side = d > 1e-3 ? { x: nx / d, z: nz / d } : { x: -dz / len, z: dx / len };
  return [{ x: side.x * r * 1.5, z: side.z * r * 1.5 }, b];
}

/** Zufall mit festem Startwert: dasselbe Projekt sieht immer gleich aus */
export function seeded(text: string): () => number {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
