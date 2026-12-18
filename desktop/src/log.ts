// Protokoll und Kosten: jede Aktion eines Agenten und jede Freigabe landet als Zeile in .lenzo/protokoll.jsonl.
// Die Kosten pro Agent und Tag zählen gegen sein Tagesbudget (gesetzt in den Rechten).
import { redact } from "./redact";
import { t } from "./i18n";

export const LOG_PATH = ".lenzo/protokoll.jsonl";

export type LogKind = "auftrag" | "werkzeug" | "erlaubt" | "abgelehnt" | "gesperrt" | "auftrag-vergeben" | "ergebnis" | "fertig" | "fehler" | "gestoppt" | "frage";
export interface LogEntry {
  /** ISO-Zeit */
  t: string;
  /** Agent ("" = allgemeiner Chat) und sein Name zum Zeitpunkt */
  agent: string;
  name: string;
  kind: LogKind;
  text: string;
  /** Kosten dieser Antwort in Dollar (nur bei «fertig») */
  cost?: number;
}

export const KIND_LABEL: Record<LogKind, string> = {
  auftrag: t("Auftrag"), werkzeug: t("Werkzeug"), erlaubt: t("Erlaubt"), abgelehnt: t("Abgelehnt"), gesperrt: t("Gesperrt"),
  "auftrag-vergeben": t("Auftrag vergeben"), ergebnis: t("Ergebnis"), fertig: t("Fertig"), fehler: t("Fehler"), gestoppt: t("Gestoppt"), frage: t("Frage an dich"),
};

const MAX_TEXT = 1500;

export function entry(agent: string, name: string, kind: LogKind, text: string, cost?: number, now = new Date()): LogEntry {
  const e: LogEntry = { t: now.toISOString(), agent, name, kind, text: redact(text).replace(/\s+/g, " ").trim().slice(0, MAX_TEXT) };
  if (typeof cost === "number" && cost > 0) e.cost = Math.round(cost * 10000) / 10000;
  return e;
}

/** Zeilen der Datei lesen, kaputte Zeilen überspringen. Neueste zuerst. */
export function parseLog(text: string): LogEntry[] {
  const out: LogEntry[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line);
      if (typeof e?.t === "string" && typeof e?.kind === "string" && typeof e?.text === "string") out.push({ agent: "", name: "", ...e });
    } catch { /* kaputte Zeile */ }
  }
  return out.reverse();
}

/** Tag (YYYY-MM-DD) in der Ortszeit des Rechners, nicht in UTC: «heute» beginnt um Mitternacht bei dir */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Tag eines Zeitstempels (ISO, gespeichert in UTC) in Ortszeit */
export const dayOf = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : localDay(d); };

/** Kosten pro Agent an einem Tag (YYYY-MM-DD) */
export function costByAgent(entries: LogEntry[], day: string): Record<string, { name: string; cost: number }> {
  const out: Record<string, { name: string; cost: number }> = {};
  for (const e of entries) {
    if (!e.cost || dayOf(e.t) !== day) continue;
    const cur = out[e.agent] ?? { name: e.name, cost: 0 };
    out[e.agent] = { name: cur.name, cost: cur.cost + e.cost };
  }
  return out;
}

// ------------------------------------------------------------ Tagesbudget

const SPEND_KEY = "lenzo.spend";
type Store = Pick<Storage, "getItem" | "setItem">;
const today = (now = new Date()) => localDay(now);

/** Ausgaben eines Agenten heute (über alle Projekte) */
export function spentToday(agent: string, s: Pick<Storage, "getItem"> = localStorage, now = new Date()): number {
  try {
    const v = JSON.parse(s.getItem(SPEND_KEY) ?? "{}");
    return v?.day === today(now) && typeof v.by?.[agent] === "number" ? v.by[agent] : 0;
  } catch { return 0; }
}

export function addSpend(agent: string, usd: number, s: Store = localStorage, now = new Date()): number {
  let v: { day: string; by: Record<string, number> } = { day: today(now), by: {} };
  try {
    const old = JSON.parse(s.getItem(SPEND_KEY) ?? "{}");
    if (old?.day === today(now) && old.by && typeof old.by === "object") v = old;
  } catch { /* neu anfangen */ }
  v.by[agent] = (v.by[agent] ?? 0) + Math.max(0, usd);
  s.setItem(SPEND_KEY, JSON.stringify(v));
  return v.by[agent];
}

/** Budget überschritten? Ohne Budget (0 oder leer) nie. `extra` ist ein heute freigegebener Zuschlag. */
export const overBudget = (spent: number, budget: number | undefined, extra = 0) => !!budget && budget > 0 && spent >= budget + extra;

export const formatUsd = (v: number) => `$${v < 1 ? v.toFixed(3) : v.toFixed(2)}`;
