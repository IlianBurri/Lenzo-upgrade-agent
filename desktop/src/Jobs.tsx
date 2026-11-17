// Jobs-Tab: Aufträge für bestehende Repos anlegen, starten und abhaken.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Play, Plus, Trash2 } from "lucide-react";
import { JOBS_PATH, SCHEDULES, finishJob, newJob, parseJobs, serializeJobs, startJob, type Job, type Schedule } from "./jobs";

export function Jobs({ root, locked, onRun }: { root: string; locked: boolean; onRun: (prompt: string) => void }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [schedule, setSchedule] = useState<Schedule>("einmalig");
  const [error, setError] = useState("");

  useEffect(() => {
    invoke<string>("read_file", { path: `${root}/${JOBS_PATH}` })
      .then((text) => setJobs(parseJobs(text)))
      .catch(() => setJobs([]));
  }, [root]);

  const save = async (next: Job[]) => {
    await invoke("create_dir", { path: `${root}/.lenzo` });
    await invoke("write_file", { path: `${root}/${JOBS_PATH}`, content: serializeJobs(next) });
    setJobs(next);
  };

  const add = async () => {
    try {
      const job = newJob({ title, prompt, schedule });
      await save([...jobs, job]);
      setTitle(""); setPrompt(""); setSchedule("einmalig"); setError("");
    } catch (err) { setError(String(err)); }
  };

  const update = (id: string, fn: (j: Job) => Job) => save(jobs.map((j) => (j.id === id ? fn(j) : j)));

  const run = async (job: Job) => {
    await update(job.id, (j) => startJob(j));
    onRun(job.prompt);
  };

  return (
    <div className="jobs">
      <h2>Jobs</h2>
      <p className="muted">Aufträge für deine Repos. Der Agent arbeitet sie im Chat ab. Geplante Jobs laufen nur, solange die App offen ist.</p>

      <div className="job-form">
        <input placeholder="Titel, z. B. Three.js aktualisieren" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea rows={3} placeholder="Was soll der Agent tun?" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        <select value={schedule} onChange={(e) => setSchedule(e.target.value as Schedule)} aria-label="Zeitplan">
          {SCHEDULES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button className="with-icon" onClick={() => void add()}><Plus size={15} aria-hidden="true" />Job anlegen</button>
        {error && <p className="error">{error}</p>}
      </div>

      {jobs.length === 0 && <p className="muted">Noch keine Jobs.</p>}
      <ul className="job-list">
        {jobs.map((j) => (
          <li key={j.id} className={`job job-${j.status === "läuft" ? "run" : j.status === "fertig" ? "done" : "open"}`}>
            <div className="job-head"><b>{j.title}</b><span className="muted">{j.schedule} · {j.status}</span></div>
            <p className="muted">{j.prompt}</p>
            <div className="job-actions">
              {j.status === "offen" && <button className="with-icon" disabled={locked} onClick={() => void run(j)}><Play size={14} aria-hidden="true" />Starten</button>}
              {j.status === "läuft" && <button className="with-icon" onClick={() => void update(j.id, finishJob)}><Check size={14} aria-hidden="true" />Erledigt</button>}
              <button className="danger with-icon" onClick={() => void save(jobs.filter((x) => x.id !== j.id))}><Trash2 size={14} aria-hidden="true" />Löschen</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
