// Kalender lesen (iCal, RFC 5545): Termine, ganztägige Termine, Wiederholungen (täglich, wöchentlich, monatlich, jährlich)
// und Ausnahmen. Zeiten mit TZID gelten als Ortszeit, Zeiten mit «Z» als UTC. Reicht für «Was steht diese Woche an?».

export interface CalEvent { title: string; start: Date; end: Date; allDay: boolean; location: string }
interface Raw { title: string; start: Date; end: Date; allDay: boolean; location: string; rrule: Record<string, string> | null; exdates: number[] }

/** Zeilen entfalten (Fortsetzungszeilen beginnen mit Leerzeichen oder Tab) */
const unfold = (text: string) => text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);

const unescape = (v: string) => v.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();

/** 20261117 oder 20261117T090000 oder 20261117T080000Z */
export function parseDate(value: string): { date: Date; allDay: boolean } | null {
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (h === undefined) return { date: new Date(+y, +mo - 1, +d), allDay: true };
  const date = z ? new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s ?? 0))) : new Date(+y, +mo - 1, +d, +h, +mi, +(s ?? 0));
  return { date, allDay: false };
}

function parseRaw(text: string): Raw[] {
  const out: Raw[] = [];
  let cur: Partial<Raw> & { inEvent?: boolean } = {};
  for (const line of unfold(text)) {
    if (line === "BEGIN:VEVENT") { cur = { inEvent: true, exdates: [], rrule: null, location: "", title: "" }; continue; }
    if (line === "END:VEVENT") {
      if (cur.start) {
        const end = cur.end ?? new Date(cur.start.getTime() + (cur.allDay ? 86_400_000 : 3_600_000));
        out.push({ title: cur.title || "(ohne Titel)", start: cur.start, end, allDay: !!cur.allDay, location: cur.location ?? "", rrule: cur.rrule ?? null, exdates: cur.exdates ?? [] });
      }
      cur = {};
      continue;
    }
    if (!cur.inEvent) continue;
    const i = line.indexOf(":");
    if (i < 0) continue;
    const name = line.slice(0, i).split(";")[0].toUpperCase();
    const value = line.slice(i + 1);
    if (name === "SUMMARY") cur.title = unescape(value);
    else if (name === "LOCATION") cur.location = unescape(value);
    else if (name === "DTSTART") { const p = parseDate(value); if (p) { cur.start = p.date; cur.allDay = p.allDay; } }
    else if (name === "DTEND") { const p = parseDate(value); if (p) cur.end = p.date; }
    else if (name === "RRULE") cur.rrule = Object.fromEntries(value.split(";").map((kv) => kv.split("=") as [string, string]));
    else if (name === "EXDATE") for (const v of value.split(",")) { const p = parseDate(v); if (p) cur.exdates!.push(p.date.getTime()); }
  }
  return out;
}

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** Termine im Zeitraum [from, to), Wiederholungen ausgerollt, nach Beginn sortiert */
export function eventsBetween(text: string, from: Date, to: Date): CalEvent[] {
  const out: CalEvent[] = [];
  for (const r of parseRaw(text)) {
    const dur = r.end.getTime() - r.start.getTime();
    const push = (s: Date) => {
      const e = new Date(s.getTime() + dur);
      if (e > from && s < to && !r.exdates.includes(s.getTime())) out.push({ title: r.title, start: s, end: e, allDay: r.allDay, location: r.location });
    };
    if (!r.rrule) { push(r.start); continue; }
    const freq = r.rrule.FREQ;
    const interval = Math.max(1, Number(r.rrule.INTERVAL) || 1);
    const count = Number(r.rrule.COUNT) || Infinity;
    const until = r.rrule.UNTIL ? parseDate(r.rrule.UNTIL)?.date ?? null : null;
    const byday = r.rrule.BYDAY ? r.rrule.BYDAY.split(",").map((d) => DAYS.indexOf(d.slice(-2))).filter((d) => d >= 0) : [];
    let n = 0;
    // Höchstens 2000 Schritte, damit ein kaputter Kalender nichts aufhält
    for (let step = 0; step < 2000 && n < count; step++) {
      const base = new Date(r.start);
      if (freq === "DAILY") base.setDate(base.getDate() + step * interval);
      else if (freq === "WEEKLY") base.setDate(base.getDate() + step * 7 * interval);
      else if (freq === "MONTHLY") base.setMonth(base.getMonth() + step * interval);
      else if (freq === "YEARLY") base.setFullYear(base.getFullYear() + step * interval);
      else { push(r.start); break; }
      if (until && base > until) break;
      if (base >= to) break;
      if (freq === "WEEKLY" && byday.length) {
        // Woche ab dem Sonntag vor dem Wochenbeginn, alle gewünschten Tage dieser Woche
        const weekStart = new Date(base);
        weekStart.setDate(base.getDate() - base.getDay());
        for (const d of byday.sort()) {
          const s = new Date(weekStart);
          s.setDate(weekStart.getDate() + d);
          s.setHours(r.start.getHours(), r.start.getMinutes(), r.start.getSeconds(), 0);
          if (s < r.start || (until && s > until) || n >= count) continue;
          n++;
          push(s);
        }
      } else { n++; push(base); }
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** Kurze Terminliste für Agenten und Routinen: «Di 18.11. 09:00–10:00 Zahnarzt (Bern)» */
export function agenda(text: string, now = new Date(), days = 7): string {
  const from = new Date(now); from.setHours(0, 0, 0, 0);
  const to = new Date(from); to.setDate(from.getDate() + days);
  const list = eventsBetween(text, from, to);
  if (!list.length) return `Keine Termine in den nächsten ${days} Tagen.`;
  const two = (n: number) => String(n).padStart(2, "0");
  const wd = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  const day = (d: Date) => `${wd[d.getDay()]} ${two(d.getDate())}.${two(d.getMonth() + 1)}.`;
  const time = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;
  return list.slice(0, 80).map((e) => `- ${day(e.start)} ${e.allDay ? "ganztägig" : `${time(e.start)}–${time(e.end)}`} ${e.title}${e.location ? ` (${e.location})` : ""}`).join("\n");
}

/** Platzhalter in Aufträgen und Routinen */
export const AGENDA_TOKEN = "{termine}";
