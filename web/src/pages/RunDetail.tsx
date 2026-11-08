import { t } from "../i18n";
import { useEffect, useState } from "react";
import { api, duration, go, isActive, money, tokens, totalTokens, when, useData, type LogLine, type Run, type RunFull, CLOUD } from "../api";
import { DiffView, Empty, Icon, LogView, Markdown, StatusBadge, useAction } from "../ui";
import { NewRunDialog } from "./NewRun";

type Tab = "log" | "report" | "diff" | "notes";

/** Aufträge auf einem Branch als Verlauf wie in einem Chat, darunter der nächste Auftrag auf denselben Branch */
function TaskThread({ run }: { run: Run }) {
  const { runs, reload } = useData();
  const [text, setText] = useState("");
  const { busy, run: act } = useAction();
  const thread = runs.filter((r) => r.kind === "task" && r.repoId === run.repoId && r.branch && r.branch === run.branch)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const last = thread.at(-1) ?? run;
  const waiting = thread.some(isActive);

  const send = async () => {
    const next = await act(() => api.post<Run>("/api/tasks", { repoId: run.repoId, agentId: run.agentId, task: text.trim(), continueRunId: last.id }), t("Auftrag gestartet"));
    if (next) { setText(""); await reload(); go(`/runs/${next.id}`); }
  };

  return (
    <div className="card thread" style={{ marginBottom: 16 }}>
      <div className="card-head"><h2>{t("Verlauf auf {branch}", { branch: run.branch ?? "" })}</h2></div>
      <div className="card-body stack">
        {thread.map((r) => (
          <a key={r.id} href={`#/runs/${r.id}`} className={`thread-msg ${r.id === run.id ? "is-current" : ""}`}>
            <span className="thread-msg__text">{r.task ?? r.pkg}</span>
            <span className="row small"><StatusBadge status={r.status} unchecked={r.unchecked} /><span className="faint">{when(r.createdAt)}</span></span>
          </a>
        ))}
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={4000}
            placeholder={t("Was soll als Nächstes passieren? Zum Beispiel: Mach den Knopf blau und schreib einen Test dazu.")} aria-label={t("Nächster Auftrag")} />
          <div className="row">
            <button type="submit" className="btn primary" disabled={busy || waiting || !text.trim()}>{t("Weiter verbessern")}</button>
            <span className="faint small">{waiting ? t("Wartet, bis der laufende Auftrag fertig ist.") : t("Arbeitet auf demselben Branch weiter, der Pull Request bleibt derselbe.")}</span>
          </div>
        </form>
      </div>
    </div>
  );
}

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

  // Auf Vercel gibt es keinen Live-Strom: das Log wird nachgeladen, solange der Lauf aktiv ist
  useEffect(() => {
    if (!CLOUD || !active) return;
    const timer = setInterval(() => {
      api.get<RunFull>(`/api/runs/${id}`).then((f) => setLog(f.log), () => undefined);
    }, 3000);
    return () => clearInterval(timer);
  }, [active, id]);

  // Wenn der Lauf fertig wird: Report und Diff nachladen
  useEffect(() => {
    if (run && !active && full && isActive(full.run)) {
      api.get<RunFull>(`/api/runs/${id}`).then((f) => { setFull(f); if (f.report) setTab("report"); });
    }
  }, [active, run, full, id]);

  if (notFound) return <Empty title={t("Lauf nicht gefunden")} action={<a className="btn" href="#/runs">{t("Zu den Läufen")}</a>} />;
  if (!run) return <div className="row muted"><span className="spinner" />{" "}{t("Lade …")}</div>;

  const repo = repos.find((r) => r.id === run.repoId);
  const agent = agents.find((a) => a.id === run.agentId);
  const job = jobs.find((j) => j.id === run.jobId);

  return (
    <>
      <a href="#/runs" className="back"><Icon name="left" size={14} />{" "}{t("Läufe")}</a>
      <div className="page-head">
        <h1 className="mono" style={{ fontSize: 20 }}>{run.pkg}</h1>
        <span className="ver" style={{ fontSize: 14 }}>{run.from ? `${run.from} → ${run.to}` : run.version}</span>
        <StatusBadge status={run.status} unchecked={run.unchecked} />
        <div className="actions">
          {active && (
            <button className="btn danger" disabled={busy} onClick={() => act(() => api.post(`/api/runs/${id}/cancel`), "Abbruch angefordert")}>
              <Icon name="stop" />{" "}{t("Abbrechen")}
            </button>
          )}
          {!active && <button className="btn" onClick={() => setAgain(true)}><Icon name="refresh" />{" "}{t("Nochmal")}</button>}
        </div>
      </div>

      {run.error && <div className="error-box" style={{ marginBottom: 16 }}>{run.error}</div>}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-body">
          <dl className="meta" style={{ margin: 0 }}>
            <div><dt>{t("Repo")}</dt><dd>{repo ? <a href="#/repos">{repo.name}</a> : "(gelöscht)"}</dd></div>
            <div><dt>{t("Agent")}</dt><dd>{agent?.name ?? "(gelöscht)"}{run.model && <span className="muted small"> · {run.model}</span>}</dd></div>
            <div><dt>{t("Auslöser")}</dt><dd>{run.trigger === "schedule" ? `${t("Zeitplan")}${job ? ` (${job.name})` : ""}` : t("Von Hand")}</dd></div>
            <div><dt>{t("Branch")}</dt><dd>{run.branch ? <span className="tag">{run.branch}</span> : "–"}</dd></div>
            <div><dt>{t("Gestartet")}</dt><dd>{when(run.startedAt ?? run.createdAt)}</dd></div>
            <div><dt>{t("Dauer")}</dt><dd>{active ? t("läuft …") : duration(run.durationMs)}</dd></div>
            <div><dt>{t("Runden")}</dt><dd>{run.rounds || "–"}</dd></div>
            <div><dt>{t("Kosten")}</dt><dd>{money(run.costUsd)}</dd></div>
            <div><dt>{t("Tokens gesamt")}</dt><dd>{run.tokens ? tokens(totalTokens(run)) : t("nicht erfasst")}</dd></div>
            {run.tokens && <div><dt>{t("Davon")}</dt><dd className="small muted">
              Eingabe {tokens(run.tokens.input)}, Ausgabe {tokens(run.tokens.output)}, Cache gelesen {tokens(run.tokens.cacheRead)}, Cache geschrieben {tokens(run.tokens.cacheWrite)}
            </dd></div>}
          </dl>
          {run.checkResults.length > 0 && (
            <div className="chips" style={{ marginTop: 14 }}>
              {run.checkResults.map((c) => (
                <span key={c.command} className={`badge ${c.ok ? "green" : "red"}`}>{c.ok ? t("Bestanden") : t("Fehlgeschlagen")}: <span className="mono">{c.command}</span></span>
              ))}
            </div>
          )}
          {run.prUrl && <div className="row small"><a className="btn sm" href={run.prUrl} target="_blank" rel="noreferrer">{t("Pull Request öffnen")}</a></div>}
          {run.branch && repo && !CLOUD && (
            <div className="muted small" style={{ marginTop: 14 }}>
              {t("Ansehen:")}{" "}<code>git -C {repo.path} diff {run.branch}~1 {run.branch}</code> ·
              Verwerfen: <code>git -C {repo.path} branch -D {run.branch}</code>
            </div>
          )}
        </div>
      </div>

      {CLOUD && run.kind === "task" && run.branch && <TaskThread run={run} />}

      <div className="card">
        <div className="tabs" role="tablist">
          {([["log", t("Log")], ["report", t("Report")], ["diff", t("Diff")], ["notes", t("Release Notes")]] as [Tab, string][]).map(([key, label]) => (
            <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "on" : ""} onClick={() => setTab(key)}>{label}</button>
          ))}
        </div>
        {tab === "log" && <LogView lines={log} live={active} />}
        {tab === "report" && (full?.report
          ? <div className="card-body"><Markdown text={full.report} /></div>
          : <Empty title={active ? t("Der Report entsteht am Ende des Laufs") : t("Kein Report")} />)}
        {tab === "diff" && (full?.diff
          ? <>{run.diffStat && <pre className="card-body muted" style={{ margin: 0, borderBottom: "1px solid var(--border)" }}>{run.diffStat}</pre>}<DiffView diff={full.diff} /></>
          : <Empty title={active ? t("Der Diff entsteht am Ende des Laufs") : t("Keine Änderungen")}>{t("Lockfiles werden ausgeblendet.")}</Empty>)}
        {tab === "notes" && (full?.changelog
          ? <div className="card-body"><Markdown text={full.changelog} /></div>
          : <Empty title={active ? t("Werden am Ende gespeichert") : t("Keine Release Notes")} />)}
      </div>

      {again && repo && <NewRunDialog onClose={() => setAgain(false)} repoId={repo.id} pkg={run.pkg} agentId={run.agentId} />}
    </>
  );
}
