// Daten für die Übersicht «Alle Projekte» (Dashboard.tsx): pro Projekt der Zustand auf einen Blick. Was die Agenten gerade tun, kommt aus den
// Chats (ProjectSnapshot), Kosten und letzte Aktivität aus dem Protokoll des Projekts (.lenzo/protokoll.jsonl).
import { dayOf, localDay, type LogEntry } from "./log";
import { getLang, t } from "./i18n";
const locale = () => (getLang() === "de" ? "de-CH" : getLang() === "zh" ? "zh-CN" : "en-US");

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
  if (s < 60) return t("gerade eben");
  const m = Math.round(s / 60);
  if (m < 60) return t("vor {n} min", { n: m });
  const h = Math.round(m / 60);
  if (h < 24) return t("vor {n} h", { n: h });
  const d = Math.round(h / 24);
  return d === 1 ? t("gestern") : t("vor {n} Tagen", { n: d });
}

// ---- Woche und letzte Aktivität über alle Projekte (Today.tsx) ----

export interface DayStat { day: string; /** «Mo» */ short: string; /** «Montag, 7. Dezember» */ long: string; done: number; cost: number }
/** Erledigte Aufträge und Kosten der letzten 7 Tage, heute zuletzt */
export function weekOf(logs: LogEntry[][], now = new Date()): DayStat[] {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i);
    return { day: localDay(d), short: d.toLocaleDateString(locale(), { weekday: "short" }).replace(".", ""), long: d.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long" }), done: 0, cost: 0 };
  });
  const by = new Map(days.map((d) => [d.day, d]));
  for (const log of logs) for (const e of log) {
    const d = by.get(dayOf(e.t));
    if (!d) continue;
    if (e.kind === "fertig") d.done++;
    d.cost += e.cost ?? 0;
  }
  return days;
}

/** Was im Verlauf steht: Aufträge und wie sie ausgingen, keine einzelnen Werkzeuge und Freigaben */
const FEED: LogEntry["kind"][] = ["auftrag", "auftrag-vergeben", "fertig", "fehler", "gestoppt", "frage"];
/** Die neuesten Einträge aller Projekte (jedes Protokoll neueste zuerst, wie parseLog) */
export const feedOf = <P,>(logs: { project: P; entries: LogEntry[] }[], max = 8): (LogEntry & { project: P })[] => logs
  .flatMap(({ project, entries }) => { const out: (LogEntry & { project: P })[] = []; for (const e of entries) { if (FEED.includes(e.kind)) out.push({ ...e, project }); if (out.length === max) break; } return out; })
  .sort((a, b) => b.t.localeCompare(a.t)).slice(0, max);

export const greeting = (now = new Date()) => { const h = now.getHours(); return h < 5 ? t("Gute Nacht") : h < 11 ? t("Guten Morgen") : h < 17 ? t("Guten Tag") : t("Guten Abend"); };
/** Der Satz unter der Begrüssung */
export function summaryLine(n: { asks: number; open: number; working: number }): string {
  const parts = [
    n.asks && (n.asks === 1 ? t("1 Anfrage wartet auf dich") : t("{n} Anfragen warten auf dich", { n: n.asks })),
    n.open && (n.open === 1 ? t("1 Ergebnis ist bereit zum Übernehmen") : t("{n} Ergebnisse sind bereit zum Übernehmen", { n: n.open })),
    n.working && (n.working === 1 ? t("1 Agent arbeitet") : t("{n} Agenten arbeiten", { n: n.working })),
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : t("Nichts offen.");
}
