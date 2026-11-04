// Kleine SVG-Diagramme ohne Bibliothek: Sparkline (Kacheln), gestapelte Tagesbalken, Ring.
import { useState, type ReactNode } from "react";
import type { Run } from "./api";

// ------------------------------------------------------------ Daten

const DAY = 24 * 3600 * 1000;
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export type Outcome = "green" | "red" | "other";
export const OUTCOMES: { key: Outcome; label: string; color: string }[] = [
  { key: "green", label: "Grün", color: "var(--green)" },
  { key: "red", label: "Rot", color: "var(--red)" },
  { key: "other", label: "Fehler / abgebrochen", color: "var(--gray)" },
];

export const outcomeOf = (r: Run): Outcome | null =>
  r.status === "green" ? "green" : r.status === "red" ? "red" : r.status === "error" || r.status === "cancelled" ? "other" : null;

export interface DayBucket { date: Date; runs: Run[]; counts: Record<Outcome, number>; cost: number; durations: number[] }

/** Läufe der letzten `days` Tage, nach lokalem Kalendertag gruppiert (ältester zuerst) */
export function bucketByDay(runs: Run[], days: number): DayBucket[] {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const buckets: DayBucket[] = [];
  const index = new Map<string, DayBucket>();
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(today.getTime() - i * DAY);
    const b: DayBucket = { date, runs: [], counts: { green: 0, red: 0, other: 0 }, cost: 0, durations: [] };
    buckets.push(b); index.set(dayKey(date), b);
  }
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

const fmtDay = (d: Date) => d.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit" });

// ------------------------------------------------------------ Sparkline (auf farbiger Kachel)

export function Sparkline({ values, width = 96, height = 40, label }: { values: number[]; width?: number; height?: number; label: string }) {
  const max = Math.max(...values, 1);
  const step = values.length > 1 ? width / (values.length - 1) : width;
  const pts = values.map((v, i) => [i * step, height - 3 - (v / max) * (height - 6)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <path d={`${line} L${width},${height} L0,${height} Z`} fill="rgba(255,255,255,0.16)" />
      <path d={line} fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// ------------------------------------------------------------ Tooltip

function Tip({ x, y, children }: { x: number | string; y: number; children: ReactNode }) {
  return <div className="chart-tip" style={{ left: x, top: y, transform: "translate(-50%, calc(-100% - 10px))" }}>{children}</div>;
}

// ------------------------------------------------------------ Gestapelte Tagesbalken

export function DailyBars({ buckets }: { buckets: DayBucket[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 240, padL = 28, padB = 24, padT = 8;
  const max = Math.max(1, ...buckets.map((b) => b.counts.green + b.counts.red + b.counts.other));
  const ticks = max <= 4 ? Array.from({ length: max + 1 }, (_, i) => i) : [0, Math.round(max / 2), max];
  const plotW = W - padL, plotH = H - padB - padT;
  const slot = plotW / buckets.length;
  const barW = Math.max(3, Math.min(28, slot * 0.6));
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const labelEvery = Math.ceil(buckets.length / 8);

  return (
    <div className="chart-wrap" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Läufe pro Tag nach Ergebnis">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end">{t}</text>
          </g>
        ))}
        {buckets.map((b, i) => {
          const cx = padL + slot * i + slot / 2;
          let acc = 0;
          return (
            <g key={i}>
              {OUTCOMES.map(({ key, color }) => {
                const v = b.counts[key];
                if (!v) return null;
                const top = y(acc + v), bottom = y(acc);
                acc += v;
                // 2px Abstand zwischen gestapelten Segmenten
                return <rect key={key} x={cx - barW / 2} y={top} width={barW} height={Math.max(1, bottom - top - 2)} rx="2" fill={color} />;
              })}
              {i % labelEvery === 0 && <text x={cx} y={H - 6} textAnchor="middle">{fmtDay(b.date)}</text>}
              <rect x={padL + slot * i} y={padT} width={slot} height={plotH} fill={hover === i ? "var(--grid)" : "transparent"}
                onMouseEnter={() => setHover(i)} />
            </g>
          );
        })}
      </svg>
      {hover !== null && (() => {
        const b = buckets[hover];
        const total = b.counts.green + b.counts.red + b.counts.other;
        return (
          <Tip x={`${((padL + slot * hover + slot / 2) / W) * 100}%`} y={40}>
            <div className="tip-title">{b.date.toLocaleDateString("de-CH", { weekday: "short", day: "2-digit", month: "2-digit" })}</div>
            {total === 0 ? <div className="tip-row">Keine Läufe</div> : OUTCOMES.map(({ key, label, color }) => (
              <div className="tip-row" key={key}><span className="swatch" style={{ background: color }} />{label}<b>{b.counts[key]}</b></div>
            ))}
          </Tip>
        );
      })()}
    </div>
  );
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
