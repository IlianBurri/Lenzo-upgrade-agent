// Verbrauch des Claude-Abos: Claude Code meldet nach jeder Antwort ein «rate_limit_event» mit dem Anteil am
// 5-Stunden-Fenster und am Wochenlimit. Lenzo merkt sich den letzten Stand und zeigt ihn an (Einstellungen → Abo).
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

export function rememberLimits(l: Limits) {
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
