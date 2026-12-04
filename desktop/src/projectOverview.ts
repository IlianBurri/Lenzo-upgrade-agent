// Daten für die Übersicht «Alle Projekte» (Dashboard.tsx): pro Projekt der Zustand auf einen Blick. Was die Agenten gerade tun, kommt aus den
// Chats (ProjectSnapshot), Kosten und letzte Aktivität aus dem Protokoll des Projekts (.lenzo/protokoll.jsonl).
import { dayOf, localDay, type LogEntry } from "./log";

export type ProjectState = "frage" | "problem" | "arbeitet" | "fertig" | "ruhig";

export interface ProjectActivity {
  /** Kosten heute in Dollar, über alle Agenten des Projekts */
  costToday: number;
  /** Letzter Eintrag, der für dich zählt (keine einzelnen Werkzeug-Aufrufe) */
  last: { name: string; kind: LogEntry["kind"]; text: string; t: string } | null;
}

const QUIET: LogEntry["kind"][] = ["werkzeug", "erlaubt"];

/** Aus dem Protokoll (neueste zuerst, wie parseLog) Kosten von heute und letzte Aktivität lesen */
export function activityOf(entries: LogEntry[], now = new Date()): ProjectActivity {
  const day = localDay(now);
  let costToday = 0;
  for (const e of entries) if (e.cost && dayOf(e.t) === day) costToday += e.cost;
  const e = entries.find((x) => !QUIET.includes(x.kind));
  return { costToday: Math.round(costToday * 10000) / 10000, last: e ? { name: e.name || "Allgemein", kind: e.kind, text: e.text, t: e.t } : null };
}

/** Zustand eines Projekts: offene Fragen zuerst, dann Fehler, dann ob jemand arbeitet */
export function stateOf(statuses: string[], openQuestions: number): ProjectState {
  if (openQuestions > 0 || statuses.includes("freigabe")) return "frage";
  if (statuses.includes("fehler")) return "problem";
  if (statuses.some((s) => s === "denkt" || s === "schreibt" || s === "arbeitet")) return "arbeitet";
  if (statuses.includes("fertig")) return "fertig";
  return "ruhig";
}

/** Reihenfolge der Karten: wer etwas von dir braucht, zuerst; dann wer arbeitet; sonst wie geöffnet */
export function sortCards<T extends { state: ProjectState }>(cards: T[]): T[] {
  const rank: Record<ProjectState, number> = { frage: 0, problem: 1, arbeitet: 2, fertig: 3, ruhig: 4 };
  return cards.map((c, i) => [c, i] as const).sort((a, b) => rank[a[0].state] - rank[b[0].state] || a[1] - b[1]).map(([c]) => c);
}

/** «vor 5 min», «vor 2 h», «gestern» */
export function since(iso: string, now = new Date()): string {
  const s = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "gerade eben";
  const m = Math.round(s / 60);
  if (m < 60) return `vor ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `vor ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "gestern" : `vor ${d} Tagen`;
}
