// Kleine SVG-Diagramme ohne Bibliothek: Sparkline (Kacheln), gestapelte Tagesbalken, Ring.
import { useState, type ReactNode } from "react";
import type { Run } from "./api";
import { locale, t } from "./i18n";

// ------------------------------------------------------------ Daten

const DAY = 24 * 3600 * 1000;
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
/** YYYY-MM-DD in lokaler Zeit, wie die Server-Auswertung der Nutzung */
export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export type Outcome = "green" | "red" | "other";
export const outcomes = (): Series[] => [
  { key: "green", label: t("Grün"), color: "var(--green)" },
  { key: "red", label: t("Rot"), color: "var(--red)" },
  { key: "other", label: t("Fehler / abgebrochen"), color: "var(--gray)" },
];

export const outcomeOf = (r: Run): Outcome | null =>
  r.status === "green" ? "green" : r.status === "red" ? "red" : r.status === "error" || r.status === "cancelled" ? "other" : null;

export interface DayBucket { date: Date; runs: Run[]; counts: Record<Outcome, number>; cost: number; durations: number[] }

/** Die letzten `days` Kalendertage, ältester zuerst */
export function lastDays(days: number): Date[] {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Array.from({ length: days }, (_, i) => new Date(today.getTime() - (days - 1 - i) * DAY));
}

/** Läufe der letzten `days` Tage, nach lokalem Kalendertag gruppiert (ältester zuerst) */
export function bucketByDay(runs: Run[], days: number): DayBucket[] {
  const buckets = lastDays(days).map((date) => ({ date, runs: [] as Run[], counts: { green: 0, red: 0, other: 0 }, cost: 0, durations: [] as number[] }));
  const index = new Map(buckets.map((b) => [dayKey(b.date), b]));
  for (const r of runs) {
    const b = index.get(dayKey(new Date(r.createdAt)));
    if (!b) continue;
    b.runs.push(r);
    b.cost += r.costUsd;
    const o = outcomeOf(r);
    if (o) b.counts[o]++;
    if (r.durationMs && (r.status === "green" || r.status === "red")) b.durations.push(r.durationMs);
  }
  return buckets;
}

const fmtDay = (d: Date) => d.toLocaleDateString(locale(), { day: "2-digit", month: "2-digit" });

// ------------------------------------------------------------ Sparkline (auf farbiger Kachel)

export function Sparkline({ values, width = 96, height = 40, label }: { values: number[]; width?: number; height?: number; label: string }) {
  const max = Math.max(...values, 1);
  const step = values.length > 1 ? width / (values.length - 1) : width;
  const pts = values.map((v, i) => [i * step, height - 3 - (v / max) * (height - 6)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <path d={`${line} L${width},${height} L0,${height} Z`} fill="currentColor" fillOpacity="0.12" />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// ------------------------------------------------------------ Tooltip

function Tip({ x, y, children }: { x: number | string; y: number; children: ReactNode }) {
  return <div className="chart-tip" style={{ left: x, top: y, transform: "translate(-50%, calc(-100% - 10px))" }}>{children}</div>;
}

export function Legend({ series }: { series: Series[] }) {
  return <div className="legend">{series.map((s) => <span key={s.key}><span className="swatch" style={{ background: s.color }} />{s.label}</span>)}</div>;
}

// ------------------------------------------------------------ Gestapelte Tagesbalken

export interface Series { key: string; label: string; color: string }
export interface StackedDay { date: Date; values: Record<string, number> }

/** Gestapelte Balken pro Tag mit Tooltip; `format` für Achse und Tooltip */
export function StackedDays({ days, series, format = String, label }: {
  days: StackedDay[]; series: Series[]; format?: (n: number) => string; label: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 240, padL = 52, padB = 24, padT = 8;
  const totals = days.map((d) => series.reduce((s, x) => s + (d.values[x.key] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const ticks = max <= 4 && Number.isInteger(max) ? Array.from({ length: max + 1 }, (_, i) => i) : [0, max / 2, max];
  const plotW = W - padL, plotH = H - padB - padT;
  const slot = plotW / days.length;
  const barW = Math.max(3, Math.min(28, slot * 0.6));
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const labelEvery = Math.ceil(days.length / 8);

  return (
    <div className="chart-wrap" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={padL} x2={W} y1={y(tick)} y2={y(tick)} stroke="var(--grid)" />
            <text x={padL - 8} y={y(tick) + 4} textAnchor="end">{format(tick)}</text>
          </g>
        ))}
        {days.map((d, i) => {
          const cx = padL + slot * i + slot / 2;
          let acc = 0;
          return (
            <g key={i}>
              {series.map(({ key, color }) => {
                const v = d.values[key] ?? 0;
                if (!v) return null;
                const top = y(acc + v), bottom = y(acc);
                acc += v;
                // 2px Abstand zwischen gestapelten Segmenten
                return <rect key={key} x={cx - barW / 2} y={top} width={barW} height={Math.max(1, bottom - top - 2)} rx="2" fill={color} />;
              })}
              {i % labelEvery === 0 && <text x={cx} y={H - 6} textAnchor="middle">{fmtDay(d.date)}</text>}
              <rect x={padL + slot * i} y={padT} width={slot} height={plotH} fill={hover === i ? "var(--grid)" : "transparent"}
                onMouseEnter={() => setHover(i)} />
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <Tip x={`${((padL + slot * hover + slot / 2) / W) * 100}%`} y={40}>
          <div className="tip-title">{days[hover].date.toLocaleDateString(locale(), { weekday: "short", day: "2-digit", month: "2-digit" })}</div>
          {totals[hover] === 0 ? <div className="tip-row">{t("Keine Daten")}</div> : series.map(({ key, label: l, color }) => (
            <div className="tip-row" key={key}><span className="swatch" style={{ background: color }} />{l}<b>{format(days[hover].values[key] ?? 0)}</b></div>
          ))}
        </Tip>
      )}
    </div>
  );
}

/** Läufe pro Tag nach Ergebnis */
export function DailyBars({ buckets }: { buckets: DayBucket[] }) {
  return <StackedDays label={t("Läufe pro Tag nach Ergebnis")} series={outcomes()}
    days={buckets.map((b) => ({ date: b.date, values: b.counts }))} />;
}

// ------------------------------------------------------------ Ring (Anteile)

export function Donut({ parts, size = 180, center }: { parts: { label: string; value: number; color: string }[]; size?: number; center: ReactNode }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = parts.reduce((s, p) => s + p.value, 0);
  const r = size / 2 - 14, c = 2 * Math.PI * r, gap = total > 0 && parts.filter((p) => p.value).length > 1 ? 3 : 0;
  let offset = 0;
  return (
    <div style={{ position: "relative", width: size, height: size }} onMouseLeave={() => setHover(null)}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img"
        aria-label={parts.map((p) => `${p.label}: ${p.value}`).join(", ")}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--bg-hover)" strokeWidth="18" />
        {total > 0 && parts.map((p, i) => {
          if (!p.value) return null;
          const len = (p.value / total) * c;
          const el = (
            <circle key={i} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color}
              strokeWidth={hover === i ? 22 : 18} strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-offset}
              transform={`rotate(-90 ${size / 2} ${size / 2})`} onMouseEnter={() => setHover(i)} style={{ cursor: "default" }} />
          );
          offset += len;
          return el;
        })}
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center", pointerEvents: "none" }}>
        {hover !== null && total > 0
          ? <div><div style={{ fontSize: 22, fontWeight: 600 }}>{parts[hover].value}</div><div className="small muted">{parts[hover].label}</div></div>
          : center}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ Auslastungsbalken (Limits)

export function Meter({ percent, label }: { percent: number; label: string }) {
  const p = Math.max(0, Math.min(100, percent));
  const color = p >= 90 ? "var(--red)" : p >= 70 ? "var(--amber)" : "var(--accent)";
  return (
    <div className="meter" role="meter" aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div style={{ width: `${p}%`, background: color }} />
    </div>
  );
}
