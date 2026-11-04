import { useState } from "react";
import { duration, isActive, money, when, useData, type Run } from "../api";
import { Empty, Icon, useToast } from "../ui";
import { RunTable } from "./RunTable";
import { NewRunDialog } from "./NewRun";

const WEEK = 7 * 24 * 3600 * 1000;
const DONE: Run["status"][] = ["green", "red", "error"];

/** Zeilen im Format von docs/messungen.md */
function measurementRows(runs: Run[], repoName: (id: string) => string, agentModel: (id: string) => string) {
  return runs
    .filter((r) => r.status === "green" || r.status === "red")
    .map((r) => `| ${r.createdAt.slice(0, 10)} | ${repoName(r.repoId)} | ${r.pkg} | ${r.from} → ${r.to} | ${r.status === "green" ? "ja" : "nein"} | ${r.rounds} | ${duration(r.durationMs)} | ≈ ${money(r.costUsd)} (${agentModel(r.agentId)}) | ? | Branch ${r.branch ?? "–"} |`)
    .join("\n");
}

export function Overview() {
  const { runs, jobs, repos, agents } = useData();
  const [newRun, setNewRun] = useState(false);
  const toast = useToast();

  const recent = runs.filter((r) => Date.now() - Date.parse(r.createdAt) < WEEK);
  const finished = recent.filter((r) => DONE.includes(r.status));
  const green = finished.filter((r) => r.status === "green").length;
  const cost = recent.reduce((s, r) => s + r.costUsd, 0);
  const avg = finished.length ? finished.reduce((s, r) => s + (r.durationMs ?? 0), 0) / finished.length : undefined;
  const active = runs.filter(isActive);
  const upcoming = jobs.filter((j) => j.enabled && j.nextRunAt).sort((a, b) => a.nextRunAt!.localeCompare(b.nextRunAt!)).slice(0, 5);

  const copyMeasurements = async () => {
    const text = measurementRows(
      runs.slice().reverse(),
      (id) => repos.find((r) => r.id === id)?.name ?? "?",
      (id) => agents.find((a) => a.id === id)?.model || "Standardmodell",
    );
    try {
      await navigator.clipboard.writeText(text);
      toast("Messungen kopiert – in docs/messungen.md einfügen");
    } catch { toast("Kopieren nicht möglich", true); }
  };

  return (
    <>
      <div className="page-head">
        <h1>Übersicht</h1>
        <div className="actions">
          <button className="btn" onClick={copyMeasurements} title="Zeilen für docs/messungen.md"><Icon name="copy" /> Messungen kopieren</button>
          <button className="btn primary" onClick={() => setNewRun(true)}><Icon name="play" /> Neuer Lauf</button>
        </div>
      </div>

      <div className="stats">
        <div className="card stat">
          <div className="stat-label">Läufe (7 Tage)</div>
          <div className="stat-value">{recent.length}</div>
          <div className="stat-note">{active.length ? `${active.length} gerade aktiv` : "keiner aktiv"}</div>
        </div>
        <div className="card stat">
          <div className="stat-label">Erfolgsquote</div>
          <div className="stat-value">{finished.length ? `${Math.round((green / finished.length) * 100)} %` : "–"}</div>
          <div className="stat-note">{green} von {finished.length} grün</div>
        </div>
        <div className="card stat">
          <div className="stat-label">Kosten (7 Tage)</div>
          <div className="stat-value">{money(cost)}</div>
          <div className="stat-note">mit Abo nur geschätzt</div>
        </div>
        <div className="card stat">
          <div className="stat-label">Ø Dauer</div>
          <div className="stat-value">{duration(avg)}</div>
          <div className="stat-note">pro abgeschlossenem Lauf</div>
        </div>
      </div>

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="card-head"><h2>Gerade aktiv</h2></div>
          {active.length === 0
            ? <div className="card-body muted">Nichts in Arbeit.</div>
            : active.map((r) => (
              <a key={r.id} href={`#/runs/${r.id}`} className="list-item" style={{ color: "inherit", textDecoration: "none" }}>
                {r.status === "running" ? <span className="spinner" /> : <span className="badge">Wartet</span>}
                <span className="pkg">{r.pkg}</span>
                <span className="muted small">{repos.find((x) => x.id === r.repoId)?.name}</span>
                <span className="right muted small">{r.status === "running" ? `seit ${when(r.startedAt)}` : "wartet"}</span>
              </a>
            ))}
        </div>
        <div className="card">
          <div className="card-head"><h2>Nächste geplante Läufe</h2><div className="actions"><a href="#/jobs" className="small">Alle Jobs</a></div></div>
          {upcoming.length === 0
            ? <div className="card-body muted">Kein Job mit Zeitplan aktiv. <a href="#/jobs">Job anlegen</a></div>
            : upcoming.map((j) => (
              <div key={j.id} className="list-item">
                <Icon name="jobs" />
                <span>{j.name}</span>
                <span className="muted small">{j.scheduleText}</span>
                <span className="right small nowrap">{when(j.nextRunAt)}</span>
              </div>
            ))}
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>Letzte Läufe</h2><div className="actions"><a href="#/runs" className="small">Alle Läufe</a></div></div>
        {runs.length === 0
          ? <Empty title="Noch keine Läufe" action={
              <button className="btn primary" onClick={() => setNewRun(true)}><Icon name="play" /> Ersten Lauf starten</button>
            }>
              {repos.length === 0 ? "Füge zuerst unter «Repos» ein Projekt hinzu." : "Starte ein Upgrade von Hand oder lege einen Job mit Zeitplan an."}
            </Empty>
          : <RunTable runs={runs.slice(0, 8)} />}
      </div>

      {newRun && <NewRunDialog onClose={() => setNewRun(false)} />}
    </>
  );
}
