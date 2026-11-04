import { useEffect, useState } from "react";
import { api, duration, isActive, money, tokens, totalTokens, when, useData, type LogLine, type RunFull } from "../api";
import { DiffView, Empty, Icon, LogView, Markdown, StatusBadge, useAction } from "../ui";
import { NewRunDialog } from "./NewRun";

type Tab = "log" | "report" | "diff" | "notes";

const TABS: Tab[] = ["log", "report", "diff", "notes"];

/** `tab` kommt aus der Adresse (#/runs/<id>/log), damit sich jede Ansicht verlinken lässt */
export function RunDetail({ id, tab: linkedTab }: { id: string; tab?: string }) {
  const wanted = TABS.includes(linkedTab as Tab) ? (linkedTab as Tab) : undefined;
  const { runs, repos, agents, jobs, onLog } = useData();
  const [full, setFull] = useState<RunFull | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const [tab, setTab] = useState<Tab>("log");
  const [again, setAgain] = useState(false);
  const { busy, run: act } = useAction();

  // Live-Stand aus dem gemeinsamen Zustand, Details (Report, Diff) vom Server
  const run = runs.find((r) => r.id === id) ?? full?.run;
  const active = run ? isActive(run) : false;

  useEffect(() => {
    let alive = true;
    setFull(null); setLog([]); setNotFound(false);
    const off = onLog(id, (line) => setLog((l) => [...l, line]));
    api.get<RunFull>(`/api/runs/${id}`).then((f) => {
      if (!alive) return;
      setFull(f);
      setLog((live) => [...f.log, ...live.filter((l) => !f.log.some((x) => x.t === l.t && x.text === l.text))]);
      setTab(wanted ?? (f.report && !isActive(f.run) ? "report" : "log"));
    }, () => alive && setNotFound(true));
    return () => { alive = false; off(); };
  }, [id, onLog, wanted]);

  // Wenn der Lauf fertig wird: Report und Diff nachladen
  useEffect(() => {
    if (run && !active && full && isActive(full.run)) {
      api.get<RunFull>(`/api/runs/${id}`).then((f) => { setFull(f); if (f.report) setTab("report"); });
    }
  }, [active, run, full, id]);

  if (notFound) return <Empty title="Lauf nicht gefunden" action={<a className="btn" href="#/runs">Zu den Läufen</a>} />;
  if (!run) return <div className="row muted"><span className="spinner" /> Lade …</div>;

  const repo = repos.find((r) => r.id === run.repoId);
  const agent = agents.find((a) => a.id === run.agentId);
  const job = jobs.find((j) => j.id === run.jobId);

  return (
    <>
      <a href="#/runs" className="back"><Icon name="left" size={14} /> Läufe</a>
      <div className="page-head">
        <h1 className="mono" style={{ fontSize: 20 }}>{run.pkg}</h1>
        <span className="ver" style={{ fontSize: 14 }}>{run.from ? `${run.from} → ${run.to}` : run.version}</span>
        <StatusBadge status={run.status} />
        <div className="actions">
          {active && (
            <button className="btn danger" disabled={busy} onClick={() => act(() => api.post(`/api/runs/${id}/cancel`), "Abbruch angefordert")}>
              <Icon name="stop" /> Abbrechen
            </button>
          )}
          {!active && <button className="btn" onClick={() => setAgain(true)}><Icon name="refresh" /> Nochmal</button>}
        </div>
      </div>

      {run.error && <div className="error-box" style={{ marginBottom: 16 }}>{run.error}</div>}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-body">
          <dl className="meta" style={{ margin: 0 }}>
            <div><dt>Repo</dt><dd>{repo ? <a href="#/repos">{repo.name}</a> : "(gelöscht)"}</dd></div>
            <div><dt>Agent</dt><dd>{agent?.name ?? "(gelöscht)"}{run.model && <span className="muted small"> · {run.model}</span>}</dd></div>
            <div><dt>Auslöser</dt><dd>{run.trigger === "schedule" ? `Zeitplan${job ? ` (${job.name})` : ""}` : "Von Hand"}</dd></div>
            <div><dt>Branch</dt><dd>{run.branch ? <span className="tag">{run.branch}</span> : "–"}</dd></div>
            <div><dt>Gestartet</dt><dd>{when(run.startedAt ?? run.createdAt)}</dd></div>
            <div><dt>Dauer</dt><dd>{active ? "läuft …" : duration(run.durationMs)}</dd></div>
            <div><dt>Runden</dt><dd>{run.rounds || "–"}</dd></div>
            <div><dt>Kosten</dt><dd>{money(run.costUsd)}</dd></div>
            <div><dt>Tokens gesamt</dt><dd>{run.tokens ? tokens(totalTokens(run)) : "nicht erfasst"}</dd></div>
            {run.tokens && <div><dt>Davon</dt><dd className="small muted">
              Eingabe {tokens(run.tokens.input)}, Ausgabe {tokens(run.tokens.output)}, Cache gelesen {tokens(run.tokens.cacheRead)}, Cache geschrieben {tokens(run.tokens.cacheWrite)}
            </dd></div>}
          </dl>
          {run.checkResults.length > 0 && (
            <div className="chips" style={{ marginTop: 14 }}>
              {run.checkResults.map((c) => (
                <span key={c.command} className={`badge ${c.ok ? "green" : "red"}`}>{c.ok ? "Bestanden" : "Fehlgeschlagen"}: <span className="mono">{c.command}</span></span>
              ))}
            </div>
          )}
          {run.branch && repo && (
            <div className="muted small" style={{ marginTop: 14 }}>
              Ansehen: <code>git -C {repo.path} diff {run.branch}~1 {run.branch}</code> ·
              Verwerfen: <code>git -C {repo.path} branch -D {run.branch}</code>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="tabs" role="tablist">
          {([["log", "Log"], ["report", "Report"], ["diff", "Diff"], ["notes", "Release Notes"]] as [Tab, string][]).map(([t, label]) => (
            <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{label}</button>
          ))}
        </div>
        {tab === "log" && <LogView lines={log} live={active} />}
        {tab === "report" && (full?.report
          ? <div className="card-body"><Markdown text={full.report} /></div>
          : <Empty title={active ? "Der Report entsteht am Ende des Laufs" : "Kein Report"} />)}
        {tab === "diff" && (full?.diff
          ? <>{run.diffStat && <pre className="card-body muted" style={{ margin: 0, borderBottom: "1px solid var(--border)" }}>{run.diffStat}</pre>}<DiffView diff={full.diff} /></>
          : <Empty title={active ? "Der Diff entsteht am Ende des Laufs" : "Keine Änderungen"}>Lockfiles werden ausgeblendet.</Empty>)}
        {tab === "notes" && (full?.changelog
          ? <div className="card-body"><Markdown text={full.changelog} /></div>
          : <Empty title={active ? "Werden am Ende gespeichert" : "Keine Release Notes"} />)}
      </div>

      {again && repo && <NewRunDialog onClose={() => setAgain(false)} repoId={repo.id} pkg={run.pkg} agentId={run.agentId} />}
    </>
  );
}
