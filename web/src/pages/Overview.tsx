import { t } from "../i18n";
import { useMemo, useState } from "react";
import { duration, isActive, money, tokens, totalTokens, when, useData, type Run } from "../api";
import { scheduleText } from "../api";
import { Empty, Icon, Segmented, useToast } from "../ui";
import { bucketByDay, DailyBars, Donut, Legend, outcomes, outcomeOf, Sparkline } from "../charts";
import { RunTable } from "./RunTable";
import { NewRunDialog } from "./NewRun";

const WEEK = 7 * 24 * 3600 * 1000;
const DONE: Run["status"][] = ["green", "red", "error"];

/** Zeilen im Format von docs/messungen.md */
function measurementRows(runs: Run[], repoName: (id: string) => string, agentModel: (id: string) => string) {
  return runs
    .filter((r) => r.status === "green" || r.status === "red")
    .map((r) => `| ${r.createdAt.slice(0, 10)} | ${repoName(r.repoId)} | ${r.pkg} | ${r.from} → ${r.to} | ${r.status === "green" ? t("ja") : t("nein")} | ${r.rounds} | ${duration(r.durationMs)} | ≈ ${money(r.costUsd)} (${agentModel(r.agentId)}) | ? | Branch ${r.branch ?? "–"} |`)
    .join("\n");
}

function Tile({ color, label, value, note, spark, sparkLabel }: {
  color: string; label: string; value: string; note: string; spark: number[]; sparkLabel: string;
}) {
  return (
    <div className={`tile ${color}`}>
      <div className="tile-label">{label}</div>
      <div className="tile-row">
        <div className="tile-value">{value}</div>
        <Sparkline values={spark} label={sparkLabel} />
      </div>
      <div className="tile-note">{note}</div>
    </div>
  );
}

export function Overview() {
  const { runs, jobs, repos, agents } = useData();
  const [newRun, setNewRun] = useState(false);
  const [range, setRange] = useState<"7" | "30" | "90">("30");
  const toast = useToast();

  const recent = runs.filter((r) => Date.now() - Date.parse(r.createdAt) < WEEK);
  const finished = recent.filter((r) => DONE.includes(r.status));
  const green = finished.filter((r) => r.status === "green").length;
  const cost = recent.reduce((s, r) => s + r.costUsd, 0);
  const avg = finished.length ? finished.reduce((s, r) => s + (r.durationMs ?? 0), 0) / finished.length : undefined;
  const active = runs.filter(isActive);
  const recentTokens = recent.reduce((sum, r) => sum + totalTokens(r), 0);
  const allTokens = runs.reduce((sum, r) => sum + totalTokens(r), 0);
  const upcoming = jobs.filter((j) => j.enabled && j.nextRunAt).sort((a, b) => a.nextRunAt!.localeCompare(b.nextRunAt!)).slice(0, 5);

  // Verläufe der letzten 14 Tage für die Kacheln
  const days14 = useMemo(() => bucketByDay(runs, 14), [runs]);
  const chartDays = useMemo(() => bucketByDay(runs, Number(range)), [runs, range]);
  const shares = useMemo(() => {
    const counts = { green: 0, red: 0, other: 0 };
    for (const r of runs) { const o = outcomeOf(r); if (o) counts[o]++; }
    return outcomes().map((o) => ({ label: o.label, value: counts[o.key as keyof typeof counts], color: o.color }));
  }, [runs]);
  const sharesTotal = shares.reduce((s, p) => s + p.value, 0);

  const copyMeasurements = async () => {
    const text = measurementRows(
      runs.slice().reverse(),
      (id) => repos.find((r) => r.id === id)?.name ?? "?",
      (id) => agents.find((a) => a.id === id)?.model || t("Standardmodell"),
    );
    try {
      await navigator.clipboard.writeText(text);
      toast("Messungen kopiert, in docs/messungen.md einfügen");
    } catch { toast("Kopieren nicht möglich", true); }
  };

  return (
    <>
      <div className="page-head">
        <h1>{t("Übersicht")}</h1>
        <div className="actions">
          <button className="btn" onClick={copyMeasurements} title={t("Zeilen für docs/messungen.md")}><Icon name="copy" />{" "}{t("Messungen kopieren")}</button>
        </div>
      </div>

      <div className="tiles">
        <Tile color="blue" label={t("Läufe (7 Tage)")} value={String(recent.length)}
          note={`${active.length ? t("{n} gerade aktiv", { n: active.length }) : t("keiner aktiv")}, ${t("Ø Dauer {d}", { d: duration(avg) })}`}
          spark={days14.map((d) => d.runs.length)} sparkLabel={t("Läufe pro Tag, letzte 14 Tage")} />
        <Tile color="green" label={t("Erfolgsquote (7 Tage)")} value={finished.length ? `${Math.round((green / finished.length) * 100)} %` : "–"}
          note={t("{g} von {n} grün", { g: green, n: finished.length })}
          spark={days14.map((d) => d.counts.green)} sparkLabel={t("Grüne Läufe pro Tag, letzte 14 Tage")} />
        <Tile color="cyan" label={t("Tokens (7 Tage)")} value={tokens(recentTokens)}
          note={t("gesamt {x} in {n} Läufen", { x: tokens(allTokens), n: runs.filter((r) => r.tokens).length })}
          spark={days14.map((d) => d.runs.reduce((sum, r) => sum + totalTokens(r), 0))} sparkLabel={t("Tokens pro Tag, letzte 14 Tage")} />
        <Tile color="orange" label={t("Kosten (7 Tage)")} value={money(cost)} note={t("mit Abo nur geschätzt")}
          spark={days14.map((d) => d.cost)} sparkLabel={t("Kosten pro Tag, letzte 14 Tage")} />
      </div>

      <div className="dash-grid">
        <div className="card">
          <div className="card-head">
            <h2>{t("Läufe pro Tag")}</h2>
            <div className="actions">
              <Segmented value={range} onChange={setRange} options={[["7", t("7 T")], ["30", t("30 T")], ["90", t("90 T")]]} />
            </div>
          </div>
          <div className="card-body" style={{ paddingBottom: 0 }}>
            <Legend series={outcomes()} />
          </div>
          <DailyBars buckets={chartDays} />
        </div>

        <div className="card">
          <div className="card-head"><h2>{t("Ergebnisse")}</h2><span className="right small muted">{t("alle Läufe")}</span></div>
          {sharesTotal === 0 ? <div className="chart-empty">{t("Noch keine abgeschlossenen Läufe.")}</div> : (
            <>
              <div className="donut-wrap">
                <Donut parts={shares} center={<div><div style={{ fontSize: 26, fontWeight: 600 }}>{sharesTotal}</div><div className="small muted">{t("Läufe")}</div></div>} />
              </div>
              {shares.map((p) => (
                <div className="share" key={p.label}>
                  <div className="share-head"><span className="swatch" style={{ background: p.color }} />{p.label}
                    <b>{p.value} <span className="muted" style={{ fontWeight: 400 }}>({Math.round((p.value / sharesTotal) * 100)} %)</span></b></div>
                  <div className="share-bar"><div style={{ width: `${(p.value / sharesTotal) * 100}%`, background: p.color }} /></div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="card-head"><h2>{t("Gerade aktiv")}</h2></div>
          {active.length === 0
            ? <div className="card-body muted">{t("Nichts in Arbeit.")}</div>
            : active.map((r) => (
              <a key={r.id} href={`#/runs/${r.id}`} className="list-item" style={{ color: "inherit", textDecoration: "none" }}>
                {r.status === "running" ? <span className="spinner" /> : <span className="badge">{t("Wartet")}</span>}
                <span className="pkg">{r.pkg}</span>
                <span className="muted small">{repos.find((x) => x.id === r.repoId)?.name}</span>
                <span className="right muted small">{r.status === "running" ? `seit ${when(r.startedAt)}` : "wartet"}</span>
              </a>
            ))}
        </div>
        <div className="card">
          <div className="card-head"><h2>{t("Nächste geplante Läufe")}</h2><div className="actions"><a href="#/jobs" className="small">{t("Alle Jobs")}</a></div></div>
          {upcoming.length === 0
            ? <div className="card-body muted">{t("Kein Job mit Zeitplan aktiv.")}{" "}<a href="#/jobs">{t("Job anlegen")}</a></div>
            : upcoming.map((j) => (
              <div key={j.id} className="list-item">
                <Icon name="jobs" />
                <span>{j.name}</span>
                <span className="muted small">{scheduleText(j.schedule)}</span>
                <span className="right small nowrap">{when(j.nextRunAt)}</span>
              </div>
            ))}
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>{t("Letzte Läufe")}</h2><div className="actions"><a href="#/runs" className="small">{t("Alle Läufe")}</a></div></div>
        {runs.length === 0
          ? <Empty lens title={t("Noch keine Läufe")} action={
              <button className="btn primary" onClick={() => setNewRun(true)}><Icon name="play" />{" "}{t("Ersten Lauf starten")}</button>
            }>
              {repos.length === 0 ? t("Füge zuerst unter «Repos» ein Projekt hinzu.") : t("Starte ein Upgrade von Hand oder lege einen Job mit Zeitplan an.")}
            </Empty>
          : <RunTable runs={runs.slice(0, 8)} />}
      </div>

      {newRun && <NewRunDialog onClose={() => setNewRun(false)} />}
    </>
  );
}
