// Berechnet, wann ein Job das nächste Mal dran ist (lokale Zeit).
import type { Schedule } from "./types.js";

const HOUR = 3600 * 1000;

function at(date: Date, time: string): Date {
  const [h, m] = time.split(":").map(Number);
  const d = new Date(date);
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}

export function nextRun(s: Schedule, after: Date = new Date()): Date | undefined {
  switch (s.kind) {
    case "manual":
      return undefined;
    case "interval":
      return new Date(after.getTime() + Math.max(1, s.hours) * HOUR);
    case "daily": {
      const today = at(after, s.time);
      if (today > after) return today;
      today.setDate(today.getDate() + 1);
      return today;
    }
    case "weekly": {
      for (let i = 0; i <= 7; i++) {
        const d = at(after, s.time);
        d.setDate(d.getDate() + i);
        if (d.getDay() === s.day && d > after) return d;
      }
      return undefined;
    }
  }
}

const DAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];

export function describeSchedule(s: Schedule): string {
  switch (s.kind) {
    case "manual": return "nur von Hand";
    case "interval": return `alle ${s.hours} h`;
    case "daily": return `täglich ${s.time}`;
    case "weekly": return `jeden ${DAYS[s.day]} ${s.time}`;
  }
}

export function validSchedule(s: unknown): s is Schedule {
  const x = s as Schedule;
  const time = (t: unknown) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  switch (x?.kind) {
    case "manual": return true;
    case "interval": return Number.isFinite(x.hours) && x.hours >= 1 && x.hours <= 24 * 30;
    case "daily": return time(x.time);
    case "weekly": return Number.isInteger(x.day) && x.day >= 0 && x.day <= 6 && time(x.time);
    default: return false;
  }
}
