// Kleines Säulendiagramm für die letzten 7 Tage: eine Grösse, eine Farbe, heute hervorgehoben. Werte beim Überfahren
// oder mit den Pfeiltasten.
import { useState } from "react";
import type { DayStat } from "./projectOverview";

export function WeekChart({ title, days, value, format }: { title: string; days: DayStat[]; value: (d: DayStat) => number; format: (n: number) => string }) {
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(...days.map(value), 0);
  const sum = days.reduce((n, d) => n + value(d), 0);
  const shown = at === null ? null : days[at];
  return (
    <figure className="week">
      <figcaption><span>{shown ? shown.long : title}</span><b>{format(shown ? value(shown) : sum)}</b></figcaption>
      <div className="week-bars" onPointerLeave={() => setAt(null)}>
        {days.map((d, i) => (
          <button key={d.day} type="button" className={`week-day${i === days.length - 1 ? " today" : ""}${at === i ? " on" : ""}`} aria-label={`${d.long}: ${format(value(d))}`}
            tabIndex={i === days.length - 1 ? 0 : -1}
            onKeyDown={(e) => { const to = e.key === "ArrowLeft" ? e.currentTarget.previousElementSibling : e.key === "ArrowRight" ? e.currentTarget.nextElementSibling : null; if (to) { e.preventDefault(); (to as HTMLElement).focus(); } }}
            onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)}>
            {/* Auch ein kleiner Wert bleibt sichtbar, nur null ist leer */}
            <span className="week-slot"><i style={{ height: value(d) ? `max(3px, ${(value(d) / max) * 100}%)` : 0 }} /></span><small>{d.short}</small>
          </button>
        ))}
      </div>
    </figure>
  );
}
