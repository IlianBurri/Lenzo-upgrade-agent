// Verbrauch des Claude-Abos: Claude Code meldet nach jeder Antwort ein «rate_limit_event» mit dem Anteil am
// 5-Stunden-Fenster und am Wochenlimit. Dazwischen fragt Lenzo jede Minute mit «/usage» nach (watchLimits), das kostet keine
// Token und zählt auch, was ausserhalb von Lenzo läuft. Lenzo merkt sich den letzten Stand (Einstellungen → Abo).
import { invoke } from "./invoke";
import { locale, t } from "./i18n";

export interface Window { used: number; resetsAt: number }
export interface Limits { fiveHour?: Window; week?: Window; status: string; seenAt: number }

const KEY = "lenzo.limits";
const listeners = new Set<(l: Limits) => void>();

/** Was Claude Code schickt, ungeprüft */
interface RawWindow { utilization?: unknown; resetsAt?: unknown }
interface RawLimitEvent { type?: unknown; rate_limit_info?: { status?: unknown; unifiedWindows?: { five_hour?: RawWindow; seven_day?: RawWindow } } }

/** Aus einer Zeile von Claude Code (stream-json). null, wenn es kein Limit-Ereignis ist. */
export function parseLimits(e: RawLimitEvent | null | undefined, now = Date.now()): Limits | null {
  if (e?.type !== "rate_limit_event") return null;
  const w = e.rate_limit_info?.unifiedWindows ?? {};
  const win = (x: RawWindow | undefined): Window | undefined =>
    typeof x?.utilization === "number" && typeof x?.resetsAt === "number" ? { used: Math.max(0, Math.min(1, x.utilization)), resetsAt: x.resetsAt * 1000 } : undefined;
  return { fiveHour: win(w.five_hour), week: win(w.seven_day), status: String(e.rate_limit_info?.status ?? ""), seenAt: now };
}

export function loadLimits(s: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): Limits | null {
  try { return JSON.parse(s?.getItem(KEY) ?? "null"); } catch { return null; }
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** «Dec 25, 1pm» oder «9:10pm» in UTC. Das Jahr fehlt in der Angabe: das nächste passende nach jetzt zählt. */
function resetAt(s: string, now: number): number | undefined {
  const m = /^(?:([A-Za-z]{3})[a-z]* (\d{1,2})(?:,| at)? )?(\d{1,2})(?::(\d{2}))?\s?(am|pm)/i.exec(s.trim());
  if (!m) return undefined;
  const d = new Date(now), hour = (Number(m[3]) % 12) + (m[5].toLowerCase() === "pm" ? 12 : 0), min = Number(m[4] ?? 0);
  // Die Angabe ist auf Minuten gerundet, darum etwas Spielraum nach hinten
  const past = now - 5 * 60_000;
  if (!m[1]) {
    const at = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour, min);
    return at < past ? at + 86_400_000 : at;
  }
  const month = MONTHS.indexOf(m[1].toLowerCase());
  if (month < 0) return undefined;
  const at = Date.UTC(d.getUTCFullYear(), month, Number(m[2]), hour, min);
  return at < past ? Date.UTC(d.getUTCFullYear() + 1, month, Number(m[2]), hour, min) : at;
}

/** Antwort von «claude -p /usage» (Zeiten in UTC). null, wenn kein Verbrauch darin steht. */
export function parseUsage(text: string, now = Date.now()): Limits | null {
  const win = (label: RegExp): Window | undefined => {
    const line = text.split("\n").find((l) => label.test(l)) ?? "";
    const used = /(\d+(?:\.\d+)?)\s?% used/.exec(line);
    if (!used) return undefined;
    const part = /resets (.+?) \(UTC\)/.exec(line);
    const at = part ? resetAt(part[1], now) : undefined;
    // Ein unbenutztes Fenster hat noch keine Reset-Zeit. Sonst lieber den alten Wert behalten als einen halben zeigen.
    if (at === undefined) return Number(used[1]) === 0 ? { used: 0, resetsAt: 0 } : undefined;
    return { used: Math.min(1, Number(used[1]) / 100), resetsAt: at };
  };
  const fiveHour = win(/^\s*Current session:/i), week = win(/^\s*Current week \(all models\):/i);
  return fiveHour || week ? { fiveHour, week, status: "", seenAt: now } : null;
}

let running: Promise<void> | null = null;
/** Stand jetzt holen. Läuft schon eine Abfrage, zählt die. */
export const refreshLimits = (): Promise<void> => running ??= (async () => {
  const l = parseUsage(await invoke<string>("claude_limits"));
  if (!l) throw new Error(t("Der Verbrauch liess sich nicht lesen. Aktualisiere Claude Code und versuch es nochmal."));
  rememberLimits(l);
})().finally(() => { running = null; });

const EVERY = 60_000, SLOWEST = 15 * 60_000;
/** Pause bis zur nächsten Abfrage: jede Minute, nach Fehlern immer länger (kein Abo, kein Netz) */
export const nextPause = (fails: number) => Math.min(SLOWEST, EVERY * 2 ** fails);

/** Hält den Stand aktuell, solange Lenzo sichtbar ist, und fragt sofort nach, wenn du zurückkommst */
export function watchLimits(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined, fails = 0, due = 0, off = false;
  const run = async () => {
    clearTimeout(timer);
    if (off || document.hidden) return;
    due = Infinity;
    await refreshLimits().then(() => { fails = 0; }, () => { fails++; });
    due = Date.now() + nextPause(fails);
    if (!off) timer = setTimeout(run, nextPause(fails));
  };
  const back = () => { if (!document.hidden && Date.now() >= due) void run(); };
  document.addEventListener("visibilitychange", back);
  window.addEventListener("focus", back);
  void run();
  return () => { off = true; clearTimeout(timer); document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); };
}

/** Fehlt in einer Meldung ein Fenster, gilt dafür der letzte Stand weiter */
export const mergeLimits = (old: Limits | null, l: Limits): Limits => ({ ...l, fiveHour: l.fiveHour ?? old?.fiveHour, week: l.week ?? old?.week });

export function rememberLimits(next: Limits) {
  const l = mergeLimits(loadLimits(), next);
  try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* voll oder gesperrt: nur anzeigen */ }
  for (const fn of listeners) fn(l);
}

export function onLimits(fn: (l: Limits) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Ein abgelaufenes Fenster gilt wieder als leer */
export const usedNow = (w: Window | undefined, now = Date.now()) => (!w ? undefined : w.resetsAt <= now ? 0 : w.used);

/** «in 2 Std. 10 Min.» oder «Mo 14:00» */
export function resetText(at: number, now = Date.now()): string {
  const min = Math.round((at - now) / 60_000);
  if (min <= 0) return t("jetzt");
  if (min < 60) return t("in {m} Min.", { m: min });
  if (min < 24 * 60) return t("in {h} Std. {m} Min.", { h: Math.floor(min / 60), m: min % 60 });
  return new Date(at).toLocaleString(locale(), { weekday: "short", hour: "2-digit", minute: "2-digit" });
}
